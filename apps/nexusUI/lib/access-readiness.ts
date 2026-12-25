import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { Readiness } from "./litellm-readiness";

type Configuration = {
  origin?: string;
  issuer?: string;
  audience?: string;
};

let cachedIssuer: string | undefined;
let cachedKeys: JWTVerifyGetKey | undefined;
function remoteKeys(issuer: string): JWTVerifyGetKey {
  if (cachedIssuer !== issuer || !cachedKeys) {
    cachedIssuer = issuer;
    cachedKeys = createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer), {
      timeoutDuration: 3000,
      cooldownDuration: 30_000,
      cacheMaxAge: 600_000,
    });
  }
  return cachedKeys;
}

export async function readAuthorizedReadiness(
  request: Request,
  config: Configuration,
  probe: (origin: string) => Promise<Readiness>,
  getKeys: (issuer: string) => JWTVerifyGetKey = remoteKeys,
): Promise<Readiness> {
  // A custom hostname or a client-supplied identity header is not proof
  // that Cloudflare Access authenticated this request.
  const { origin, issuer, audience } = config;
  if (!origin || !issuer || !audience ||
      !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/i.test(issuer) ||
      !/^[a-f0-9]{64}$/i.test(audience)) return "unknown";
  const assertion = request.headers.get("cf-access-jwt-assertion");
  if (!assertion || assertion.length > 16384) return "unknown";
  try {
    const { payload } = await jwtVerify(assertion, getKeys(issuer), {
      issuer,
      audience,
      algorithms: ["RS256"],
      requiredClaims: ["iss", "aud", "exp", "iat", "sub"],
      clockTolerance: 5,
    });
    if (typeof payload.sub !== "string" || !payload.sub.trim()) return "unknown";
    return await probe(origin);
  } catch {
    // Never return assertions, identities, verification diagnostics or
    // private endpoint information. Fail closed before any gateway probe.
    return "unknown";
  }
}

import assert from "node:assert/strict";
import test from "node:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { readAuthorizedReadiness } from "../lib/access-readiness.ts";

const config = {
  origin: "https://gateway.fixture.invalid",
  issuer: "https://nyra-fixture.cloudflareaccess.com",
  audience: "a".repeat(64),
};
const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
const jwk = { ...(await exportJWK(publicKey)), kid: "fixture", alg: "RS256", use: "sig" };
const keys = createLocalJWKSet({ keys: [jwk] });
const token = (overrides = {}) => new SignJWT({})
  .setProtectedHeader({ alg: "RS256", kid: "fixture" })
  .setIssuer(overrides.issuer ?? config.issuer)
  .setAudience(overrides.audience ?? config.audience)
  .setSubject("synthetic-user")
  .setIssuedAt()
  .setExpirationTime(overrides.expires ?? "5m")
  .sign(privateKey);
const request = (assertion, extraHeaders = {}) => new Request("https://fixture.invalid/api/status", {
  headers: { ...extraHeaders, ...(assertion ? { "Cf-Access-Jwt-Assertion": assertion } : {}) },
});

test("missing Access configuration or unsigned identity never probes the private gateway", async () => {
  for (const [req, cfg] of [
    [request(undefined, { "Cf-Access-Authenticated-User-Email": "synthetic@example.invalid" }), config],
    [request("forged"), config],
    [request(await token()), { ...config, issuer: "https://example.invalid" }],
    [request(await token()), { ...config, audience: "" }],
    [request(await token()), { ...config, origin: "" }],
  ]) assert.equal(await readAuthorizedReadiness(req, cfg, () => assert.fail("unexpected gateway probe"), () => keys), "unknown");
});

test("valid Access assertion returns readiness, wrong issuer/audience/expiry never reach private gateway", async () => {
  const valid = await token();
  assert.equal(await readAuthorizedReadiness(request(valid), config, async (origin) => {
    assert.equal(origin, config.origin);
    return "healthy";
  }, () => keys), "healthy");
  for (const assertion of [
    await token({ issuer: "https://other.cloudflareaccess.com" }),
    await token({ audience: "b".repeat(64) }),
    await token({ expires: Math.floor(Date.now() / 1000) - 600 }),
    valid.slice(0, -12) + "forged000000",
  ]) assert.equal(await readAuthorizedReadiness(request(assertion), config, () => assert.fail("unexpected gateway probe"), () => keys), "unknown");
});

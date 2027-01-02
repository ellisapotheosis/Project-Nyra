// Server-only broker boundary. No request is sent to an auth or CRM provider
// in fixture mode. Live read qualification is explicit and owner-scoped.
type Env = Record<string, string | undefined>;
type Denied = { kind: "denied"; status: 400 | 401 | 403 | 503 };
type Demo = { kind: "demo" };
type Owner = { kind: "owner"; crmOrigin: string; crmKey: string };
export type BrokerReadAccess = Denied | Demo | Owner;

const UPSTREAM_SETTINGS = [
  "CRM_API_URL", "CRM_API_KEY", "TWENTY_MCP_URL", "TWENTY_CRM_URL", "TWENTY_CRM_API_KEY",
  "CAMPAIGN_ENGINE_URL", "QUOTE_API_URL", "QUOTE_API_SECRET",
  "OPENCLAW_PUBLIC_BASE_URL", "OPENCLAW_CHAT_PATH", "OPENCLAW_GATEWAY_TOKEN",
  "OPENCLAW_DEFAULT_MODEL", "NYRA_CHAT_INTERNAL_PROXY_TOKEN",
  "NYRA_SUPABASE_AUTH_ORIGIN", "NYRA_SUPABASE_PUBLISHABLE_KEY", "NYRA_BROKER_OWNER_USER_ID",
] as const;
const AUTH_ORIGIN = "http://supabase-kong:8000";
const CRM_ORIGINS = new Set(["http://crm-api:4001", "http://nyra-crm-api:4001"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JWT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

function denied(status: Denied["status"]): Denied { return { kind: "denied", status }; }
function present(value?: string): boolean { return typeof value === "string" && value.trim().length > 0; }
function credential(value?: string): value is string {
  return typeof value === "string" && value.length >= 16 && value.length <= 8192 && /^[A-Za-z0-9_.-]+$/.test(value);
}

// A publishable key or legacy anon JWT is suitable for user verification.
// This unverified decode only rejects obviously wrong key types; it is not
// used to authenticate the caller.
function publishableCredential(value?: string): value is string {
  if (!credential(value)) return false;
  if (value.startsWith("sb_publishable_")) return true;
  if (!JWT.test(value)) return false;
  try {
    const payload = JSON.parse(Buffer.from(value.split(".")[1], "base64url").toString("utf8"));
    return payload?.role === "anon";
  } catch { return false; }
}

export function brokerDemoReadAccess(env: Env = process.env): Denied | Demo {
  if (env.NYRA_ENABLE_MOCKS === "true" && env.NYRA_BROKER_READS_ENABLED !== "true" &&
      !UPSTREAM_SETTINGS.some(name => present(env[name]))) return { kind: "demo" };
  return denied(503);
}

export function brokerMutationUnavailable(): Denied { return denied(503); }

export async function brokerReadAccess(
  request: Request,
  env: Env = process.env,
  fetcher: typeof fetch = fetch,
): Promise<BrokerReadAccess> {
  if (env.NYRA_ENABLE_MOCKS === "true") return brokerDemoReadAccess(env);
  const owner = env.NYRA_BROKER_OWNER_USER_ID;
  const publicKey = env.NYRA_SUPABASE_PUBLISHABLE_KEY;
  const crmOrigin = env.CRM_API_URL;
  const crmKey = env.CRM_API_KEY;
  if (env.NYRA_BROKER_READS_ENABLED !== "true" || !owner || !UUID.test(owner) ||
      env.NYRA_SUPABASE_AUTH_ORIGIN !== AUTH_ORIGIN || !crmOrigin || !CRM_ORIGINS.has(crmOrigin) ||
      !publishableCredential(publicKey) || !credential(crmKey)) return denied(503);

  const auth = request.headers.get("authorization");
  const token = auth?.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token || token.length > 8192 || !JWT.test(token)) return denied(401);
  try {
    // Supabase's official server-verified user endpoint; do not decode an
    // unverified JWT locally or trust caller-controlled user metadata.
    const response = await fetcher(AUTH_ORIGIN + "/auth/v1/user", {
      method: "GET", redirect: "error", cache: "no-store",
      headers: { apikey: publicKey, Authorization: "Bearer " + token, Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return denied(response.status === 401 || response.status === 403 ? 401 : 503);
    const user: unknown = await response.json();
    if (!user || typeof user !== "object" || !("id" in user) || !("role" in user) ||
        typeof user.id !== "string" || user.id.toLowerCase() !== owner.toLowerCase() ||
        user.role !== "authenticated") return denied(403);
    return { kind: "owner", crmOrigin, crmKey };
  } catch {
    return denied(503);
  }
}

// Only a bounded category is emitted. Never log CRM bodies, lead identifiers,
// contact details, credentials or the original exception.
function rejectLeadProjection(reason: "invalid_id" | "duplicate_id"): { ok: false; status: 503 } {
  try { console.warn("[nyra-broker] lead_projection_rejected", reason); }
  catch { /* Best-effort diagnostics must not affect denial. */ }
  return { ok: false, status: 503 };
}

export async function fetchPrivateCrmRead(access: Owner, path: string, fetcher: typeof fetch = fetch):
  Promise<{ ok: true; data: { leads: unknown[] } } | { ok: false; status: 400 | 503 }> {
  // The current CRM service implements GET /api/leads, not authenticated
  // lead detail, timeline or dashboard endpoints. No arbitrary URL/path.
  if (path !== "/api/leads") return { ok: false, status: 400 };
  if (!CRM_ORIGINS.has(access.crmOrigin) || !credential(access.crmKey)) return { ok: false, status: 503 };
  try {
    const response = await fetcher(access.crmOrigin + path, {
      method: "GET", redirect: "error", cache: "no-store",
      headers: { "x-api-key": access.crmKey, Accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return { ok: false, status: 503 };
    const body: unknown = await response.json();
    // Current crm-api returns a bare list. Normalize it to the app contract;
    // unexpected results stay unavailable, never silently become demo records.
    if (!Array.isArray(body) || body.length > 1000 || body.some(item => !item || typeof item !== "object" || Array.isArray(item)))
      return { ok: false, status: 503 };
    const seenIds = new Set<string>();
    const clean: unknown[] = [];
    for (const row of body) {
      const item = row as Record<string, unknown>;
      // IDs are opaque; do not trim, transform or synthesize identity. The
      // list cannot safely represent two rows with the same identity.
      if (
        typeof item.id !== "string" || item.id.length > 128 ||
        !/^[A-Za-z0-9]/.test(item.id) || /[^A-Za-z0-9._:-]/.test(item.id)
      ) return rejectLeadProjection("invalid_id");
      if (seenIds.has(item.id)) return rejectLeadProjection("duplicate_id");
      seenIds.add(item.id);
      function field(value: unknown, max = 256) {
        // Reject control/line-break and bidi override characters rather than
        // turning malformed provider data into apparently valid display text.
        if (typeof value !== "string" || value.length > max || /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/.test(value)) return undefined;
        return value.trim() || undefined;
      }
      function emailField(value: unknown) {
        const text = field(value, 254);
        if (!text) return undefined;
        const parts = text.split("@");
        if (parts.length !== 2) return undefined;
        const [local, domain] = parts;
        // The current UI interpolates this into mailto:. Permit a conservative
        // ASCII dot-atom subset and DNS labels; never pass URI escapes, query
        // selectors, separators or recipient-list syntax to links.
        if (local.length > 64 || !/^[A-Za-z0-9_+-]+(?:\.[A-Za-z0-9_+-]+)*$/.test(local)) return undefined;
        const labels = domain.split(".");
        if (labels.length < 2 || !/[A-Za-z]/.test(labels[labels.length - 1]) ||
            labels.some(label => !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label))) return undefined;
        return text;
      }
      function phoneField(value: unknown) {
        // The current UI directly interpolates tel:. Extensions are withheld
        // until the downstream consumer safely encodes the full URI.
        const text = field(value, 64);
        const digits = text?.replace(/\D/g, "") ?? "";
        return text && /^\+?[\d(). -]+$/.test(text) && digits.length >= 7 && digits.length <= 15 ? text : undefined;
      }
      function object(value: unknown) {
        return value && typeof value === "object" && !Array.isArray(value)
          ? value as Record<string, unknown> : {};
      }
      const amount = object(item.loanAmount);
      const micros = typeof amount.amountMicros === "number" ? amount.amountMicros
        : typeof amount.amountMicros === "string" && /^\d+$/.test(amount.amountMicros)
          ? Number(amount.amountMicros) : NaN;
      // Project only the broker list's known fields; never return rawPayload,
      // credentials, customer notes, or arbitrary upstream object keys.
      clean.push({
        id: item.id,
        firstName: field(item.firstName),
        lastName: field(item.lastName),
        email: emailField(object(item.email).primaryEmail),
        phone: phoneField(object(item.phone).primaryPhoneNumber),
        loanPurpose: field(item.loanPurpose),
        loanAmount: amount.currencyCode === "USD" && Number.isSafeInteger(micros) && micros >= 0
          ? micros / 1_000_000 : undefined,
        propertyState: field(item.propertyState, 32),
        source: field(item.source),
        // Status is an inert CRM label, not a consent or verified loan stage.
        // Do not infer a provider enum from local demo values.
        status: field(item.status),
      });
    }
    return { ok: true, data: { leads: clean } };
  } catch {
    return { ok: false, status: 503 };
  }
}

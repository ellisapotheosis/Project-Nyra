// LiteLLM v1.115.1 native plugin protocol, non-FIPS mode.
// The per-plugin Fernet key must be provisioned outside the browser.
const PLUGIN = "nyra-nexus";
const MAX_BODY = 8192;
const TTL = 30;
type Env = Record<string, string | undefined>;
type PluginConfig = { origin: string; parentOrigin: string; ownerId: string; key: string };

function canonicalOrigin(value?: string) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.origin !== value || url.username || url.password) return null;
    if (url.protocol === "https:" || (url.protocol === "http:" &&
      ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))) return url.origin;
  } catch { /* fail closed */ }
  return null;
}

function decode(value: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(value) || value.length % 4 !== 0) throw new Error("Invalid encoding");
  const bytes = Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  if (btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_") !== value) throw new Error("Noncanonical encoding");
  return bytes;
}

export function getPluginConfig(env: Env): PluginConfig | null {
  if (env.NYRA_NEXUS_PLUGIN_MODE !== "1") return null;
  const origin = canonicalOrigin(env.NYRA_NEXUS_PLUGIN_ORIGIN);
  const parentOrigin = canonicalOrigin(env.NYRA_NEXUS_PLUGIN_PARENT_ORIGIN);
  const ownerId = env.NYRA_NEXUS_PLUGIN_OWNER_ID;
  const key = env.NYRA_NEXUS_PLUGIN_AUTH_KEY;
  if (!origin || !parentOrigin || origin === parentOrigin || !ownerId ||
      ownerId.trim() !== ownerId || ownerId.length > 256 || !key || key.length !== 44) return null;
  try { if (decode(key).length !== 32) return null; } catch { return null; }
  return { origin, parentOrigin, ownerId, key };
}

export async function verifyPluginClaim(token: string, config: PluginConfig, now = Math.floor(Date.now()/1000)): Promise<boolean> {
  try {
    if (token.length > MAX_BODY) return false;
    const raw = decode(token);
    // Fernet: version, 64-bit timestamp, IV, AES-CBC ciphertext, HMAC-SHA256.
    if (raw.length < 73 || raw[0] !== 0x80 || (raw.length - 57) % 16 !== 0) return false;
    const stamp = Number(new DataView(raw.buffer).getBigUint64(1));
    if (!Number.isSafeInteger(stamp) || stamp > now + 5 || now - stamp > TTL) return false;
    const key = decode(config.key);
    const mac = await crypto.subtle.importKey("raw", key.slice(0,16), { name:"HMAC", hash:"SHA-256" }, false, ["verify"]);
    if (!await crypto.subtle.verify("HMAC", mac, raw.slice(-32), raw.slice(0,-32))) return false;
    const aes = await crypto.subtle.importKey("raw", key.slice(16), "AES-CBC", false, ["decrypt"]);
    const message = await crypto.subtle.decrypt({ name:"AES-CBC", iv:raw.slice(9,25) }, aes, raw.slice(25,-32));
    const claim = JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(message));
    return claim !== null && typeof claim === "object" &&
      claim.plugin === PLUGIN && claim.user_id === config.ownerId &&
      claim.user_role === "proxy_admin" && Number.isSafeInteger(claim.exp) &&
      claim.exp >= now && claim.exp <= stamp + TTL && claim.exp >= stamp;
  } catch {
    return false;
  }
}

function reply(status: number) {
  return Response.json({ authenticated: status === 200 }, {
    status, headers: { "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff" },
  });
}

export async function authorizePluginRequest(request: Request, config: PluginConfig | null, now?: number): Promise<Response> {
  if (!config) return reply(404);
  // Browser POST from the iframe's own origin only. No CORS, cookies or
  // trusted identity headers. The encrypted claim is the only credential.
  if (request.method !== "POST" || request.headers.get("origin") !== config.origin ||
      request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return reply(403);
  const reader = request.body?.getReader();
  if (!reader) return reply(400);
  try {
    const decoder = new TextDecoder("utf-8", {fatal:true});
    let count = 0;
    let text = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      count += value.byteLength;
      if (count > MAX_BODY) { await reader.cancel(); return reply(413); }
      text += decoder.decode(value, {stream:true});
    }
    const body = JSON.parse(text + decoder.decode());
    if (!body || typeof body !== "object" || Object.keys(body).length !== 1 ||
        typeof body.session_claim !== "string") return reply(400);
    return reply(await verifyPluginClaim(body.session_claim, config, now) ? 200 : 403);
  } catch { return reply(400); }
  finally { reader.releaseLock(); }
}

export const pluginManifest = {
  name: PLUGIN, display_name: "Nyra Nexus", version:"1.0.0",
  nav_items: [{ key:"operations", label:"Agent operations", icon:"DashboardOutlined", path:"/" }],
  capabilities: ["read-only-inventory"],
};

export function isPluginMessage(event: {origin:string; source:unknown; data:unknown}, parentOrigin:string, parentWindow:unknown): boolean {
  if (event.origin !== parentOrigin || event.source !== parentWindow ||
      !event.data || typeof event.data !== "object") return false;
  const data = event.data as {type?:unknown; session_claim?:unknown};
  return data.type === "litellm-auth" && typeof data.session_claim === "string" &&
    data.session_claim.length > 0 && data.session_claim.length <= MAX_BODY;
}

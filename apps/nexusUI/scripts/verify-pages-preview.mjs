// Verify only a locally started, synthetic no-provider Pages worker.
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

const origin = "http://127.0.0.1:3019";
let home;
for (let i = 0; i < 60; i++) {
  try {
    const response = await fetch(origin, { signal: AbortSignal.timeout(1500) });
    if (response.ok) { home = await response.text(); break; }
  } catch { /* Local preview is still starting. */ }
  await delay(1000);
}
assert.ok(home?.includes("LiteLLM gateway status"), "local Nexus home did not become ready");
const stylesheets = [...home.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/gi)].map(([, url]) => url);
assert.ok(stylesheets.length, "no stylesheet referenced by the real HTML");
for (const href of stylesheets) {
  assert.ok(href.startsWith("/_next/static/css/"), "unexpected stylesheet location");
  const res = await fetch(origin + href, { signal: AbortSignal.timeout(5000) });
  assert.equal(res.status, 200, "stylesheet must be served, not 404");
  assert.match(res.headers.get("content-type") ?? "", /text\/css/i);
  assert.ok((await res.text()).length > 0);
}
const js = [...home.matchAll(/<script\b[^>]*src="([^"]+)"[^>]*>/gi)].map(([, href]) => href).find((url) => url.startsWith("/_next/static/"));
assert.ok(js, "no client script referenced");
const jsResponse = await fetch(origin + js, { signal: AbortSignal.timeout(5000) });
assert.equal(jsResponse.status, 200);
assert.match(jsResponse.headers.get("content-type") ?? "", /javascript/i);
for (const pathname of ["/_worker.js", "/_worker.js/index.js", "/worker.js", "/server-functions/default/handler.mjs"]) {
  const response = await fetch(origin + pathname, { signal: AbortSignal.timeout(5000), redirect: "error" });
  assert.equal(response.status, 404, "server module must not be publicly served");
}
const status = await fetch(origin + "/api/status", { signal: AbortSignal.timeout(5000) });
assert.equal(status.status, 200);
const value = await status.json();
assert.deepEqual(value.probes, [{ id: "litellm", status: "unknown" }], "no configured provider or gateway should be contacted");
console.log("Nexus Pages preview: rendered homepage, CSS, client JS, isolated worker modules, unknown unconfigured gateway verified.");

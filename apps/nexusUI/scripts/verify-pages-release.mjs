// Public static artifact verification only; do not query private operator APIs.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { verifyAccessGate } from "./pages-release-target.mjs";

const origin = "https://projectnyra-nexus.pages.dev";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function verifiedAsset(href, pattern, contentType) {
  assert.match(href, pattern, "expected a hashed local static asset");
  const expected = await readFile(new URL(`../.open-next${href}`, import.meta.url));
  const res = await fetch(origin + href, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000) });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", contentType);
  const actual = Buffer.from(await res.arrayBuffer());
  assert.equal(hash(actual), hash(expected), "served bytes differ from the verified build");
}

async function verify() {
  const response = await fetch(origin + "/", {redirect: "error",cache:"no-store",signal:AbortSignal.timeout(15000)});
  assert.equal(response.status, 200);
  const home = await response.text();
  assert.ok(home.includes("LiteLLM gateway status") && home.includes("Gateway readiness") &&
      home.includes("Read-only inventory"), "expected updated Nexus content");
  const css = [...home.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/gi)].map(([,href])=>href);
  assert.ok(css.length > 0, "missing stylesheet");
  for (const href of css) await verifiedAsset(href, /^\/_next\/static\/css\/[a-zA-Z0-9_-]+\.css$/, /text\/css/i);
  const scripts = [...home.matchAll(/<script\b[^>]*src="([^"]+)"[^>]*>/gi)].map(([,href])=>href)
    .filter(href => href.startsWith("/_next/static/"));
  assert.ok(scripts.length > 0, "missing client script");
  await verifiedAsset(scripts[0], /^\/_next\/static\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.js$/, /javascript/i);
}
let success = false;
for (let attempt = 0; attempt < 8; attempt++) {
  try { await verify(); success = true; break; }
  catch { await delay(8000); } // Wait for Pages propagation, without logging responses.
}
assert.ok(success, "Nexus production public artifact or existing Access gate could not be verified; review the prior deployment before further changes.");
try {
  const accessProof = await verifyAccessGate();
  console.log(`Verified the actual Nexus homepage and exact packaged CSS/JS bytes; unchanged custom-host boundary: ${accessProof}.`);
} catch {
  console.error("Nexus Access postflight could not verify the expected boundary; release verification failed. Inspect the last known deployment and coordinate with the Access administrator.");
  process.exitCode = 1;
}

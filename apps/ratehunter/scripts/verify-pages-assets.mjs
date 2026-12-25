import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const local = process.argv[2] === "--local";
assert.ok(local || process.argv[2] === "--production", "specify --local or --production");
const origin = local ? "http://127.0.0.1:3021" : "https://ratehunter.net";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function asset(href, expectedType) {
  assert.match(href, /^\/(?:_next\/static\/(?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]+\.(?:css|js)|ratehunter-(?:navbar|footer)-logo\.png|manifest\.json|carrd-assets\/images\/(?:ellis-contact-card|ellis-portrait|west-capital-wordmark)\.jpg)$/);
  assert.ok(!href.split("/").some(segment => segment === ".." || segment === "."), "invalid asset path");
  const expected = await readFile(new URL(`../.open-next${href}`, import.meta.url));
  const response = await fetch(origin + href, {redirect:"error", cache:"no-store", signal:AbortSignal.timeout(12000)});
  assert.equal(response.status, 200, "public asset did not return HTTP 200");
  assert.match(response.headers.get("content-type") ?? "", expectedType);
  assert.equal(hash(Buffer.from(await response.arrayBuffer())), hash(expected), "served asset differs from build");
}
async function verify() {
  const response = await fetch(origin + "/", {redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000)});
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /RateHunter/i);
  assert.match(html, /tel:\+19494499570/);
  const css = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/gi)].map(([,href])=>href);
  assert.ok(css.length, "missing CSS reference");
  for (const href of css) await asset(href, /text\/css/i);
  const scripts = [...html.matchAll(/<script\b[^>]*src="([^"]+)"[^>]*>/gi)].map(([,href])=>href)
    .filter(href => href.startsWith("/_next/static/"));
  assert.ok(scripts.length, "missing JavaScript reference");
  await asset(scripts[0], /javascript/i);
  await asset("/ratehunter-navbar-logo.png", /image\/png/i);
  await asset("/ratehunter-footer-logo.png", /image\/png/i);
  await asset("/manifest.json", /json/i);
  for (const name of ["ellis-contact-card.jpg","ellis-portrait.jpg","west-capital-wordmark.jpg"]) {
    await asset("/carrd-assets/images/" + name, /image\/jpeg/i);
  }
  if (local) {
    for (const path of ["/_worker.js", "/_worker.js/index.js","/_worker.js/worker.js","/worker.js","/server-functions/default/handler.mjs"]) {
      const res = await fetch(origin + path, {redirect:"error", signal:AbortSignal.timeout(5000)});
      assert.equal(res.status, 404, "private worker module must not be publicly served");
    }
  }
}
let lastError;
for (let i = 0; i < (local ? 45 : 10); i++) {
  try {
    await verify();
    console.log(`RateHunter ${local ? "local preview" : "production"}: exact public CSS/JS/logos/manifest verified.`);
    lastError = undefined;
    break;
  } catch (error) {
    lastError = error;
    await delay(local ? 1000 : 8000);
  }
}
if (lastError) throw lastError;

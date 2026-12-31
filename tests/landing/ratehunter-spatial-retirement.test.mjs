import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const dir = new URL("../../apps/ratehunter-3d/", import.meta.url);

test("static spatial deployment redirects root and every legacy path to classic RateHunter", () => {
  const rules = readFileSync(new URL("_redirects", dir), "utf8")
    .split(/\r?\n/).map(line => line.trim())
    .filter(line => line && !line.startsWith("#"));
  assert.deepEqual(rules, [
    "/* https://ratehunter.net/ 302",
  ]);
});

test("spatial HTML remains available in source for reversible archival, not removed", () => {
  const html = readFileSync(new URL("index.html", dir), "utf8");
  assert.match(html, /RateHunter in spatial mode/);
  assert.match(html, /Classic Site/);
  assert.match(html, /https:\/\/ratehunter\.net/);
});

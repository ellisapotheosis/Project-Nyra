import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../../ratehunter-3d/index.html", import.meta.url), "utf8");
test("approved contact links remain direct and phone-first", () => {
  assert.match(html, /class="button primary" href="tel:\+19494499570"/);
  assert.match(html, /mailto:Ellisandersen@ratehunter\.net/);
  assert.match(html, /https:\/\/ratehunter\.net/);
  assert.doesNotMatch(html, /calendly|9493783133/i);
});
test("illustrative spatial preview avoids unverified numbers or guarantees", () => {
  assert.match(html, /Illustrative workflow/);
  assert.doesNotMatch(html, /\$850K|2 min|<strong>Secure<\/strong>/);
});
test("keyboard bypass and motion controls remain visible", () => {
  assert.match(html, /href="#main-content"/);
  assert.match(html, /<main id="main-content" tabindex="-1"/);
  assert.match(html, /id="motion-toggle"/);
  assert.match(html, /prefers-reduced-motion/);
  assert.match(html, /visibilitychange/);
  assert.match(html, /cancelAnimationFrame/);
});

import { runInNewContext } from "node:vm";
function fixture(reducedMotion = false, hasCanvas = true) {
  const callbacks = new Map();
  const winHandlers = {}; const docHandlers = {};
  const media = { matches: reducedMotion, addEventListener: (_, fn) => media.change = fn };
  const classes = new Set();
  const ids = new Map();
  const node = (id) => {
    if (!ids.has(id)) ids.set(id, { style: {}, handlers: {},
      setAttribute(k, v) { this[k] = v; }, appendChild() {}, remove() {},
      addEventListener(k, fn) { this.handlers[k] = fn; } });
    return ids.get(id);
  };
  const ctx = { clearRect() {}, setTransform() {}, beginPath() {}, arc() {}, fill() {} };
  node("nyra-canvas").getContext = () => hasCanvas ? ctx : null;
  const document = {
    hidden: false,
    getElementById: node,
    createElementNS: () => ({ setAttribute() {} }),
    createElement: () => ({ style: {}, addEventListener() {}, remove() {} }),
    body: { classList: { toggle(x, on) { if (on) classes.add(x); else classes.delete(x); } }, appendChild() {} },
    documentElement: { style: { setProperty() {} } },
    addEventListener(k, fn) { docHandlers[k] = fn; },
    querySelectorAll() { return []; }
  };
  const window = { innerWidth: 320, innerHeight: 900, devicePixelRatio: 2,
    matchMedia: (q) => q.includes("reduced-motion") ? media : { matches: true },
    addEventListener(k, fn) { winHandlers[k] = fn; } };
  let count = 0;
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  runInNewContext(script, { document, window,
    requestAnimationFrame(fn) { const key = ++count; callbacks.set(key, fn); return key; },
    cancelAnimationFrame(k) { callbacks.delete(k); } });
  return { callbacks, document, docHandlers, toggle: node("motion-toggle"), media, classes };
}
test("motion starts once, pauses, resumes and suspends on a hidden tab", () => {
  const f = fixture();
  assert.equal(f.callbacks.size, 1);
  assert.ok(f.classes.has("motion-running"));
  f.toggle.handlers.click();
  assert.equal(f.callbacks.size, 0);
  assert.equal(f.toggle["aria-pressed"], "true");
  f.toggle.handlers.click();
  assert.equal(f.callbacks.size, 1);
  f.document.hidden = true; f.docHandlers.visibilitychange();
  assert.equal(f.callbacks.size, 0);
  f.document.hidden = false; f.docHandlers.visibilitychange();
  assert.equal(f.callbacks.size, 1);
  f.media.matches = true; f.media.change();
  assert.equal(f.callbacks.size, 0);
});
test("reduced motion and unavailable canvas fail gracefully", () => {
  const reduced = fixture(true);
  assert.ok(reduced.toggle.disabled);
  assert.equal(reduced.callbacks.size, 0);
  assert.equal(reduced.classes.has("motion-running"), false);
  const noCanvas = fixture(false, false);
  assert.equal(noCanvas.callbacks.size, 0);
  assert.equal(noCanvas.toggle.hidden, false);
});

test("spatial backdrop has actual WebGL solid geometry and retains SVG fallback", () => {
  assert.match(html, /id="rh-solid-canvas"/);
  assert.match(html, /getContext\('webgl'/);
  assert.match(html, /drawArrays\(gl\.LINES/);
  assert.match(html, /webglcontextlost/);
  assert.match(html, /data-renderer="fallback"/);
  assert.match(html, /mt-lines/);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const source = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const classic = source("../src/app/page.tsx");
const shared = source("../src/app/globals.css");
const spatial = source("../src/app/3d/page.tsx");
const nav = source("../src/components/LandingNavigation.tsx");
test("Tailwind spacing is not overridden by an unlayered universal reset", () => {
  assert.doesNotMatch(shared, /\*,\s*\*::before,\s*\*::after\s*\{[^}]*padding:\s*0/s);
});
test("hero and links remain visible while scrolling; no transforms hide focusable controls", () => {
  assert.doesNotMatch(classic, /useScroll\(|useTransform\(|heroOpacity/);
  assert.match(classic, /id="main-content"/);
  assert.match(nav, /aria-current=/);
  assert.match(classic, /view="classic"/);
});
test("both experiences share a keyboard bypass and honest preview status", () => {
  assert.match(nav, /href="#main-content"/);
  assert.match(spatial, /id="main-content"/);
  assert.match(spatial, /view="spatial"/);
  assert.match(spatial, /concept|illustrative/i);
  assert.doesNotMatch(classic, /Every inbound lead|Real-time dashboards|Enterprise Security/);
});

test("Tailwind CSS v4 has a PostCSS compiler configured", () => {
  assert.match(source("../postcss.config.mjs"), /@tailwindcss\/postcss/);
});

test("spatial scene has bounded, deterministic genuinely 3D geometry", async () => {
  const { buildConstellation, STRIDE } = await import("../src/components/spatial-geometry.mjs");
  const vertices = buildConstellation();
  assert.ok(vertices instanceof Float32Array);
  assert.equal(vertices.length % (STRIDE * 2), 0, "WebGL LINES pairs");
  assert.ok(vertices.length / STRIDE > 100 && vertices.length / STRIDE < 1500);
  assert.deepEqual(vertices, buildConstellation());
  const depth = new Set();
  for (let i = 0; i < vertices.length; i += STRIDE) {
    for (const coordinate of vertices.slice(i, i + 3)) assert.ok(Number.isFinite(coordinate) && Math.abs(coordinate) < 3);
    for (const color of vertices.slice(i + 3, i + STRIDE)) assert.ok(Number.isFinite(color) && color >= 0 && color <= 1);
    depth.add(Math.round(vertices[i + 2] * 100));
  }
  assert.ok(depth.size > 12, "not simply a flat two-dimensional drawing");
});

test("spatial scene retains a static alternative, explicit motion choice and local graphics", () => {
  const scene = source("../src/components/SpatialConstellation.tsx");
  assert.match(spatial, /SpatialConstellation/);
  assert.match(scene, /getContext\("webgl"/);
  assert.match(scene, /prefers-reduced-motion/);
  assert.match(scene, /aria-pressed/);
  assert.match(scene, /webglcontextlost/);
  assert.match(scene, /visibilitychange/);
  assert.match(scene, /cancelAnimationFrame/);
  assert.match(scene, /<svg/);
  assert.doesNotMatch(scene, /https?:\/\/|fetch\(/);
});

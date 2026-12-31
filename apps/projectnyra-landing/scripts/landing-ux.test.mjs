import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const source = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const home = source("../src/app/page.tsx");
const cinematic = source("../src/app/cinematic/CinematicExperience.tsx");
const legacy = source("../src/app/cinematic/page.tsx");
const shared = source("../src/app/globals.css");
const spatial = source("../src/app/3d/page.tsx");
const nav = source("../src/components/LandingNavigation.tsx");
test("Tailwind spacing is not overridden by an unlayered universal reset", () => {
  assert.doesNotMatch(shared, /\*,\s*\*::before,\s*\*::after\s*\{[^}]*padding:\s*0/s);
});
test("cinematic is the indexable main page; legacy route shares the scene without competing SEO", () => {
  assert.match(home, /CinematicExperience/);
  assert.match(home, /canonical: "https:\/\/projectnyra.com\/"/);
  assert.match(home, /index: true/);
  assert.match(legacy, /CinematicExperience/);
  assert.match(legacy, /index: false/);
  assert.match(cinematic, /id="main-content"/);
  assert.match(cinematic, /href="\/3d\/"/);
  assert.doesNotMatch(cinematic, /Classic|>Spatial<|heroOpacity/);
});
test("the single overview combines workflow and art, with accessible navigation", () => {
  assert.match(nav, /href="#main-content"/);
  assert.match(spatial, /id="main-content"/);
  assert.match(spatial, /view="overview"/);
  assert.match(spatial, /Design goals/);
  assert.match(spatial, /illustrative/i);
  assert.match(spatial, /Lead intelligence/);
  assert.doesNotMatch(cinematic, /Every inbound lead|Real-time dashboards|Enterprise Security/);
});
test("owner logo and non-ritual geometry are local, with reduced motion", () => {
  assert.match(cinematic, /brandMark/);
  assert.match(cinematic, /heroField/);
  assert.doesNotMatch(cinematic, /heroRings/);
  assert.match(source("../src/app/cinematic/cinematic.module.css"), /prefers-reduced-motion:reduce\)\{\.heroField i\{animation:none/);
  assert.match(shared,/observer-vortex-mark/);
  const builder=source("./build-cinematic-command-deck.py");
  assert.doesNotMatch(builder,/Metatron|METATRON_LINEWORK|Sacred Geometry Portal/);
  assert.match(builder,/SIGNAL_FLOW_FIELD/);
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


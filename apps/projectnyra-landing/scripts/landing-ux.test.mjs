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

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../../apps/ratehunter/src/app/page.tsx", import.meta.url), "utf8");
const unsupported = [
  /const testimonials\s*=/i,
  /average savings/i,
  /lenders shopped/i,
  /500\+\s*lenders/i,
  /15.21 day standard/i,
  /best rate & terms/i,
  /0\.75% lower/i,
  /saved us \$8k/i,
  /best mortgage rates since/i,
];

test("classic copy contains no unverified testimonial or numerical outcome claims", () => {
  for (const claim of unsupported) assert.doesNotMatch(source, claim);
});
test("first-call checklist keeps contact phone-first and does not collect documents", () => {
  assert.match(source, /What to have ready for a first call/);
  assert.match(source, /tel:\+19494499570/);
  assert.match(source, /mailto:Ellisandersen@ratehunter\.net/);
  assert.match(source, /do not send[\s\S]*?sensitive[\s\S]*?information by ordinary email/);
  assert.doesNotMatch(source, /<form\b|<input\b|<textarea\b/);
});

test("classic landing renders essential sections without decorative canvas or motion gates", () => {
  assert.doesNotMatch(source, /FlickeringGrid|HolographicShowcase|FloatingDock|<BlurFade\b/);
  assert.doesNotMatch(source, /https:\/\/3d\.ratehunter\.net/);
  assert.match(source, /ratehunter-footer-logo\.png/);
  assert.match(source, /aria-label="Main navigation"/);
  assert.match(source, /href="#main-content"/);
});

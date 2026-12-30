import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const home = read("../src/app/page.tsx");
const css = read("../src/app/classic-landing.css");

test("mobile navigation preserves DOM order and suppresses only the duplicate CTA", () => {
  assert.doesNotMatch(css, /\.rh-navigation\s*\{[^}]*\border\s*:/);
  assert.match(css, /@media\s*\(max-width:\s*900px\)\s*\{[\s\S]*?\.rh-header-cta\s*\{\s*display:\s*none/);
  assert.match(home, /<nav[^>]*>[\s\S]*?href="#quote"[^>]*>Contact<\/a>[\s\S]*?<\/nav>/);
  assert.match(home, /href="#quote"[^>]*>Discuss Your Loan/);
});
test("hero services link names its destination and footer heading is distinct", () => {
  assert.match(home, /href="#services"[^>]*>Explore loan options<\/a>/);
  assert.match(home, /<h2>Resources<\/h2>/);
});
test("footer contact links have a comfortable touch target and narrow layout", () => {
  assert.match(css, /\.rh-footer li a\s*\{[^}]*min-height:\s*44px/);
  assert.match(css, /@media\s*\(max-width:\s*620px\)\s*\{[\s\S]*?\.rh-footer-grid\s*\{\s*grid-template-columns:\s*1fr/);
  assert.match(home, /phoneHref:\s*"tel:\+19494499570"/);
  assert.match(home, /emailHref:\s*"mailto:Ellisandersen@ratehunter\.net"/);
});

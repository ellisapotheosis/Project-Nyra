import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const home = read("../src/app/page.tsx");
const quote = home.match(/<section\s+id="quote"[\s\S]*?<\/section>/)?.[0] ?? "";

test("quote section does not collect contact info without an intake backend", () => {
  assert.ok(quote, "quote section must exist");
  assert.doesNotMatch(quote, /<(?:form|input|select|textarea)\b/);
  assert.doesNotMatch(quote, /pre-qualification in 2 minutes|within 1 hour/i);
});

test("quote section offers direct, confirmed current contact destinations", () => {
  assert.match(home, /phoneHref:\s*"tel:\+19494499570"/);
  assert.match(home, /emailHref:\s*"mailto:Ellisandersen@ratehunter\.net"/);
  assert.match(quote, /href=\{contact\.emailHref\}/);
  assert.match(quote, /href=\{contact\.phoneHref\}/);
  assert.match(home, /smsHref:\s*"sms:\+19494499570"/);
  assert.match(home, /phone:\s*"\+1 \(949\) 449-9570"/);
});

test("the three borrower entry pages do not link to the unavailable calendar", () => {
  for (const path of [
    "../src/app/page.tsx",
    "../src/app/programs/page.tsx",
    "../src/app/blog/conventional-purchase-guide/page.tsx",
  ]) {
    const source = read(path);
    assert.doesNotMatch(source, /calendly\.com|contact\.calendly/);
    assert.match(source, /href="\/?#quote"/);
  }
});


test("the spatial landing routes directly to current contacts, not the unavailable calendar", () => {
  const source = read("../../ratehunter-3d/index.html");
  assert.match(source, /href="tel:\+19494499570"/);
  assert.match(source, /href="mailto:Ellisandersen@ratehunter\.net"/);
  assert.doesNotMatch(source, /calendly\.com|19493783133|eandersen@westcapitallending\.com/i);
});

test("phone is the primary inquiry channel while email service is transitioning", () => {
  assert.ok(quote.indexOf("href={contact.phoneHref}") < quote.indexOf("href={contact.emailHref}"));
  assert.match(quote, /href=\{contact\.phoneHref\}\s+className="[^"]*bg-\[#c9a84c\]/);
  const source = read("../../ratehunter-3d/index.html");
  assert.match(source, /class="button primary" href="tel:\+19494499570"/);
});

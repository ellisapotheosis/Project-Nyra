import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
const read = name => readFileSync(new URL("../src/app/"+name, import.meta.url), "utf8");

test("directory does not advertise nonexistent program or article routes", () => {
  const programs=read("programs/page.tsx"), blog=read("blog/page.tsx");
  assert.doesNotMatch(programs, /href=\{`\/programs\/\$\{/);
  assert.doesNotMatch(blog, /href=\{`\/blog\/\$\{/);
  assert.match(blog, /href="\/blog\/conventional-purchase-guide"/);
  assert.match(programs, /href="\/#quote"/);
  assert.match(blog, /href="\/#quote"/);
});
test("resource pages avoid invented lender counts, live rates, and unpublished dates",()=>{
  const program=read("programs/page.tsx"),blog=read("blog/page.tsx"),guide=read("blog/conventional-purchase-guide/page.tsx");
  for(const source of [program,blog,guide]) assert.doesNotMatch(source,/500\+ lenders|\$766K|rates?\s*[~(]*\d+(?:\.\d+)?\s*[-–]\s*\d+(?:\.\d+)?%/i);
  assert.doesNotMatch(blog,/new Date\(post\.date\)/);
  assert.match(blog,/Guide not yet published/);
});

test("loan topic category buttons have an accessible named group", () => {
  const programs = read("programs/page.tsx");
  assert.match(programs, /<div\b(?=[^>]*\brole="group")(?=[^>]*\baria-label="Loan topic categories")[^>]*>/);
  assert.match(programs, /aria-pressed=\{selectedCategory === cat\}/);
});

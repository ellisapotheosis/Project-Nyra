import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");

test("native fragment links can transfer keyboard focus to chapter articles", () => {
  assert.match(read("./CinematicAnimatic.tsx"), /<article id=\{chapter\.id\}[^>]*tabIndex=\{-1\}/s);
  assert.match(read("./cinematic.module.css"), /\.chapter:focus-visible\s*\{[^}]*outline:/);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { operationsPlan } from "../lib/operations-plan.ts";

test("operational plan assigns a single distinct responsibility to each candidate", () => {
  assert.deepEqual(operationsPlan.map((item) => item.id), [
    "codex", "litellm", "orca", "clawteam", "openclaw", "worker", "creative",
  ]);
  assert.equal(new Set(operationsPlan.map((item) => item.role)).size, operationsPlan.length);
  assert.ok(operationsPlan.every((item) => item.state === "unverified"));
  assert.ok(operationsPlan.every((item) => item.acceptance.length > 15 && item.boundary.length > 15));
  assert.ok(operationsPlan.every((item) => !Object.hasOwn(item, "url")));
});

test("control panel distinguishes planned work from verified runtime and does not add action endpoints", () => {
  const source = readFileSync(new URL("../components/nexus-console.tsx", import.meta.url), "utf8");
  assert.match(source, /id: "operations", label: "Agent operations"/);
  assert.match(source, /activeSection === "operations"/);
  assert.match(source, /Not a live agent dashboard/);
  assert.match(source, /operationsPlan.map/);
  assert.equal((source.match(/fetch\(/g) ?? []).length, 1);
});

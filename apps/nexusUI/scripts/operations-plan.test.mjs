import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { operationsPlan } from "../lib/operations-plan.ts";

test("operational plan assigns a single distinct responsibility to each candidate", () => {
  assert.deepEqual(operationsPlan.map((item) => item.id), [
    "codex", "litellm", "orca", "opencode", "openclaw", "worker", "creative",
  ]);
  assert.equal(new Set(operationsPlan.map((item) => item.role)).size, operationsPlan.length);
  assert.ok(operationsPlan.every((item) => item.state === "unverified"));
  assert.ok(operationsPlan.every((item) => item.acceptance.length > 15 && item.boundary.length > 15));
  assert.ok(operationsPlan.every((item) => !Object.hasOwn(item, "url")));
  const codex = operationsPlan.find((item) => item.id === "codex");
  assert.match(codex.acceptance, /separate OpenCode/);
  assert.doesNotMatch(codex.acceptance, /mixed-model/);
  const claw = operationsPlan.find((item) => item.id === "openclaw");
  assert.match(claw.boundary, /text-only/);
  assert.match(claw.boundary, /no node pairing/);
  const worker = operationsPlan.find((item) => item.id === "opencode");
  assert.match(worker.name, /OpenCode/);
  assert.match(worker.boundary, /no nested agents/i);
  assert.match(worker.acceptance, /Codex/);
  assert.ok(operationsPlan.every((item) => !/ClawTeam|OpenHarness/.test(item.name)));
});

test("control panel distinguishes planned work from verified runtime and does not add action endpoints", () => {
  const source = readFileSync(new URL("../components/nexus-console.tsx", import.meta.url), "utf8");
  assert.match(source, /id: "operations", label: "Agent operations"/);
  assert.match(source, /activeSection === "operations"/);
  assert.match(source, /Not a live agent dashboard/);
  assert.match(source, /operationsPlan.map/);
  assert.equal((source.match(/fetch\(/g) ?? []).length, 1);
});

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

test("Twenty metadata tool error contract passes offline", () => {
  const repository = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const service = resolve(repository, "services/twenty-mcp-jezweb");
  const result = spawnSync(process.execPath, [
    "--test", "--test-reporter=tap", resolve(service, "tests/metadata-error-contract.node.cjs"),
  ], {
    cwd: service,
    env: { NODE_ENV: "test" },
    encoding: "utf8",
    timeout: 60_000,
    maxBuffer: 512 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  // Never forward a child environment or an unbounded failure dump.
  expect(result.error, "Offline test runner could not complete").toBeUndefined();
  expect(result.status, "Offline metadata regression failed").toBe(0);
  expect(result.stdout).toMatch(/^# tests [1-9]\d*$/m);
  expect(result.stdout).toMatch(/^# fail 0$/m);
}, 65_000);

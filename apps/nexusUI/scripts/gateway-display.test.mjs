import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseGatewayStatus } from "../lib/gateway-display.ts";

const now = "2026-12-25T00:00:00.000Z";
test("only a single recognized readiness result is displayed", () => {
  assert.deepEqual(parseGatewayStatus({ checkedAt: now, probes: [{ id: "litellm", status: "healthy" }] }), {
    checkedAt: now, probes: [{ id: "litellm", status: "healthy" }],
  });
  for (const value of [
    null, { checkedAt: now, probes: [] },
    { checkedAt: now, probes: [{ id: "grafana", status: "healthy" }] },
    { checkedAt: now, probes: [{ id: "litellm", status: "online" }] },
    { checkedAt: "not a timestamp", probes: [{ id: "litellm", status: "healthy" }] },
    { checkedAt: now, probes: [{ id: "litellm", status: "healthy" }, { id: "grafana", status: "healthy" }] },
  ]) assert.equal(parseGatewayStatus(value), null);
});

test("UI states intended access and privacy policy without claiming six live probes or unavailable workers", () => {
  const source = readFileSync(new URL("../components/nexus-console.tsx", import.meta.url), "utf8");
  assert.match(source, /title="Gateway readiness"/);
  assert.match(source, /Private workloads: local only; unavailable/);
  assert.doesNotMatch(source, /title="Live probes"|RTX 5090, 3090 Ti, and 3060/);
  assert.match(source, /setProbes\(\[\]\)/);
});

// Existing Nexus CI test entry point also exercises the native plugin contract.
import "./plugin-contract.test.mjs";

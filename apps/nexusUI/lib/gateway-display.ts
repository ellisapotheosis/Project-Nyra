import type { ProbeStatus } from "./nexus-data";

type GatewayStatus = {
  checkedAt: string;
  probes: { id: "litellm"; status: ProbeStatus }[];
};

const states = ["healthy", "degraded", "offline", "unknown"] as const;

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseGatewayStatus(value: unknown): GatewayStatus | null {
  if (!object(value) || typeof value.checkedAt !== "string" ||
      !Number.isFinite(Date.parse(value.checkedAt)) ||
      !Array.isArray(value.probes) || value.probes.length !== 1) return null;
  const probe: unknown = value.probes[0];
  if (!object(probe) || probe.id !== "litellm" ||
      typeof probe.status !== "string" ||
      !(states as readonly string[]).includes(probe.status)) return null;
  return {
    checkedAt: value.checkedAt,
    probes: [{ id: "litellm", status: probe.status as ProbeStatus }],
  };
}

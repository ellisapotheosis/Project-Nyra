export type ProbeStatus = "healthy" | "degraded" | "offline" | "unknown";

export type ServiceProbe = {
  id: string;
  name: string;
  purpose: string;
  access: "private" | "access-gated" | "pages";
  kind:
    "router" | "model-proxy" | "observability" | "worker-ui" | "integration";
};

export type WorkerNode = {
  id: string;
  name: string;
  host: string;
  gpu: string;
  role: string;
  status: "online" | "standby" | "disconnected" | "unknown";
  heartbeat: string;
  notes: string[];
};

export type ControlSurface = {
  id: string;
  name: string;
  href: string;
  access: "public" | "access-gated" | "private" | "pages";
  purpose: string;
};

export type ModelProvider = {
  id: string;
  name: string;
  kind: "cloud" | "local" | "routing" | "assistant";
  endpoint: string;
  status: "enabled" | "standby" | "offline";
  notes: string[];
};

export const serviceProbes: ServiceProbe[] = [
  {
    id: "litellm",
    name: "LiteLLM",
    purpose: "Model gateway, routing, budgets, and fallbacks",
    access: "access-gated",
    kind: "router",
  },
  {
    id: "grafana",
    name: "Grafana",
    purpose: "Dashboards and alerting surfaces",
    access: "access-gated",
    kind: "observability",
  },
  {
    id: "prometheus",
    name: "Prometheus",
    purpose: "Metrics collection",
    access: "private",
    kind: "observability",
  },
  {
    id: "loki",
    name: "Loki",
    purpose: "Log aggregation",
    access: "private",
    kind: "observability",
  },
  {
    id: "openlit",
    name: "OpenLIT",
    purpose: "LLM telemetry and tracing",
    access: "access-gated",
    kind: "observability",
  },
  {
    id: "worker-5090-ui",
    name: "Nerve UI 5090",
    purpose: "RTX 5090 operator and workload view",
    access: "private",
    kind: "worker-ui",
  },
];

export const controlSurfaces: ControlSurface[] = [
  {
    id: "projectnyra",
    name: "Project Nyra App",
    href: process.env.NEXT_PUBLIC_WEBAPP_URL ?? "https://app.projectnyra.com",
    access: "access-gated",
    purpose: "Broker app, product routes, and customer workflows",
  },
  {
    id: "projectnyra-home",
    name: "Project Nyra Home",
    href: process.env.NEXT_PUBLIC_PROJECT_URL ?? "https://projectnyra.com",
    access: "pages",
    purpose: "Public landing page and platform entry",
  },
];

export const modelProviders: ModelProvider[] = [
  {
    id: "litellm",
    name: "LiteLLM",
    kind: "routing",
    endpoint: "Private model gateway",
    status: "standby",
    notes: [
      "Provider routing proxy",
      "Budget and fallback policy",
      "Private policy must be verified before borrower use",
    ],
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    kind: "cloud",
    endpoint: "https://openrouter.ai/api/v1",
    status: "standby",
    notes: [
      "Cloud model access",
      "Use through LiteLLM",
      "Keep token references server-side",
    ],
  },
  {
    id: "vybestack-jefe",
    name: "VYBESTACK / LLXPRT-JEFE",
    kind: "assistant",
    endpoint: "private subscription-backed route",
    status: "standby",
    notes: [
      "Operator choice routing",
      "LLXPRT-backed",
      "Keep off public exposure",
    ],
  },
  {
    id: "vybestack-code",
    name: "VYBESTACK / LLXPRT-CODE",
    kind: "assistant",
    endpoint: "private subscription-backed route",
    status: "standby",
    notes: [
      "Coding lane",
      "Can be disconnected on worker 5090",
      "Prefer private transport",
    ],
  },
  {
    id: "letta",
    name: "Letta",
    kind: "assistant",
    endpoint: "memory-manager orchestration lane",
    status: "standby",
    notes: [
      "Memory manager",
      "No direct system-of-record writes",
      "Use through LiteLLM MCP",
    ],
  },
  {
    id: "waveterm",
    name: "WaveTerm",
    kind: "local",
    endpoint: "desktop operator shell",
    status: "standby",
    notes: ["Local operator terminal", "Useful for live ops", "Keep private"],
  },
  {
    id: "zellij",
    name: "Zellij",
    kind: "local",
    endpoint: "workspace orchestration panes",
    status: "standby",
    notes: [
      "Pane orchestration",
      "Private local tool",
      "Useful for worker control",
    ],
  },
];

export const workerNodes: WorkerNode[] = [
  {
    id: "worker-rtx5090",
    name: "worker-rtx5090",
    host: "RTX 5090 laptop",
    gpu: "RTX 5090 Laptop · 24 GB reported",
    role: "Primary high-throughput model host",
    status: "unknown",
    heartbeat: "Not monitored here",
    notes: [
      "Disconnectable lane",
      "Best for heavy sessions",
      "Can be powered by LLXPRT subscription",
    ],
  },
];

export const routeSplit = [
  {
    label: "projectnyra.com",
    detail: "Public landing page on Cloudflare Pages",
    badge: "public",
  },
  {
    label: "app.projectnyra.com",
    detail: "Main broker app and product routes",
    badge: "access-gated",
  },
  {
    label: "nexus.projectnyra.com",
    detail: "Read-only gateway status; separate from LiteLLM Admin",
    badge: "access-gated",
  },
  {
    label: "litellm.projectnyra.com",
    detail: "Protected LiteLLM gateway",
    badge: "access-gated",
  },
  {
    label: "openmemory.projectnyra.com",
    detail: "Memory UI / tools",
    badge: "access-gated",
  },
  {
    label: "grafana.projectnyra.com",
    detail: "Observability dashboards",
    badge: "access-gated",
  },
];

export function counts() {
  return {
    controls: controlSurfaces.length,
    workers: workerNodes.length,
    providers: modelProviders.length,
    probes: serviceProbes.length,
  };
}

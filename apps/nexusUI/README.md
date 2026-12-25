# Nyra LiteLLM Control Plane UI

The Pages candidate preserves the existing `.open-next` deployment path.
The raw OpenNext adapter tree is moved to a Git-ignored `.wrangler/` build
archive after validation; only the verified static assets and isolated
`_worker.js/` directory remain in the deployable root. OpenNext officially
targets Workers; this Pages compatibility artifact is covered by the local/CI
preview checks and must be verified before any production publish.

Operator console for the Project Nyra control plane.

This app is the separate surface for:

- LiteLLM model-router and fallback visibility
- LiteLLM MCP proxy aggregation and scoped tool inventory
- Skill database/context-budget visibility
- LiteLLM routing intent
- Grafana, Prometheus, Loki, and OpenLIT links
- worker host status and private Nerve UI links
- access and hostname policy

It is intentionally separate from `apps/projectnyra`.

The same `*.projectnyra.com` hostname can be served in two ways:

- public through Cloudflared plus Cloudflare Access
- private through Tailscale SplitDNS for the same hostname

The hostname does not need to change when the access path changes.

## Run

```bash
pnpm install
pnpm --filter @nyra/projectnyra-nexus dev
```

Default local URL:

```text
http://localhost:3016
```

## Build

```bash
pnpm --filter @nyra/projectnyra-nexus typecheck
pnpm --filter @nyra/projectnyra-nexus build
```

## Environment

Copy `.env.example` to `.env.local` if you want to override defaults.

```bash
cp .env.example .env.local
```

The app is designed to be usable with Cloudflare Access, Cloudflared tunneling, or a Pages-style deployment fronting the same control plane.

## Hostname split

- `projectnyra.com`: public landing page
- `app.projectnyra.com`: product app
- `nexus.projectnyra.com`: control-plane console
- `litellm.projectnyra.com`: protected LiteLLM API and MCP endpoint
- `openmemory.projectnyra.com`: memory UI

## Notes

This UI only renders desired state and live probes. It should not be used to store raw tokens or secret values.

## Gateway transition

Nexus is a read-only status and inventory view. Use LiteLLM's separate private
Admin UI for model routing, virtual keys, MCP tool permissions, and Skills Hub.

Set `NYRA_LITELLM_STATUS_ORIGIN` only in the Nexus server runtime, to the
reviewed internal HTTP(S) origin without a path or credentials. With no origin,
unreachable/authenticated upstream, or a redirect, the console reports unknown.
A healthy response is only gateway readiness, not proof that any model or tool
is working. Do not publish an admin key or make LiteLLM management endpoints
public to make the status indicator green.

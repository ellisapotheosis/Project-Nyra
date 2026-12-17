# Project Nyra

AI-powered mortgage lead automation platform built around a **control-plane / compute-plane** architecture.

## Executive summary

Project Nyra is an intelligent mortgage automation platform designed to ingest mortgage leads, normalize and dedupe them, write system-of-record data into **Twenty CRM**, run compliant multichannel drip campaigns, and provide a broker-facing AI assistant.

## Deployment status

The current rollout target is the Oracle VPS plus the RTX 5090 laptop. Start with the [host inventory](./infra/hosts/README.md) and the [two-host staging proposal](https://github.com/ellisapotheosis/Project-Nyra/pull/944). The staging proposal is not a live deployment. Older host docs describe the broader cluster; do not use them to infer current service availability or run a blanket stack start.

## Monorepo Structure

```text
Project-Nyra/
├── apps/                    # Frontend applications
│   ├── projectnyra/          # Canonical broker command center
│   ├── ratehunter/           # Public mortgage landing and lead capture
│   └── nexusUI/              # Separate control-plane UI
├── services/                # Backend microservices
│   ├── crm-api/             # Twenty integration boundary
│   ├── campaign-engine/     # Campaign definitions and control
│   ├── quote-api/           # Deterministic mortgage math (FastAPI)
│   └── ...
├── packages/                # Shared packages and utilities
├── infra/                   # Infrastructure as code
│   └── hosts/               # Per-host Docker Compose and configs
└── docs/                    # Architecture and execution plans
```

## Quick Start

Use Node 24 and the version of pnpm pinned in `package.json`. The locked install on the audited main snapshot is blocked; track the [lockfile repair](https://github.com/ellisapotheosis/Project-Nyra/pull/941). Do not regenerate the lockfile as an onboarding workaround.

```bash
# Install dependencies with the committed lockfile
pnpm install --frozen-lockfile

# Start development environment
pnpm dev

# Build all packages
pnpm build

# Run tests
pnpm test
```

## Documentation

- [AGENTS.md](./AGENTS.md) - Global project contract for AI agents.
- [GEMINI.md](./GEMINI.md) - Specific rules for Gemini CLI.
- [Documentation portal](./docs/README.md) - Start here for architecture and operating guides.
- [Master architecture](./docs/architecture/MASTER_ARCHITECTURE.md) - System design, not a live host inventory.
- [Application execution plan](./docs/applications/apps/EXECUTION_PLAN_APPS.md) - Software engineering playbook.
- [Historical infrastructure execution plan](./docs/archive/EXECUTION_PLAN_INFRA.md) - Reference only.

---

**Built with ❤️ by the Project Nyra Team**

# Compose source of truth

The active temporary host definitions are under `infra/hosts/oracle-vps/` and
`infra/hosts/worker-rtx5090/`. Use each host's `docker-compose.aio.yml`.
`infra/hosts/worker-rtx5090-aio/` includes those files without duplicating
services. All other host definitions are under `infra/hosts/_archive/`, whose
Compose files are retained for reference, never selected by AIO. Shared
templates are not independently runnable stacks.

See the [two-host runbook](hosts/README.md). For an offline check run
`bash scripts/ci/validate-infra.sh` with Docker Compose available. Compose
files outside a host subdirectory of `infra/hosts/` remain a source-boundary
violation. A passing render does not start or verify actual hosts.

# Temporary two-host AIO
- Follow repository permissions and inherited AGENTS guidance. Start here, not from historical host wrappers.
- Keep the workstation checkout authoritative. Run read-only Git status, inspect effective Compose and overlays with sanitized tooling, and record what is tracked vs. local-only vs. live.
- Never log resolved Compose, keys, Infisical results, account identifiers, or borrower data. Never classify customer data by asking a model.
- Treat `nyra-private` as a dedicated, local-only trust boundary. No external route, credential, callbacks, or retry. Require independent IPv4/IPv6 egress enforcement and outage testing before real data.
- Codex owns engineering acceptance. One worker lifecycle owner per job, isolated worktrees, bounded retries, no account-token export or provider limit workarounds.
- No live service changes, migrations, privileged policy edits, downloads to user hosts, or image deployment without the applicable approval. Do not use historical broad shutdown.
- Run `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s infra/hosts/worker-rtx5090-aio/tools -v` from root. Follow [APOTHEOSIS.md](APOTHEOSIS.md) for runtime verification and rollback.
- Current service definitions live in the two canonical host directories; this AIO folder contains includes only. Use the [central host runbook](../README.md).

- Revised pilot owner workflow: native Codex plus isolated OpenCode, Orca supervision, no default swarm. Read [current operation ledger](../../../docs/ai-orchestration/REVISED_AGENT_PILOT.md) before changes. The free-cloud route is disabled; neither mixed Codex routing nor the laptop-only candidate is private-qualified.

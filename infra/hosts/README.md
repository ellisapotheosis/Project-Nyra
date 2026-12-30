# Project Nyra: temporary two-host AIO

| Role | Authoritative staged Compose | Stable canary project | Default service |
|---|---|---|---|
| RTX 5090 laptop | [worker-rtx5090/docker-compose.aio.yml](worker-rtx5090/docker-compose.aio.yml) | `nyra-aio-worker` | Ollama on 21434 plus a bearer-protected inference edge on 21435, both loopback only |
| Oracle VPS | [oracle-vps/docker-compose.aio.yml](oracle-vps/docker-compose.aio.yml) | `nyra-aio-oracle` | LiteLLM on 14000, one tailnet-worker alias, loopback only |

`worker-rtx5090-aio/` exposes both paths through Compose includes; service definitions are not duplicated. The [canonical Makefile](Makefile) runs either entrypoint; the repository root, per-host and AIO Makefiles include it. The former per-host Makefiles are kept in the archive and must not be run in place. The existing broad `docker-compose.yml` files under the two active hosts remain available as **legacy compatibility**, but no default AIO target starts them. The other hosts are under [`_archive/`](_archive/README.md). RTX 3060 was already absent. The worker's optional Mission Control build context now lives alongside the worker rather than importing the archived orchestrator.

**Staged canary only.** The authoritative laptop working tree and host state were not available for this repository implementation. These definitions are not proof that live Nyra currently uses them or that every production dependency is migrated. No Oracle/laptop services, data, volumes, Tailscale policies, credentials, or existing projects were touched. Capture local `git status --short --branch` and reconcile any local AIO overrides before applying a patch or changing a daemon.

## Read-only preflight

Requires Python 3 and Docker Compose v5.8.1 verified for this revision (v2.40.3 was the earlier baseline) (Compose include support is required). With the Compose plugin available, from repo root:

```bash
make plan
make validate
make -C infra/hosts/worker-rtx5090-aio config
bash scripts/ci/validate-infra.sh
```

The config path uses synthetic inputs and isolated command environment. It renders both the canonical and AIO views independently, checks exact per-role service inventories, digest shape, loopback publication, a single read-only LiteLLM config, no unexpected credential environment, a tailnet HTTPS endpoint and no fallback. This does not query a daemon or download images. `NYRA_AIO_COMPOSE_BIN=/approved/path/to/docker-compose` may select a verified standalone binary for **offline config only**. Without real GPU/daemon access, no runtime readiness is implied.

## First controlled rollout

1. On each actual host, privately inventory Docker daemon, architecture, free disk, existing Compose projects/network/ports; on worker check `nvidia-smi` and Docker GPU integration. The project names here are intentionally new. If loopback 21434/21435/14000 are occupied, don't stop or overwrite a working service to make room. Verify Docker Engine publication enforcement (including [localhost ports on pre-28 releases](https://docs.docker.com/engine/network/port-publishing/)) and local firewall rules. Use the actual `hostname` from each independently identified host. Distinct explicit named Docker contexts must point to each host's own local Unix socket or Windows named pipe. Remote contexts are rejected because bind paths are host-local.
2. Start from [the environment schema](worker-rtx5090-aio/.env.aio.example). Store role-specific files privately, mode 0600 on Unix. The templates include current candidate Ollama, Caddy and LiteLLM image **digests** from the reviewed lock; independently verify the actual platform and provenance and load the images after approved downloads. Do not use the synthetic fixture or a model/provider API credential. The launcher cannot pull or build images. It verifies the independently recorded daemon name and Linux platform; Oracle startup also requires its explicitly named worker to exist in the local tailnet (an offline peer is allowed). Membership is not proof of ACL enforcement or egress isolation. Use a dedicated `sk-` test gateway master key limited to the operator and a separate shared worker-edge token present only on these two hosts. Use the approved secret store. Leave foreign providers off.
3. On the worker after approval, start only the loopback canary. Check readiness, load the approved pinned local model via the local canary, and benchmark on port 21434 from the worker using synthetic data. For cross-host access, review [Tailscale Serve](https://tailscale.com/kb/1312/serve), existing Serve configuration, DNS and ACLs/grants. With explicit network approval, target only the inference edge on `http://127.0.0.1:21435` privately over HTTPS for the designated Oracle identity. Do not expose the raw Ollama listener on 21434. The edge permits authenticated POST `/v1/chat/completions` and GET `/v1/models`; other paths/methods are rejected. Never use Funnel or a public bind.
4. On Oracle after approval, set both the independently verified worker FQDN and the matching reviewed URL `https://<worker>.<tailnet>.ts.net/v1` endpoint, use `openai/<exact-ollama-model-id>`, start only the gateway and validate authenticated health/inference. Run synthetic worker-offline, bad-key and bad-route tests. Do not route private borrower/CRM data through this canary: it does not implement private-lane egress ACLs, request-level routing override denial, or sensitive isolation. Only after separate protection and approvals should an operator expose the Oracle gateway to selected clients across the tailnet.
5. Keep OpenClaw, memory, CRM, public/free/provider fallback, NPU and optional legacy overlays off for the first canary. The optional independent [Twenty CRM](oracle-vps/TWENTY-AIO.md) stack has its own database and volumes; follow its separate migration and acceptance gate. Reconcile real dependencies and validate them separately instead of loading the former monolith. Oracle process liveness does not imply worker readiness. Default restart policy for canaries is intentionally off.

Commands for approved operations, run on the named host (replace paths/context locally; no secrets in chat or command arguments):

```bash
# RTX 5090 laptop
make up-worker WORKER_CONTEXT=worker-local WORKER_HOSTNAME=actual-laptop-name WORKER_DAEMON_NAME=verified-worker-daemon WORKER_PLATFORM=linux/amd64 WORKER_ENV_FILE=/secure/worker.env NYRA_AIO_APPLY=1
make status-worker WORKER_CONTEXT=worker-local WORKER_HOSTNAME=actual-laptop-name WORKER_DAEMON_NAME=verified-worker-daemon WORKER_PLATFORM=linux/amd64 WORKER_ENV_FILE=/secure/worker.env
# Oracle VPS, after private worker HTTPS and ACLs are verified
make up-oracle ORACLE_CONTEXT=oracle-local ORACLE_HOSTNAME=actual-vps-name ORACLE_DAEMON_NAME=verified-oracle-daemon ORACLE_PLATFORM=actual-linux-platform ORACLE_EXPECTED_WORKER_FQDN=verified-worker.tailnet.ts.net ORACLE_ENV_FILE=/secure/oracle.env NYRA_AIO_APPLY=1
make status-oracle ORACLE_CONTEXT=oracle-local ORACLE_HOSTNAME=actual-vps-name ORACLE_DAEMON_NAME=verified-oracle-daemon ORACLE_PLATFORM=actual-linux-platform ORACLE_EXPECTED_WORKER_FQDN=verified-worker.tailnet.ts.net ORACLE_ENV_FILE=/secure/oracle.env
```

If test escalation fails, stop only the canary roles using `stop-oracle` and `stop-worker` with the same role-specific context, expected hostname, daemon name, platform, protected env file, and confirmation, in that order. No blanket `down`, volume deletion, or production project name reuse. Revert source using a reviewed reverse patch, not by resetting local edits. For a routed candidate rollback, restore the prior explicitly approved Serve rules without disturbing other rules.

See [Operation Apotheosis](worker-rtx5090-aio/APOTHEOSIS.md) for research, historical risks and the benchmark setup. Its original report described the earlier missing-manifest baseline; this page is the current repository staging runbook. The previously observed 188 broader test failures and separate OpenClaw plugin gate are not resolved by laying out two hosts.

### Create a local canary env without opening or overwriting an existing .env

The canonical hosts each have an `.env.aio.example` listing the variables their
staged Compose files require. Do not reuse a legacy `.env` or put local values in
the public repository. The helper creates a separate Git-ignored `.env.aio.local`
with mode 0600, refuses existing files and symlinks, and never displays values.
Run only from the actual role's Linux checkout (WSL Linux filesystem if applicable),
not from a shared drive or cloud clone.

```bash
# On the actual Oracle VPS, from the repository root:
python3 infra/hosts/worker-rtx5090-aio/tools/init_aio_env.py --role oracle-vps --on-host "$(hostname)"
# On the actual worker, from the repository root:
python3 infra/hosts/worker-rtx5090-aio/tools/init_aio_env.py --role worker-rtx5090 --on-host "$(hostname)"
```

The Oracle helper generates a **dedicated canary** LiteLLM administrator key, not a
replacement for any live key. Use the same new worker-edge token in both host
files via your approved secret store; the script deliberately does not transfer
or generate mismatched tokens. Verify the prefilled immutable image digests against the lock and fill the
worker model/address locally. The worker model is intentionally unset; the
operator must verify the current authenticated worker /v1/models catalog and
set NYRA_AIO_WORKER_MODEL explicitly to openai/<exact backend id>. The recorded
Glimmer llama.cpp pilot alias is Muse-Glimmer-1.5-30B-Abliterated-INT4-Q4_K
(see [source snapshot](worker-rtx5090/glimmer-pilot/README.md)); use
openai/Muse-Glimmer-1.5-30B-Abliterated-INT4-Q4_K only after the exact identity
is actually present and healthy. AIO Ollama is a separate runtime, not a way
to automatically load the llama.cpp GGUF. Historical Qwen vLLM/Ollama
configuration is not the active model and must not be started automatically.
If the model is unavailable or the worker offline, leave the route closed.
Then pass the destination explicitly as the
relevant `ORACLE_ENV_FILE` or `WORKER_ENV_FILE` to the make target. This starts
nothing and does not configure optional OpenClaw, cloud-provider, or Skills Hub
credentials.

### Oracle gateway acceptance, without printing tokens

After an operator starts the isolated Oracle canary on 127.0.0.1:14000, use the
loopback-only acceptance probe. Default invocation prints the plan and does not
send requests. An explicit check must use an operator-reviewed key injected
privately as `NYRA_AIO_GATEWAY_PROBE_KEY`. The helper does not read env files,
follow redirects, use inherited proxies, show provider bodies, or start services.

```bash
python3 infra/hosts/worker-rtx5090-aio/tools/verify_gateway.py
python3 infra/hosts/worker-rtx5090-aio/tools/verify_gateway.py --execute
```

This verifies liveness, rejection without a key, and exactly one advertised
`nyra-local` alias for that reviewed key. Only after verifying effective
config and network egress controls, the operator may add `--completion` for one
bounded synthetic request. The probe does not establish private data eligibility:
verify laptop-offline failure, absence of alternative routes, and host/container
egress independently. Do not use an unrestricted production key for this check.

### Version and model trial gates

- Candidate [LiteLLM v1.115.1](https://github.com/BerriAI/litellm/releases/tag/v1.115.1):
  inspect the official image index from the trusted host, confirm the actual
  platform child digest, pin the reviewed image, and check non-root mount access.
  Keep this single-route canary free of external provider credentials. For a
  *separate* staging stack, test private admin/UI access and MCP key tool subsets.
  [Skills Hub publication](https://docs.litellm.ai/docs/skills_gateway/access)
  can be public; do not publish internal skills or run live database migrations.
- Candidate [Qwen4-35B-A3B GGUF](https://huggingface.co/ggml-org/Qwen4-35B-A3B-GGUF):
  do not change the default worker model. In a separate reviewed llama.cpp
  session, test text-only Q4_K_M hybrid placement (24 GB VRAM plus system RAM),
  starting at 4K context and concurrency one. Inspect actual GPU/CPU placement
  and headroom before 8K. If using the existing benchmark, first check its dry
  run with the local backend alias and port `8080`; use a synthetic workload only.
  Report actual VRAM, RAM, TTFT, generation rate and tool validity next to the
  Qwen3.8 baseline. No runtime performance on this hardware is assumed.
- Candidate [OpenClaw v2026.12.20](https://github.com/openclaw/openclaw/releases/tag/v2026.12.20):
  verify the platform digest and vendor config schema before staging. Use a fresh
  state directory, loopback owner-only token auth, disabled heartbeat, no model
  provider/chat, channels, paired nodes, memory, MCP, or privileged mounts for
  the first canary. Treat outbound policy as a separate boundary. Do not bypass
  the legacy FalkorDB plugin trust error or touch existing OpenClaw volumes.

**Registry candidates verified 2026-12-25.** See [the version and image lock](worker-rtx5090-aio/image-lock.aio.json) for immutable OCI indexes and Linux amd64/arm64 child manifests of LiteLLM 1.115.1, Ollama 0.40.26, Caddy 2.11.9 and optional OpenClaw 2026.12.20. Index response bytes matched their reported SHA-256 digests. This is registry identity, not signature verification, security attestation, or host qualification. Before any live install verify official provenance, architecture and actual GPU/runtime compatibility. Check the [LiteLLM security advisories](https://github.com/BerriAI/litellm/security/advisories), including the inconsistent affected-range/patch metadata for GHSA-mpqq-3cc5-fgh2; independently test key-log rejection. See also [Caddy advisories](https://github.com/caddyserver/caddy/security/advisories) and [Ollama local-only configuration](https://docs.ollama.com/faq). No image was pulled or started to create this lock.

The worker limits one resident model, one parallel request, 8K context, four queued requests, no cloud mode and a 40 GiB container memory ceiling (not reservation). The edge has 256 MiB/0.5 CPU and Oracle gateway 4 GiB/1.5 CPU ceilings. Actual Windows/WSL memory limits, GPU and host headroom must be measured before the canary. The Caddy executable fixture validated authenticated method/path allowlisting and removal of the worker token before proxying, using synthetic loopback endpoints. This is not a real host inference benchmark.

## Revised development pilot (December 28)

The [revised operation ledger](../../docs/ai-orchestration/REVISED_AGENT_PILOT.md)
is the current agent implementation and resume guide. Preserve both AIO
listeners and data. Native owner Codex plus isolated OpenCode and Orca
supervision replace any default swarm. The new pilot remains inactive; only
explicitly approved host qualification can enable private DEV services.

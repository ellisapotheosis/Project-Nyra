# Operation Apotheosis: temporary AIO audit, implementation, and runbook

> **Superseded model guidance (Dec 29):** The Qwen download/benchmark commands and model selection below preserve a historical audit, not a current start instruction. Qwen is retired from the active pilot. The owner-selected Glimmer llama.cpp GGUF identity is documented in [Glimmer pilot source](../worker-rtx5090/glimmer-pilot/README.md); verify actual authenticated worker catalog, resource/thermal guards and current readiness separately. Do not load a model automatically or substitute an Ollama/vLLM tag. See the [current runbook](../README.md).

> **Follow-up:** This report describes the missing-manifest baseline. The new staged split is now defined. Use the [current two-host runbook](../README.md) for commands and status. The actual laptop checkout and host state are still unverified.

**Baseline:** GitHub `main` at `89636788b32e890205254fc83806d6cfdeb3dcf8`, audited December 16, 2026 in a clean isolated cloud worktree. A different cloud worktree held the CI draft edits and was preserved. The only available computer was the cloud executor, not the laptop or Oracle daemon. The workstation checkout, Tailscale identity/ACLs, actual containers/digests, storage, GPU/CPU, NPU, and current account quotas are **unverified**. No services were started or stopped. No secrets, customer records, model downloads, paid calls, or provider sessions were used.

## 1. What Nyra actually contains

- [The AIO tree](https://github.com/ellisapotheosis/Project-Nyra/tree/89636788b32e890205254fc83806d6cfdeb3dcf8/infra/hosts/worker-rtx5090-aio) tracks only `.env.example` and `Makefile`. The wrapper names three untracked/absent-from-main files: `docker-compose.worker.yml`, `docker-compose.oracle-vps.yml`, `docker-compose.npu.yml`. Their existence in Ellis's checkout is unknown. The example defines only NPU settings, not an independently deployable Compose contract.
- Old `make up/down` delegates to sibling stacks. It does not launch the referenced AIO manifests. The sibling Oracle base declares 46 services, including PostgreSQL, Redis, LiteLLM, OmniRoute, OpenClaw, Nexus and business/automation workloads. The worker base declares nine, including vLLM, a second LiteLLM, Redis and Portainer. These are configured services, not a running inventory. The old shutdown guard cannot be relied on to inspect the exact intended project. Standalone Oracle LiteLLM also expects an external network name which does not match the default project-scoped name derived from the sibling Compose; verify actual project/network ownership before joining anything.
- The historical LiteLLM config’s [fallback graph](https://github.com/ellisapotheosis/Project-Nyra/blob/89636788b32e890205254fc83806d6cfdeb3dcf8/infra/configs/litellm/config.yaml#L205-L214) lets `nyra-memory` reach OmniRoute/OpenRouter via `nyra-general` or `omniroute-fast`. A local-sounding alias is not a data boundary. Do not use it for borrower or CRM data. The fast-start file is also not private and still references historical dependencies.
- Both workers and orchestration directories contain useful foundations: Compose ownership, Infisical paths, a LiteLLM migration, OpenHarness/ClawTeam files, and curated `.agent/` memory. None proves those services are deployed. Existing draft #941 addresses install/CI, not live AIO; #942 still has an OpenClaw memory-plugin trust/compatibility blocker. Do not force-install the plugin or turn off safety checks.
- This patch adds a nonmutating preflight, sanitized optional GPU query, synthetic direct-backend benchmark, private candidate config generator, scoped agent instructions, and tests. It intentionally does not create guessed Compose manifests, replace current keys, enable public/free routing, or mutate the historical host stacks.

## 2. Target placement and authority

```mermaid
flowchart LR
  U[Owner / optional Orca] --> C[Supervised Codex session]
  C --> W[Isolated development worktree]
  C --> Q[Single durable task ledger]
  Q --> J[Optional ClawTeam job family with OpenHarness worker]
  V[Oracle: OpenClaw operational intake] --> Q
  V --> P[Public/redacted LiteLLM lane]
  P --> L[Worker: one resident local model]
  P -. verified free only .-> F[One selected free provider adapter]
  B[Private caller] --> X[Separate private listener / egress denied]
  X --> L
  B --> R[Private CRM DB / roles]
  W --> G[Local code graph and curated agent notes]
```

- **Oracle control plane:** Keep always-on intake, state and lightweight health checks independent of the laptop. Start with only an authenticated LiteLLM/public lane where needed, an existing PostgreSQL instance with scoped task roles, and a verified OpenClaw gateway if retained. Add Redis only for a confirmed queue/cache consumer. On four OCPUs, do not start the entire 46-service stack or all management/memory UIs. Suggested initial budget, not measured: reserve at least one OCPU and 6–8 GiB RAM; separately bound every new service. Confirm `uname -m` and image architecture/digest before deployment.
- **Laptop:** one resident local model accessed by multiple authorized consumers, optional OpenClaw Node with only specifically approved capabilities, local agent worktrees, builds and benchmark data. Use existing fast storage after measuring free space and model/build cache ceilings; do not repartition or move user files. No LMCache, second runtime, or vision model by default.
- **Orchestration:** Codex is the principal engineer and final reviewer; the operator holds authority for production, sensitive actions and subscription sign-in. Codex-native bounded subagents are the default for independent engineering work. Keep ClawTeam only for a job family that needs cross-session coordination; OpenHarness may execute that family's bounded units, not become a competing scheduler. A task has one owner, lease/heartbeat, deadline, maximum attempts, cancellation and idempotency key. Lease renewal and checkpoints are design requirements, not implemented live. No agent receives raw Docker socket, unrestricted shell/SSH, cloud browsing sessions or broad MCP tools.
- **Orca:** experimental operator UI, not lifecycle owner. Compare an always-on private server vs SSH workspace on the actual ARM64/AMD64 host. Pilot one disposable dev worktree over Tailscale, with iPhone pairing/token revocation and human approval verification before general use.
- **Failover:** on worker loss, continue Oracle UI/intake and durable queue. Return an explicit unavailable state for private routes; never retry them toward external models. Keep queue payloads encrypted/minimal; no customer text in task metadata. Redacted public work may fall back only when verified free. Re-enroll workers using stable private DNS, auth and health checks, not public ports. When other workers return, add approved inference/worker registrations or explicit profiles, not a second control plane.

## 3. Upstream decision matrix

| Project | Decision and fit |
|---|---|
| [Codex CLI authentication](https://developers.openai.com/codex/auth), [multi-agent](https://developers.openai.com/codex/multi-agent) | **Adopt** for supervised engineering. Official subscription login, no extracted token, no router pretending subscription is general API capacity. API-key programmatic mode is not a zero-cost substitute. |
| [OpenHarness](https://github.com/HKUDS/OpenHarness), [ClawTeam](https://github.com/HKUDS/ClawTeam) | **Retain conditionally.** MIT projects; OpenHarness’s compatible endpoints suit bounded worker inference. Keep coordination for one distinct workflow only after demonstrating recovery/leases without duplicate supervision. |
| [OpenClaw Nodes](https://docs.openclaw.ai/nodes), [security](https://docs.openclaw.ai/gateway/security) | **Retain conditionally** for private operational intake, current verified release only. VPS gateway, optional laptop Node, scoped approval and minimal tooling. The [FalkorDB plugin 0.4.1 report](https://github.com/FalkorDB/openclaw-mem0-demo/issues/9) documents real compatibility gaps; do not bypass its trust prompt. |
| [Orca](https://github.com/stablyai/orca), [remote modes](https://orca.dev/docs/ways-to-run), [mobile](https://orca.dev/docs/mobile) | **Experimental.** MIT; useful remote sessions/worktrees/iPhone supervision. Verify server binary architecture and private pairing. Hosted VM/relay is not needed for a private pilot. |
| [Omnigent](https://github.com/omnigent-ai/omnigent), [Ruflo / Claude Flow](https://github.com/ruvnet/ruflo), [Nerve UI](https://docs.nerve.zone/guide/what-is-nerve) | **Defer.** Omnigent (Apache-2.0) and Ruflo (MIT) overlap harness orchestration; Nerve overlaps operational supervision. None established as required by known AIO. |
| [OpenMausBot](https://github.com/milind-soni/OpenMausBot) | **Defer.** A delegated GUI VM is a distinct capability but adds isolation, credentials and compute burdens. Upstream describes Unix 0600 plaintext key storage; use neither private workspace nor keys in a trial. |
| [LiteLLM](https://docs.litellm.ai/docs/proxy/reliability), [OmniRoute](https://github.com/cheaper-inference/OmniRoute), [OpenRouter](https://openrouter.ai/collections/free-models), [FreeLLMAPI](https://github.com/tashfeenahmed/freellmapi) | **Retain/consolidate** LiteLLM as authoritative. **Experimental** one explicit free-only adapter; do not daisy-chain retries. **Defer** FreeLLMAPI: MIT software is labeled personal experimentation; its capacity is not a guaranteed allowance and adds another credential/data hop. **Consolidate** Grafbase Nexus only after actual MCP consumers pass acceptance. |
| [Ollama](https://ollama.com/library/qwen3.8/tags), [llama.cpp](https://github.com/ggml-org/llama.cpp), [vLLM](https://docs.vllm.ai/), [SGLang](https://docs.sglang.ai/), [LMCache](https://docs.lmcache.ai/) | **Adopt** Ollama first as test baseline, not a permanent winner. **Experimental** llama.cpp for offloading and GGUF/KV control; vLLM/SGLang if verified kernel/quant/throughput wins. **Defer** LMCache pending a native cache benchmark. One model serving runtime by default. |
| [Graphify](https://github.com/Graphify-Labs/graphify), [security](https://github.com/Graphify-Labs/graphify/security), [Claude-Mem](https://github.com/thedotmack/claude-mem) | **Retain** curated `.agent/` ledger. **Experimental** local Graphify (`GRAPHIFY_BACKEND=none`, explicit code allowlist, no network/listener or hooks); compare against `rg` and cache by revision. **Experimental** Claude-Mem only in a synthetic dev sandbox; captures sessions; privacy tags are not isolation. Upstream Codex/OpenClaw documented, no verified OpenHarness adapter. |
| [Letta](https://docs.letta.com/self-hosting/app-server), [Mem0 OSS](https://github.com/mem0ai/mem0/blob/main/docs/open-source/configuration.mdx), [OpenMemory MCP / hosted distinction](https://github.com/mem0ai/mem0), [MemOS](https://github.com/MemTensor/MemOS) | **Defer** redundant memory platforms. Use curated operational notes first; Mem0 OSS is the one later retrieval pilot, with explicit local embeddings and extraction (defaults can call OpenAI). Hosted Mem0 MCP is not the old self-hosted OpenMemory service. |
| [Postgres](https://www.postgresql.org/docs/), [pgvector](https://github.com/pgvector/pgvector), [Redis](https://redis.io/docs/latest/operate/oss_and_stack/install/version-mgmt/) | **Retain** proven primary DB and role boundaries; add pgvector only after retrieval value, Redis only for confirmed transient cache/queue needs. Backup/restore task DB separately from CRM. |
| [Docker Compose](https://docs.docker.com/compose/), [Tailscale](https://tailscale.com/kb/), [Arcane](https://github.com/getarcaneapp/arcane), [Portainer](https://github.com/portainer/portainer) | **Retain** Compose and private tailnet. **Defer** new privileged UI; Arcane (BSD-3-Clause) is an optional Portainer replacement, not a second Docker socket consumer. Neither belongs in the baseline. |

## 4. Inference, data lanes and memory

**Baseline candidate:** Official [Qwen3.8-27B](https://huggingface.co/Qwen/Qwen3.8-27B) / [vendor Ollama tag](https://ollama.com/library/qwen3.8/tags) at roughly 18–19 GB on disk. That isn't measured VRAM. Start text-only, one request, 8K context and capped generation; test 16K then 32K, then separately concurrency two. Leave at least 2 GiB free under display and development load; watch max temperature, clock/thermal throttling, CPU RAM and actual GPU placement. Read license and exact artifact digest before use. [Qwen4-35B-A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B) is an offload experiment: [GGUF weights](https://huggingface.co/ggml-org/Qwen4-35B-A3B-GGUF/tree/main) are about 32.9 GB Q4_K_M and 27.9 GB Q2_K before runtime/vision overhead. Active parameters do not make those assets 24 GiB resident. [Official Qwen3.8 FP8](https://huggingface.co/Qwen/Qwen3.8-27B-FP8) exists; no verified NVIDIA 27B NVFP4 checkpoint was established for deployment. Prefer llama.cpp hybrid over speculative/FP8 assumptions; first benchmark without MTP/speculation. The model choice is conditional until measured on the actual laptop.

**Routing:** Candidate aliases are `nyra-private` (separate listener, local text only), `nyra-local` (approved local), and later `nyra-free` (public/redacted only). Introduce code/reason/fast aliases only when the measurements justify distinct behavior. Use a different trusted caller/key per lane. The private listener has no external backend, provider key, model wildcard, passthrough, external callbacks, MCP/search, message logging or internet egress; accept only the intended model alias and deny client routing overrides at the ingress. Separate local embedding route/index. The generator creates a candidate with a loopback-only upstream and no fallback; it does **not** implement firewall, listener binding, request allowlisting or authenticated namespace isolation. Test those before accepting private data. On the public lane: one retry owner, bounded timeouts, one approved same-capability free fallback at most. Use exact verified free IDs, provider prices capped at zero where supported, no auto-top-up/paid credentials, no silent paid or generic `auto` fallback. Verify actual upstream cost and account limits; neither documentation nor the label 'free' guarantees capacity. Keep public/free disabled on day one.

**Memory and state separation:** curated dev decisions and task notes in `.agent/`; graph output local/untracked and code-only; operational notes separate; CRM remains in a distinct private DB/role; semantic retrieval is deliberately optional; one durable task/checkpoint ledger; inference KV is temporary and worker-local. For embeddings start CPU and [Qwen3-Embedding-0.6B GGUF](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B-GGUF) as a candidate only, same digest/dimension/prefix for ingest and lookup. Validate the actual Intel NPU enumeration, driver, model export, compile and latency through [OpenVINO](https://docs.openvino.ai/2026/openvino-workflow/running-inference/inference-devices-and-modes/npu-device.html); it does not add CUDA VRAM. Separate indexes/backups and data boundaries before pilots. Test synthetic correction/deletion, provenance, principal A/B isolation and restore.

## 5. Security and version gates

| Surface | Verified source / decision; installed state unknown |
|---|---|
| LiteLLM routing & authorization | Historical main/standalone pins `v1.92.0`; worker and control-plane include floating `main` variants, while a config header claims another build. Do not infer image contents. [GHSA-mr5r-2ffj-28wp](https://github.com/BerriAI/litellm/security/advisories/GHSA-mr5r-2ffj-28wp) fixes affected release trains at 1.108.25/1.112.2/1.113.0rc2. Also check [administrative salt boundary](https://github.com/BerriAI/litellm/security/advisories/GHSA-7hp6-4w63-5g45) and [enterprise applicability](https://github.com/BerriAI/litellm/security/advisories/GHSA-w4c7-34wj-hqm8). Reject the [compromised PyPI versions 1.82.7/1.82.8](https://docs.litellm.ai/blog/security-update-march-2026); investigate only if confirmed present. Select maintained patched release plus verified digest; separate master and key material. |
| OpenClaw / MCP | Historical floating tag is not approved. [Prior OpenClaw advisory](https://github.com/openclaw/openclaw/security/advisories/GHSA-pw3x-g8v8-fvj2) fixed specific older trains; verify current security advisories and actual running digest. Review MCP executables and dependencies before installation, list allowed tools per job, do not give private lanes cloud searches or privilege. Hold unreviewed memory plugin. |
| vLLM / LMCache | Historical Compose includes floating vLLM/LMCache tags and a trust-remote-code setting. Use reviewed exact weights/code and pinned images. [vLLM Phi multimodal issue](https://github.com/vllm-project/vllm/security/advisories/GHSA-gv8j-phr2-6gr4) fixed in 0.35.0 for that advisory; not proof of exposure for Qwen. [LMCache disclosure issue](https://github.com/LMCache/LMCache/security/advisories/GHSA-8rv9-xhqq-8vqg) fixed in 0.5.8; keep off until justified; if used authenticate/version-match and keep worker-local. |
| Redis / network | Avoid floating `redis:7-alpine`; choose a supported patch and digest, e.g. supported 7.2 or 7.4 line after compatibility check. [Tailscale bulletins](https://tailscale.com/security-bulletins) list mode-specific Kubernetes proxy advisories; not assumed applicable to two ordinary clients. Verify exact site grants, identities, route advertising, no public inference/admin binds, and test controlled IPv4 and IPv6 egress independently. |
| Backups / rollout | Back up Postgres/task state, agent approved notes, and configuration versions separately. Verify a restore to an isolated instance without real data exposure. No resets, volume deletion, privileged ACL changes, restarts or secret rotation until approved; use supervised rollout and immutable previous image/config references. |

No active image digest list is fabricated. Record host architecture, image reference, manifest digest per arch, configuration SHA, control plane/worker endpoint class, ports, health and owner in the live deployment ledger. Do not copy generated Compose YAML, provider secrets or unredacted host details into deliverables.

## 6. Runbook: exact non-mutating steps and conditional canary

**First: restore the authoritative checkout.** Open the laptop's real repo without modifying it. Run:

```bash
git status --short --branch
git rev-parse HEAD
git ls-files infra/hosts/worker-rtx5090-aio
git apply --check /path/to/nyra-apotheosis-aio.patch
# Only after the check and review:
git apply /path/to/nyra-apotheosis-aio.patch
make -C infra/hosts/worker-rtx5090-aio audit
make -C infra/hosts/worker-rtx5090-aio host-snapshot
```

If any manifest is missing, recover **only** intended redacted Compose/overrides from the existing checkout or owner-provided files. Do not infer them from sibling stacks. For Oracle run `uname -sm`, `nproc`, `free -h`, `df -h /`, `docker version --format '{{.Server.Arch}} {{.Server.Version}}'`, and inspect Compose projects privately without exposing values. On Windows run `wsl --list --verbose`, `nvidia-smi --query-gpu=name,driver_version,memory.total,memory.free,temperature.gpu --format=csv`, and `Get-PhysicalDisk | Select-Object MediaType,Size,HealthStatus`. Read CPU, WSL NVIDIA support, NPU device/driver and thermal/power status locally; don't share serials, addresses or filesystem locations. Query live status and health only with the approved host connection. Validate the recovered config with `make config` from the AIO directory and use `make npu-config` only if an NPU manifest exists. Rendering is not a runtime test.

**Worker canary after host access and approved download:** on the laptop, with Ollama installed from the official release and a direct daemon listening on loopback only, do not run a second daemon if one is active.

```bash
# Only after checking SSD space, license, exact tag/digest, and existing daemon:
ollama pull qwen3.8:27b
ollama ps
PYTHONDONTWRITEBYTECODE=1 python3 infra/hosts/worker-rtx5090-aio/tools/benchmark_local.py --port 11434 --model qwen3.8:27b --trials 3
# Opt-in synthetic calls to the inventoried, direct loopback backend only:
PYTHONDONTWRITEBYTECODE=1 python3 infra/hosts/worker-rtx5090-aio/tools/benchmark_local.py --port 11434 --model qwen3.8:27b --trials 3 --execute
```

Set context/concurrency explicitly using the chosen backend's pinned version. Do not treat prompt repetitions as exact tokenizer lengths. Separately examine cold vs warm TTFT, prefill (e.g. [llama-bench](https://github.com/ggml-org/llama.cpp/blob/master/tools/llama-bench/README.md)), output tok/s, p50/p95 with enough samples, peak VRAM and RSS, GPU layers/residency, load time, thermal behavior, structured output/tool-call validity, fixed coding tasks with passing tests, and recovery during concurrent builds. Start with two warmups and at least three trials per initial configuration; use more samples before comparing p95. Tool reports timings and one function-call check, not actual context/resource telemetry. No physical benchmark has been run.

**Private candidate:** `python3 infra/hosts/worker-rtx5090-aio/tools/aio_preflight.py private-config --port 11434 --model qwen3.8:27b` emits JSON (valid YAML syntax) without values. Save only into an operator-reviewed scratch config. It assumes the gateway can reach the inference daemon on loopback in the **same namespace**, not a normal cross-container loopback. Review the patched LiteLLM image, separate bind/address and namespace egress before running a LiteLLM process. Set only the named keys via the approved secret manager; never put them in a command or git. Use synthetic markers and controlled counters for local success and worker offline/timeout/429/5xx, stream interruption, provider/model/header override, and read/write of the backup. Require **zero upstream cloud attempts and zero paid usage**, including embeddings, logs and callbacks, before real data.

**Oracle and supervision staging:** use official `codex login` in the intended supervised session, then work on an assigned Git worktree; no shared token or API facade. Use existing verified host Compose ownership. Exact approved live `up` commands depend on recovered file paths, project names, existing networks/volumes and host/driver versions. Do not run `make up/down` as a way to bring up AIO. When the contracts and ownership are confirmed, render already-reviewed files with an approved secret provider and use `docker --context <verified-context> compose -p <candidate-project> -f <recovered-file> config --quiet`. Only after approval, start selected services with the same context/project/file and `up -d <approved-service...>`; capture only safe readiness summaries. Test one iPhone/Orca session and a bounded Codex subagent in a disposable workspace; configure OpenClaw device approval only after patch/ACL validation. Do not attach the laptop Node to an unverified gateway.

**Rollback:** For the source patch, dry-run `git apply -R --check /path/to/nyra-apotheosis-aio.patch` and reverse only if it leaves independent edits intact; otherwise restore only these reviewed files from isolated branch. The cloud worktree is not the laptop. For a future runtime rollout, pause intake, drain or checkpoint the candidate queue, stop only the exact approved candidate service with verified project/context, restore prior image/config references, and verify previous readiness and sample restore. Do not use broad `down`, `-v`, firewall flushing, network recreation or restarting an active service under this phase.

## 7. Acceptance state and handoff

| Gate | Status |
|---|---|
| Repository isolation and AIO discovery | Verified; no laptop checkout shared, remote AIO manifests absent |
| Offline Python/unit and benchmark protocol fixture | Passed in cloud; fake loopback server, no model |
| Compose rendering, image provenance, actual daemon owners | Blocked: missing contracts, no Docker on test executor |
| VRAM/GPU/CPU/SSD/thermals/NPU and model fit | Not measured; canary requires laptop |
| Private namespace outage/zero cloud counters | Not implemented or verified live; candidate route only |
| Strict public zero-cost, provider caps and budget | Not enabled or verified |
| Tailnet connectivity/grants, Orca/OpenClaw integrations | Not verified; no live actions |
| Queue leases, backups, restore, expansion | Design only; validate incrementally against existing consumers |

**Next dependency:** attach the actual laptop checkout or supply the three intended Compose files, overrides and their environment **key names only**. If the laptop is currently authoritative, use its exact Git status before applying this patch. Phase 2 is to reconcile recovered two-host profiles, validate tested pins and scoped secrets, stand up one synthetic private worker canary, record measurements, then request the smallest necessary live approval. Keep cloud/free, CRM routing, additional memory, privileged management and orchestration integrations off until their gates pass.

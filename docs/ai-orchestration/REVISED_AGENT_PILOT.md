# Operation Nyra: revised development pilot

Owner revision received December 28, 2026 UTC. Base: `d42c7b02b7b0f8c1d82012c7833cd2dc4d23f671` (main; PR #1004). This replaces the old default multi-orchestrator diagrams. It is a reversible **development-only patch**, not a live deployment. No merge, public Pages release, service restart, data change, provider call, model download, credential copy or spend occurred on either owner host. The cloud checkout was clean and isolated; the older scratch checkout had unrelated changes and was not reset. Main and PR #1003 source integration are not evidence of runtime. The current tree
contains the #1003 auth route and plugin contract; both were tested. Twelve open
PRs were listed: #937 Skills Hub and #839 composite routing/Agent Vault overlap
this pilot, #936 is separate 3D work, #942 is separate historical repair; #938 is
CI and #999, #994, #992, #991, #990, #989, #954 are dependency/snapshot work.
No unreviewed PR was merged or cherry-picked.

## Authoritative ownership and activation order

| Responsibility | Pilot owner / decision |
|---|---|
| Development ownership | **Codex native ChatGPT sign-in** in a fresh owner-only home; one principal; independently reruns tests. |
| Session supervision | **Orca** desktop on laptop; phone pairing pending private-listener enforcement. Not a scheduler. |
| Local worker | Isolated **OpenCode V2** process; exactly one task envelope, one bounded turn, separate identity and zero nested agents. |
| Model + MCP | **LiteLLM** DEV on independent Oracle loopback 14001; preserves baseline 14000. Exact `nyra-local`; no fallback. |
| GPU | Existing authenticated worker 21435 / local Ollama 21434; one resident model/job; Basalt is only a challenger. |
| User-facing console | Existing native Nexus plugin, LiteLLM Chat, separate text-only OpenClaw Control UI; private only, synthetic content. |
| Durable records | Supabase app/auth; Twenty business records on separate database. Existing verified policy authority plus compatible Mem0/private Qdrant only for low-risk approved preferences. Document corpus separate. No automatic writer added. |
| Alternative schedulers | ClawTeam and OpenHarness historical; AutoSwarm, AgentSwarm, Verft and additional dashboards deferred until a measured workflow gap. |

```mermaid
flowchart LR
  Owner --> Orca[Orca supervisor]
  Orca --> Codex[Native Codex owner]
  Codex -->|Sanitized fixed task| Worker[One isolated OpenCode turn]
  Worker -->|Scoped nyra-local key / private tunnel| DEV[Oracle DEV LiteLLM]
  DEV -->|Verified private HTTPS edge| Edge[Worker authenticated edge]
  Edge --> Ollama[One resident local model]
  Worker -->|Structured synthetic findings| Codex
  Codex --> Tests[Independent deterministic tests]
  Owner -->|Separate private session| Nexus[Native Nexus plugin]
  Owner -->|Separate non-admin role| Chat[LiteLLM Chat]
  Chat --> DEV
  Owner --> Claw[Private OpenClaw UI - gated]
  Claw -->|Dedicated local-only key| DEV
```

No real private data in cloud-parent sessions. Separate inactive laptop-only
`docker-compose.private-pilot.yml` and `private-pilot/README.md` describe a
credential-free external-provider candidate, with independent egress and lifecycle
qualification required. It is not yet eligible for real borrower records.

## Findings that change the rollout

1. **Native mixed route is not a privacy guarantee.** Pinned LiteLLM 1.115.1
   [source](https://github.com/BerriAI/litellm/blob/e52bd401869cea105660e70d5232ea2a9219e33a/litellm/proxy/pass_through_endpoints/codex_passthrough_endpoints.py#L314-L328)
   requires positive account-catalog classification before local diversion.
   [Official tutorial](https://docs.litellm.ai/docs/tutorials/openai_codex_byok)
   documents retention of the subscription path when the catalog is unavailable,
   including rate-limit failures. It can send a selected local alias to OpenAI.
   Separate OpenCode is the default; native mixed child is deferred for local-only
   tasks. Never configure the documented optional paid fallback.
2. **Free route is hard-disabled.** Even an attestation no longer activates it;
   Compose has no OpenRouter key. `z-ai/glm-5.3:free` was present with published
   zero inference prices in the [current catalog](https://openrouter.ai/z-ai/glm-5.3:free)
   on December 28. Frozen as a research candidate, not a route or entitlement.
   [OpenRouter documentation](https://openrouter.ai/docs/guides/routing/model-variants/free)
   distinguishes model pricing from tool/service costs. Account capability,
   provider overrides, surcharges, exhaustion, actual usage and egress still
   require qualification. [OmniRoute v3.8.56](https://github.com/cheaper-inference/OmniRoute/releases/tag/v3.8.56)
   documents an auto-routing paid-selection limitation; no newer stable release
   was confirmed. No OmniRoute connection or other billable provider configured.
3. **Memory scope/lineage conflict.** Old Nomic and BGE 768-dimensional embeddings
   are not interchangeable; documented `memory.add_candidate` interface was not
   found as a verified implementation. Existing Mem0 endpoints have unscoped
   operations and cloud defaults; old graph adapter has deletion-consistency gaps.
   Reuse only after policy authentication, embedding identity, durable correction/
   tombstone history, backup/restore and egress are proved. [Mem0 v3 migration](https://github.com/mem0ai/mem0/blob/main/docs/migration/oss-v2-to-v3.mdx)
   removes OSS graph-store integration; no blind upgrade or write migration.
4. **Legacy ClawTeam safeguards.** Prevent accidental startup of the two former
   overlays; preserve original source copies and old volumes/daemons. Old image
   used editable install then removed source, retired GPU and legacy Nexus routes,
   broad binds, unverified health and permission bypass defaults. See
   [migration guide](../../infra/hosts/CLAWTEAM-MIGRATION.md).
5. **Security pins versus actual images.** LiteLLM 1.115.1 was the current stable
   upstream release at review; December advisory affected ranges ended below this
   pin. [GHSA-mpqq-3cc5-fgh2](https://github.com/BerriAI/litellm/security/advisories/GHSA-mpqq-3cc5-fgh2)
   has inconsistent range/patch metadata: explicitly check denied-key logs for raw
   bearer values on the isolated DB; never reveal them. [Release signing](https://github.com/BerriAI/litellm/security/policy)
   supports keyless cosign. OCI digests are already pinned; actual platform signature,
   daemon version, effective policy and whole-image scan remain pending.

## Start here when machines are reachable (read-only first)

- Verify the actual laptop connection and separately identify Oracle via the
  owner's trusted Tailscale/SSH host key. No credential paste, no guessed
  address, no access to sensitive host files. Read Git status, branch, applicable
  AGENTS, effective project/container identities and port occupancy. Do not
  expose resolved Compose/env or real prompts/host identifiers in evidence.
- Laptop native+WSL: use [hardware inventory and scorecard](../../infra/hosts/worker-rtx5090/creative-pipeline/INFERENCE-PILOT.md)
  for exact RAM/commit/DIMM, CPU, driver, power, storage and GPU. Preserve 40 GiB
  worker cap if actual. Oracle: `uname -m`, `free -h`, `df -h`, `nproc`, then
  `docker compose ls` / sanitized project-specific `ps`; confirm approved host
  identity, disk, memory and container image versions. The current environment
  had no laptop connection, no Oracle private transport; do not interpret user
  specifications as measured runtime.
- Only after read-only inventory, request the consolidated live approval below.
  Do not replace an occupied listener or change active service settings.
- Run [first handoff](../../infra/hosts/worker-rtx5090/agent-pilot/HANDOFF.md):
  local-only DEV gateway, official native Codex login in Orca terminal, separate
  reviewed worker identity, scoped virtual key, fixture, independent acceptance.
  The benchmark and private UI qualification are subsequent steps, not prerequisites
  for the first useful agent turn.
- Run [DEV-GATEWAY](../../infra/hosts/oracle-vps/DEV-GATEWAY.md),
  [synthetic MCP](../../infra/hosts/oracle-vps/MCP-PILOT.md),
  [Nexus](../../infra/hosts/oracle-vps/NEXUS-PLUGIN.md) and
  [private interfaces](../../infra/hosts/oracle-vps/PRIVATE-INTERFACES-PILOT.md)
  in order. Example owner-loopback entry points (not verified listeners): DEV
  `14001/ui`, member `14001/ui/conversations`, selected Nexus iframe `13016`,
  private OpenClaw `19189`. Orca's headless mobile pairing currently expects an
  all-interface bind; defer unless restricted private desktop listener/revocation
  test passes. Do not expose a public console or copy pairing codes.
- Run [memory pilot](MEMORY_PILOT.md) with only synthetic preferences and source
  pages. No new runtime writer, no live migration; never use adapter scope claims
  as authenticated identity. The local document fixture is not a Docling/vector
  benchmark; Docling artifacts and page extraction still need a reviewed trial.

## Consolidated approval gate (after access/inventory)

| Phase | Specific scope | Reversal |
|---|---|---|
| 1 | Fresh DEV Postgres and LiteLLM canary only (configured 5 GiB RAM/2 OCPU combined ceiling); independent named volumes, not Twenty/Supabase. Provision new dedicated DEV admin, salt, DB, scoped agent/chat/MCP keys, scoped Nexus key in ignored owner-only files. Verify exact image layer sizes/signatures if not cached. Approved loopback SSH forwards with verified host key; no public ingress/Access changes. | Revoke only pilot keys, remove only dev plugin/MCP grants, stop canary, retain volumes; baseline untouched. |
| 2 | Fresh owner-only Codex home (official login/device approval by owner); reviewed OpenCode v2.6.6 WSL/Linux x64 archive ~130.3 MB and dedicated low-privilege OS identity/private network sandbox; Orca desktop v1.4.324 Windows x64 setup ~276.1 MB if not already present, after architecture/signature check. Pair phone only after private listener proof. | Close only pilot session/tunnel, kill its process group and isolated cgroup, revoke keys; no auth copying or wipe. |
| 3 | Baseline installed model first, no new download. If measured headroom passes, sequential downloads only: Ollama Glimmer ~19 GB; Basalt 0.11.0 Windows archive ~102 MB (Linux ~106 MB); Glimmer NVFP4 pack 19.3 GB; Qwen4 NVFP4 pack 34.4 GB. Model packs total ~72.7 GB across three candidates; reserve additional temporary space. Mistral 59.2 GB and Strata deferred, no downloads requested. Separate approved GPU drain/restore window and manual backend swap only after qualification. | Stop/unload trial and confirm GPU recovery; restore baseline edge/service and original route, leave downloaded artifacts until review. |
| 4 | Optional isolated OpenClaw text-only canary (review current v2026.12.22 vs pinned v2026.12.20; image size/architecture/signature before install), dedicated local-only key, no node/personal channels/tools. Private MCP fixture and owner Nexus registration; verify issuer and browser/proxy paths separately. | Revoke canary keys, unregister only fixture/plugin, stop only trial process; no node paired by default. |
| 5 | Read-only memory provenance audit first; separate fresh policy/collection restore qualification only after exact installed versions, backup size, current consent ledger and legacy graph lineage verified. No v3 upgrade or live data mutation. | Stop isolated reader/disable grants, retain snapshot and authoritative deletion history, leave existing writer/data unchanged. |

Publisher-reported archive SHA-256s for the two candidates above are in the
machine-readable evidence; binaries were not downloaded or signature-verified.
Exact missing package sizes and capacity must be measured before presenting host
installation approval. The table is not approval to execute phases. No budget or
paid option is included; no API key purchase or credit auto-top-up.

## Offline tests and change evidence

See [machine-readable routing and benchmark status](revised-pilot-evidence.json)
and [model candidate manifest](../../infra/hosts/worker-rtx5090/creative-pipeline/model-candidates.json).
All values labeled measured reflect local synthetic software tests only. No real
GPU measurements, time-to-first-token, model throughput, real account cost or
actual worker receipt. The test runner/scorecard will emit these values after
host qualification. All failures and limitations remain visible.

Rollback source by applying the reverse of this exact patch from a checked base,
not `reset --hard`, and preserve local edits. Never `down -v`, remove storage,
rotate existing keys or restart production for this pilot.

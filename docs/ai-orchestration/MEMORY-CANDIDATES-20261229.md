# Memory candidate decision — 2026-12-29

This note supplements the existing `MEMORY_PILOT.md` and policy tests; it
does not enable a writer or migrate a production collection.

| Candidate | Decision | Reason |
| --- | --- | --- |
| Existing scoped Mem0 OSS + private Qdrant | Retain as primary candidate, keep writer disabled pending qualification | Already integrated in Nyra and avoids a second always-on agent runtime. Existing collection embedding identity, consent, server-side scope and authoritative deletion ledger must be established first. |
| OpenClaw native memory-core | Only a separate synthetic personal-assistant option | OpenClaw has one memory plugin slot; Nerve is the cockpit, not an independent memory database. Do not cross-write or enable remote embeddings. Current guarded pilot uses no memory writer. |
| Letta | Defer | Persistent agent state, editable/read-only blocks and agent management are useful when that runtime is the owner, but adding it beside OpenClaw/Codex would duplicate state and increase VPS load. |
| Archived OpenMemory MCP | Reject activation | Unmaintained archived implementation and reported arbitrary unauthenticated memory access. Don't expose or rebuild it as a second writer. |
| FalkorDB OpenClaw Mem0 demo/plugin | Reject current activation | Exact npm plugin source `@falkordb/openclaw-mem0` has an unresolved compatibility report affecting OpenClaw >=2026.5. Defaults in documented examples can use external OpenAI services and a shared user ID. No verified fixed compatible artifact. |
| FalkorDB Python integration/graph | Defer | Different package from the OpenClaw plugin. Mem0's OSS algorithm v3 removes the previous graph-store integration. An existing custom adapter and collection are not automatically migration-compatible. |

## Identity and versions

Last verified compatible pilot pair was Mem0 2.0.19 and Qdrant 1.21.0;
the current running versions and actual writer require a fresh host audit.
Upstream candidate versions verified during review were Mem0 SDK 2.2.1,
Qdrant 1.21.0 and Letta server 0.16.8. These are not unconditional upgrade
recommendations. In particular, SDK version numbers and algorithm migration
versions are different. Preserve the original vectors and preprocessing
identity; nominal embedding-dimension equality does not establish
compatibility.

Sources: [Mem0](https://github.com/mem0ai/mem0/releases),
[OSS v2-to-v3 migration](https://github.com/mem0ai/mem0/blob/main/docs/migration/oss-v2-to-v3.mdx),
[Qdrant releases](https://github.com/qdrant/qdrant/releases),
[Letta releases](https://github.com/letta-ai/letta/releases),
[FalkorDB OpenClaw Mem0 demo](https://github.com/FalkorDB/openclaw-mem0-demo),
[OpenClaw integration issue #9](https://github.com/FalkorDB/openclaw-mem0-demo/issues/9),
[FalkorDB Python plugin](https://github.com/FalkorDB/mem0-falkordb),
[OpenMemory advisory GHSA-xgj7-grxr-prrp](https://github.com/advisories/GHSA-xgj7-grxr-prrp).
No fixed npm source integrity or compatible release was established for the
OpenClaw demo; do not infer a fix from an unrelated package.

## Single-writer acceptance

Current main's `pilot_policy.py` and `document_pilot.py` and corresponding
tests were independently fetched at exact commit
`578896c0544220d583b2d0d012fcae845c9c8486` and all 32 synthetic tests passed
(26 policy/route and 6 document). They cover one-writer ownership,
tenant/user/purpose authority, correction/consent/expiry/tombstones,
embedding identity, and contradictory dated document provenance. This is
source-level evidence only, not deployed policy enforcement.

Retain separate business records (CRM/application store), engineering notes
(Git/test evidence), lender document search and low-risk operational
preferences. General agents may submit scoped candidates, never write raw
memory or override identity. Make memory retrieval fail closed while the
verified backend is unavailable.

Before enabling a writer, verify actual backend model, exact preprocessing
and vector collection lineage; private local embeddings; server-derived
identity; no external inference, telemetry or automatic cross-writing;
tenant-scoped retrieval/correction/deletion; restore with authoritative
tombstones; logged metadata only. Test a new synthetic collection; do not
repoint existing production collections or activate the native OpenClaw
memory slot and Mem0 simultaneously. A measured need for stateful Letta
behavior would justify a separate isolated replacement trial, not adding
another persistent memory writer.

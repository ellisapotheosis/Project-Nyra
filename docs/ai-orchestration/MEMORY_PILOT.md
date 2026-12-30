# Revised Nyra memory pilot — 2026-12-28

Status: **offline policy contracts only; memory integration is NOT qualified**.
Original review main d42c7b0 was source-only. The December 29 follow-up
read allowlisted live container metadata and targeted package versions only
(see reconciliation below); no environment values, customer/personal records,
collection payloads or credentials were read. No dependency install, model
call, listener change, memory write, collection cutover or storage change. Keep memory tools off in
the initial text-only OpenClaw and local review pilot.

## Reconciliation and blockers

| Source | Verified repository fact | Required disposition before activation |
|---|---|---|
| `docs/security/MEMORY_ACCESS_POLICY.md`, `MEMORY_ARCHITECTURE.md` | The advertised `memory.add_candidate` is a documented interface, not an implemented endpoint in checked source. | Identify the existing authoritative policy service on the actual host, including trusted identity binding. If absent, keep all memory writes off; do not deploy a competing writer. |
| `services/mem0/main.py` | Add accepts caller-supplied user, agent, run and metadata. Search/list can omit filters; get/delete are direct by ID, and delete-all can omit filters. No request authentication/authorization is implemented. Defaults can select OpenAI models when configuration is absent. | Keep out of agent grants; use policy-controlled access only. Never treat private network placement as tenant authorization. Explicit local model and embedding routes, scoped virtual keys and egress denial mandatory. |
| `infra/hosts/oracle-vps/docker-compose.memory.yml` | Mem0 gets a master-key environment variable, configured Qdrant collection is fixed to `mem0-nyra`; private data networks are also connected to broader service networks. Qdrant/FalkorDB image tags float. | Preserve current data; inventory actual images/versions and effective networks privately. No blind rebuild. Dedicated pilot backend credentials, no admin keys. |
| `infra/configs/litellm/config.yaml` | `nyra-embedding` comments describe Nomic v1.5 with 768 dimensions, but actual model routing identifies **Xenova/bge-base-en-v1.5**, also 768-dimensional. Older memory docs name the retired RTX3060 Ollama `nomic-embed-text` path. | **Embedding identity mismatch blocker.** A reported similarity measurement is not sufficient evidence of BGE/Nomic equivalence. Verify model artifact digest, tokenizer/preprocessing digest, pooling, normalization, dimension and collection lineage; compare known synthetic vectors. Do not redirect existing writes or queries. |
| `services/mem0/main.py` custom graph adapter | Graph adapter defaults enabled, writes a content-bearing graph node after Mem0 write, swallows graph errors; individual and bulk deletions do not establish consistency. | No graph writes in pilot; no direct graph tools. Verify historical graph edges without exposing contents when approved. Preserve existing graph; test isolated migration separately. |
| `services/mem0/requirements.txt` | Mem0 and dependencies are minimum ranges rather than immutable pins. Repository source does not establish the deployed Mem0 version. | Record installed compatible SDK/image digest before upgrades. No v3 migration until graph compatibility and restore/reconciliation pass. |
| `infra/docker/build/services/openmemory-mcp/Dockerfile` and Oracle main Compose | Dockerfile shallow-clones upstream default branch and installs unpinned requirements. OpenMemory config lists OpenAI models and key. | Do not rebuild/use as writer or replace with same-name CLI. Keep existing instance private and inspect only under approved access. |
| Oracle Caddyfile | Repository includes reverse-proxy rules for memory services; public/Tailscale/Access behavior not verified. | Do not reach these through public routes, do not change Caddy/Access. Verify actual private path and denial separately. |
| OpenClaw | Worker config selects openclaw-mem0 but marks entry disabled; an image template enables it; existing agent-pilot example uses memory slot none. | Preserve existing slot/config. Pilot stays none until a single policy-scoped local route passes. |
| `services/nyra-orchestrator/app/main.py` | Contains historical background Letta memory call with borrower-identifying lead context. | Do not run this workflow for the pilot. Business records stay in Twenty and app/auth records stay in Supabase; no automatic borrower memory. |

These are source findings, not runtime findings. The previous architecture's
claimed live roundtrip and former worker do not prove current availability.

## December 29 read-only reconciliation (redacted public source)

Main and the private cockpit candidate contain the same memory policy and
legacy Compose/routing source. A separate owner-authorized runtime audit read
allowlisted container metadata and package versions only. It confirmed that
multiple legacy memory components coexist and that the private assistant
pilot's memory slot remains disabled. The configured legacy extraction and embedding backends were not reachable in targeted read-only health/catalog checks; their runtime model identities remain unverified. The actual runtime inventory, package
versions, listener topology and operational findings are retained in the
owner-only evidence rather than published in this repository. No customer or
personal records, credentials, collection payloads, environment values, or
actual live private addresses were inspected or added to this source.

Source analysis identifies direct-write routes and caller-controlled scopes
in the legacy Mem0 service, historical borrower-to-Letta workflow, multiple
potential writers, and a retired model route. These are blockers to granting
new agent access, not proof of actual requests or instructions to disrupt
legacy apps. Keep the initial pilot slot `none`, leave existing state intact,
and prefer the existing compatible Mem0/Qdrant path only after the policy and
restore gates below. Verify actual embedding artifact/tokenizer/preprocessing
identity before reusing any vectors; Nomic and BGE are not interchangeable
merely because each has 768 dimensions. No automatic cloud fallback.

The official [Mem0 OSS v2-to-v3 migration](https://docs.mem0.ai/migration/oss-v2-to-v3)
removes external graph-store integrations. Evaluate the actual installed
compatible SDK privately and do not blindly migrate custom graph adapters.

### Specific acceptance gates for isolated tests and activation

1. Verify the existing policy service and authenticated server-side token
   binding: tenant/user from verified claims and current app membership,
   role and purpose from server allowlist, owner consent from authoritative
   records. Never derive scope from model prompt, vector payload or caller
   fields. Issue separate revocable scoped read/candidate credentials and
   one existing writer identity, never a gateway admin or raw Qdrant key.
   Verify cross-tenant ID read/search/write/delete denial. A verified
   identity/consent ledger must own atomic event IDs, compare-and-set
   revisions, per-key generations, correction history and tombstones independent
   of the vector store and its backup; a vector backup cannot restore consent.
2. Review actual collection schema/metadata only under scoped approval,
   verify installed embedding artifact digest, tokenizer/preprocessing
   digest, pooling/normalization and dimensions independently. Compare
   deterministic synthetic vectors. Keep original collection bytes and
   model lineage untouched. If incompatible or unknown, use one separately
   approved synthetic-only collection on compatible private Qdrant; no reuse
   of the old vectors. Snapshot/restore into isolated storage, reconcile
   the current authoritative tombstone ledger over old vectors, then test
   expiry, correction, opt-out, poisoning, duplicate events, stale restore,
   cross-tenant/user/role/purpose isolation and graph/cache consistency.
3. Role-limited local-only model and embedding endpoints must be explicitly
   pinned, with IPv4/IPv6 egress denial, no remote telemetry/processors,
   no alternate-provider overrides or automatic paid fallback. Verify bad
   key, route loss, timeout, no replay and zero external attempts. Do not
   enable an OpenClaw slot, change a production route or migrate live data
   until the applicable acceptance gates pass and that action is approved.
   After identity/consent and route/egress prerequisites are verified, separately
   approved disposable synthetic-only storage creation, fixture writes and
   isolated snapshot/restore testing may proceed to establish the restore gate;
   do not require that gate to pass before performing the very test that proves
   it. No production-memory writes, real-data import, activation or migration
   are authorized by a synthetic test approval. Model artifact downloads,
   software, network changes and keys still require their own approval.

## Ownership

- Twenty: lead/contact status, consent, customer records. Read current
  authoritative fields for a decision; never substitute a remembered fact.
- Supabase Local: app identity/auth and app records, separate DB ownership.
- Repository reviewed Git docs/tests: durable engineering decisions.
- Current policy authority plus Mem0/Qdrant: only approved low-risk assistant
  preferences in an independent namespace. Owner approval and current consent
  required, no transcripts. One existing writer only, no direct agent writes.
- Lender documents: separately permissioned document corpus with explicit
  lender/product/jurisdiction, version, effective dates, page/table citation,
  and provenance. No customer records or personal preferences in this corpus.
- Cache, graph, Letta, MemOS, Hindsight, LongMemory, OpenMemory, etc. are not
  authoritative writers for this pilot. Any existing instance remains untouched.

## Executable offline contracts

Run from root:

```sh
(cd services/mem0 && PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p test_pilot_policy.py -v)
(cd services/mem0 && PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p test_document_pilot.py -v)
```

`pilot_policy.py` is a pure guard, not a deployed service and not an auth or
persistence mechanism. It admits two fabricated structured preference fields
only, binds candidate scope to a trusted synthetic server context, requires a
trusted owner approval and affirmative consent, uses UTC timestamp provenance,
post-filters returned records against latest authoritative revisions and
tombstones, and rejects missing/wrong authority. It checks a sanitized model
route declaration and independently established embedding identity, not actual
network reachability. It performs no I/O. The follow-up pure transitions model one authenticated
existing writer plus matching trusted owner, compare-and-set correction and
deletion, duplicate no-write, opt-out and retained tombstones. The owner
decision binds the expected revision (including absent) and monotonic per-key
generation. Every effective write, explicit deletion (even if already absent)
and opt-out advances the affected generation(s); a duplicate committed event
returns without a write or generation change. An old pending approval cannot
revive after a create/delete cycle or a later consent event. Never refresh
the decision generation from current state on replay. Repeating the
same synthetic event timestamp produces the same revision; real idempotency
still needs a durable server-issued event ID, atomic state change, owner
decision journal and runtime authentication/authorization. The synthetic
writer context must not be accepted from any request body. It does not
activate a service, datastore or model call.

`pilot_ledger.py` is an optional **synthetic, stdlib SQLite adapter test**
for that contract, not a new authority service or default writer. It creates
a single explicitly named fixture database only in a disposable owner-only
directory; reopen requires the fixture format marker. The existing trusted
boundary must supply the independently resolved writer and owner, initial
consent, event ID, and original decision revision/generation. It records
only synthetic scope, consent, active revisions, generations, tombstones and
a journal of unique event IDs, operation, revision/generation decision
metadata, fingerprint and UTC commit time; never candidate contents or vector
records. It has no mechanism to re-consent, provision tokens or read real data.

`BEGIN IMMEDIATE` serializes compare-and-set transitions and journal inserts
in the same transaction. An exact committed-event replay is a no-op;
different decision or scope with an already-used event ID is denied. Failure
during journal insert rolls back the state update as well. Restart opens the
same authority file, and recall post-filters external synthetic stale vector
snapshots with the current authority (never restores authority from vectors).
The unit tests use temporary synthetic files only:

```sh
(cd services/mem0 && PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p 'test_pilot_*.py' -v)
```

Production integration remains blocked: the adapter is not wired to legacy
REST, and fixture context types are not authentication. Require actual trusted
server identity/consent binding, server-issued decision IDs, a durable owner
decision audit, approved real storage and backup lineage, coordinated external
vector writes/reconciliation, graph/cache deletion and scoped provider routes
before any real record access. A vector write following an authority commit
may fail or remain missing; it must not reactivate an older revision. Never
roll back the authoritative ledger to a vector backup or treat synthetic
restart tests as proof of real backend restore or production readiness.

`document_pilot.py` tests a separate synthetic evidence selection boundary:
two contradictory guide versions, a dated jurisdiction-scoped exception,
source digest manifest, original page/table citation, missing newer version,
conflicting certified sources, unapproved injection, and scope denial.
This is deterministic metadata selection, not actual PDF parsing, vector
retrieval or financial advice. All fixture values are meaningless A/B/C labels.

## Live resume and approval gate

1. From the Oracle working copy, read the actual Compose project and inspect
   allowlisted metadata only (no full inspect/env dump). Example if the current
   Compose project matches the checked file:
   ```sh
   docker compose -f infra/hosts/oracle-vps/docker-compose.memory.yml ps
   docker compose -f infra/hosts/oracle-vps/docker-compose.memory.yml exec -T mem0 \
     python -c 'import importlib.metadata as m; print(m.version("mem0ai"))'
   ```
   Record image digests and existing collection schema/embedding provenance,
   installed OpenClaw slot and policy service capabilities without printing
   personal records, raw host identities or secrets. Equivalent allowlisted
   metadata/version and targeted pilot slot checks were performed December 29;
   the collection/embedding identity and policy authority remain unverified. Do not call destructive or unscoped memory endpoints.
2. Require owner approval for any isolated DB/collection creation, software
   installation, key provisioning and network changes. Snapshot the existing
   corpus, history, consent ledger, correction/deletion journal and graph
   separately using compatible installed tools only with explicit authorization
   for those data and backups. Once the identity/consent and route/egress
   prerequisites are verified, separately approved disposable synthetic
   collection creation and fixture writes may precede the restore test.
   Verify a restore into fresh isolated storage without changing current data;
   never let vector snapshots replace newer authoritative consent/deletion state.
3. Inventory/lock compatible Mem0 version and Qdrant digest. Compare existing
   embedding inputs/normalization/output and actual artifacts; if identity
   cannot be established, do not reuse old vectors. Create new isolated
   collection only upon approval. No default fallback to provider cloud.
   Test IPv4 and IPv6 egress, denied provider overrides, missing credentials,
   no remote embedding/inference/telemetry, timeout, and worker offline. Use
   local loopback/tunnel exclusively with dedicated role-scoped virtual key.
4. Bind the pure guard contract to the **existing** verified policy
   authority only. Implement trusted server-side identity and scope from
   actual authenticated request, current owner consent, durable atomic event
   dedupe, revision/correction history, per-key generation and tombstone journal
   outside the vector index. Capture the generation in the owner decision and
   compare it atomically with the expected revision; never restore it from vector
   backups. Require write/read/delete checks and retrieval-side positive verified
   scope. The prototype does not provide this trusted ledger.
   Run synthetic approval, correction, expiry, opt-out, restart, cross-tenant
   read/search/delete, graph/cache consistency and stale backup restore tests.
   Any unauthorized retrieval fails qualification; no automatic replay.
5. Test Docling only after independently reviewing/pinning package and local
   model artifacts. Offline mode needs prefetched `artifacts_path` and no
   egress; prevent remote document/image loading. Preserve source page/table
   provenance and separate access manifest. Compare parsed metadata to the
   fabricated guide fixture before adding filtered keyword and vector
   retrieval. LightRAG requires a measured improvement with identical access
   checks and faithful citations. No document downloads were performed.
6. Keep OpenClaw slot none and memory routes disabled until these gates pass.
   Optional isolated built-in local index may be evaluated for synthetic
   personal testing only if supported, with no remote embeddings and no
   cross-writing. If incompatible or any check fails, keep no memory writer
   enabled in the pilot.

Rollback: disable pilot grants and entry points, revoke pilot-only virtual
keys, stop only newly approved isolated services, retain pilot snapshots for
review, and leave all preexisting routes/collections/volumes/daemons unchanged.
Restoring the old vector snapshot is not permission to resurrect deleted or
revoked facts; reconcile against the current consent/revision/tombstone
authority before any read. Do not delete any volume or data.

Upstream references:
- [Mem0 OSS overview](https://docs.mem0.ai/open-source/overview) documents
  self-hosting modes and remote default components; current default server stack
  is not a transparent replacement for Nyra's existing Qdrant integration.
- [Mem0 retrieval and graph behavior](https://docs.mem0.ai/core-concepts/how-it-works)
  distinguishes OSS vector-based retrieval from hosted Graph Memory.
- [Docling offline operation](https://docling-project.github.io/docling/usage/advanced_options/)
  and [structured document format](https://docling-project.github.io/docling/concepts/docling_document/)
  describe local artifact provisioning and structured extraction.

### Disposable real-server fixture

An isolated, cached ARM64 Qdrant 1.21.0 trial (network-none, no published ports, fresh owner-only storage) actually created and restored a snapshot into a separate synthetic collection. The raw restored index contained the deleted point; the independent current SQLite authority suppressed it before retrieval, including after trial Qdrant restart and ledger reopen. Tenant isolation and replay denial passed. Trial storage and containers were removed by exact ownership checks. See `services/mem0/PILOT-QDRANT-FIXTURE.md` for the optional reproducible test; never run against production. Existing collections and all real records remain untouched.

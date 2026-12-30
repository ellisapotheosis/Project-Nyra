# Legacy gateway migration (source-only candidate)

Status: **not deployed**. The isolated DEV gateway is the qualified pilot;
the older live gateway is a distinct compatibility surface. No production route,
firewall, credential, collection, service, database or account change is made by
this document or the dry-run code.

## Observed risks and compatibility mapping

The legacy source permits generic router selection, subscription wildcard
declarations, retries, and external-provider fallback patterns. A separately
authorized, owner-private runtime review confirmed that historical zero-spend
logs are not a future billing guarantee. The precise live listener, firewall,
key and consumer inventory is kept in owner-only evidence. Privileged
private-bind/firewall cutover requires separately verified exact scope and
consumer compatibility; public reachability is not established. An old free label,
gateway budget, or provider subscription is not a hard zero-cost boundary.

| Existing alias | Candidate purpose | Intended destination / conditions |
|---|---|---|
| nyra-general | private general | shared authenticated local-only singleton |
| nyra-reasoning | private reasoning | same local endpoint, bounded task |
| nyra-coding | private coding | same local endpoint, bounded task |
| nyra-fast | private short extraction | same verified local endpoint, no extra resident GPU model |
| nyra-memory | consent-bound private extraction | local only after authority and tenant/consent verification |
| nyra-embedding | existing collection lineage | **hold** until exact historical artifact, tokenizer, preprocessing, pooling, normalization and dimension verified |
| omniroute-free, omniroute-fast, omniroute-coding | generic router | disabled in candidate; never auto-select or retry a provider |
| openrouter-nemotron, openrouter-minimax | direct external | disabled in candidate |
| GPT wildcards | subscription | no legacy public proxy delegation; owner-authenticated official Codex runtime separately |

The synthetic target names in `tools/legacy_route_policy.py` are a proposed
policy mapping, not a runnable legacy Compose or provider configuration.
The existing isolated DEV public-free lane has separate explicitly approved
one-shot leases and hard denial controls; never reuse those for private traffic,
never grant a standing free alias to a memory service, and do not mirror paid
or unqualified providers in legacy. Keep MCP aggregation behind scoped LiteLLM
roles; no direct bypass. Initially deny model/tool/provider overrides and
cross-provider fallbacks, bound requests to one attempt, and scope each key to
its verified service's exact catalog and inference path. Keys must be separate,
revocable, expiring and not admin keys.

The existing Mem0 and OpenMemory MCP integrations are migration candidates;
verify their exact deployed endpoint declarations and active consumers privately
before cutover. Their effective production operations, policy ownership,
historical embeddings and customer-record permissions remain unverified.
No new key/grant to those services until identity/consent and restore checks
pass. Other legacy consumer configuration sources must be reconciled before
cutover. The existing legacy collection must retain its exact embedding
lineage. The new private BGE trial alias is only for independently approved
new synthetic collections, not a replacement for the historical 768d space.

## Non-mutating review and dry run

From root:

```sh
(cd infra/hosts/oracle-vps/tools && PYTHONDONTWRITEBYTECODE=1 python3 -m unittest -v test_legacy_route_policy)
```

This pure fixture does not call HTTP, model APIs, Docker, a database or provider.
It tests expected alias/purpose allowlists, local loss, memory authority,
scope and exact embedding gates, no cross-provider fallback/retries, unknown
alias/array/wildcard/paid/provider overrides, loopback and restricted grants.
Actual gateway authorization, app behavior, logs, request-body translation and
network enforcement need separate negative tests on a disposable candidate.

Read-only operator review first: inspect only allowlisted container image,
port binding, mount destination and relevant rules; do not dump
`docker inspect` environment, unredacted YAML, logs, customer data or token
metadata. Check specific INPUT/FORWARD/DOCKER-USER and Docker-published port
scope privately for IPv4 and IPv6, OCI NSG/security lists, and Tailscale grants.
Rule names or a wildcard bind alone do not establish public reachability.
Use only an independently verified public address for a narrowly authorized
unauthenticated health probe, never broad scanning. Keep existing access until
full positive/negative private routing is tested.

## Reversible cutover sequence (each live action needs approval)

1. Preserve exact current Compose and effective configuration with owner-only
   backups; identify actual consumers, versions, keys and intended routes
   without dumping credentials. Confirm independent access/recovery and a
   rollback operator. Inventory old model and embedding identities; identify the
   one trusted memory authority before moving either memory service.
2. Stage a disposable local-only candidate on a distinct private listener,
   dedicated test keys and synthetic data. Validate exact immutable versions,
   sole local model route, no ambient external provider key, no cloud fallback,
   no dynamic/wildcard routes, and no privileged/public port or direct MCP
   bypass. Preserve independent databases/volumes and legacy collections.
3. Exercise authenticated positive known-answer and negative tests: wrong
   identity/model/path, provider/auth/metadata overrides, timeout, local loss,
   no automatic replay, zero external attempts, restricted role catalog,
   IPv4/IPv6 egress/bind, and current consent/isolation. For embeddings, require
   exact lineage and known vectors; otherwise keep historical memory disabled
   for new tasks, and test only a separately approved empty synthetic collection.
4. In an owner-approved idle window migrate one consumer and scoped key at a
   time, verify its exact operations and failures, then restrict the legacy
   exposed bind/firewall/ACL as a separate reviewed change. Preserve known
   consumer routes or rollback immediately. Do not stop or replace an
   operational dependency just because its configuration is obsolete.
5. Remove generic auto and wildcard/unguarded external grants only after
   the validated replacements and owner approval. Public research uses a
   separately authorized exact zero-cost lease, not legacy automatic fallback.
   Subscription coding uses official native authentication, no API key or
   paid credits. Never auto-select a new model or enable paid routing.

Rollback only the cutover-owned changes: restore saved listener/Compose and
consumer-specific configuration, verify old private reachability, revoke only
new pilot keys, stop only disposable candidate services. Do not restore stale
privacy consent, delete collections, run database migrations, remove persistent
volumes, or touch unrelated services.

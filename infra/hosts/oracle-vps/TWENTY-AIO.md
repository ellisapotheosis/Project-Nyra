# Twenty CRM: staged independent Oracle VPS service
This optional Compose project is independent of the existing Oracle host
stack and is not included in any default startup. It does not require the laptop, LiteLLM,
Supabase or any previous CRM container. Dedicated Postgres 16 and Redis 8,
a server and one worker use new project-scoped volumes and an internal
network. Only loopback TCP 13000 is published. Do not enable Funnel or expose
the CRM/DB/Redis publicly. No provider, email, workflow, MCP or lead-ingress
credentials are supplied. Internal networking is a conservative canary
measure, not verified host egress enforcement.

## Version evidence, December 24 2026
Official [v2.75.0 Compose](https://raw.githubusercontent.com/twentyhq/twenty/twenty/v2.75.0/packages/twenty-docker/docker-compose.yml)
uses Postgres 16, Redis 8, a shared server/worker local-storage volume, the
worker's yarn command, and /healthz. Registry content SHA-256 indexes checked:
`twentycrm/twenty:v2.75.0`, `postgres:16`, `redis:8`, each offers Linux amd64
and arm64 children. Digests are pinned in Compose; signatures, exact host
architecture and runtime performance have not been verified. Before adopting,
check upstream security advisories and the running host resources. Upstream
[issue #33590](https://github.com/twentyhq/twenty/issues/33590) reports partial
first-boot DB initialization on interruption; do not automatically retry a
failed initialization without inspecting the DB and getting approval.

## Before any deployment
1. Establish actual VPS identity/architecture, current services, port 13000
   availability, CPU/RAM/disk headroom, and current Twenty version and volumes.
   Existing legacy Compose uses Postgres 15; never mount its PG15 directory
   into this PG16 container. No reuse or destructive migration here.
2. Obtain the host startup/bootstrap approval and protect a locally generated
   env file using mode 0600. Check git-ignore; no values in command logs.
   If the existing CRM has any records, first back up DB, attachments and
   encryption keys, then plan a supported version-by-version migration.
3. On the confirmed VPS, use the canonical files from this directory:
   ```sh
   umask 077
   cp -n .env.twenty-aio.example .env.twenty-aio.local
   chmod 600 .env.twenty-aio.local
   # Populate protected values on that host; never print rendered secrets.
   docker compose --env-file .env.twenty-aio.local -f docker-compose.twenty-aio.yml config --quiet
   ```
   Fresh bootstrap needs an explicit decision to enable server DB migrations
   and cron registration (set both DISABLE flags false only for an authorized
   clean canary startup). Default flags are true, not a promise of readiness.
4. Only after the separate live approval, use the same explicit Compose file
   and env file with `up -d`, then `ps` and `curl -fsS http://127.0.0.1:13000/healthz`.
   Verify local/private access by SSH tunnel or separately approved Tailnet TLS
   proxy; adjust SERVER_URL to the approved origin before production.
   Confirm admin authentication, worker job handling and persistence using
   synthetic records only. Inspect resource use and revise limits based on
   measurements; current ceilings total 9.75 GiB RAM and 3.5 CPU.
5. Roll back by using the same explicit command with `stop`. Never use
   `down -v`, prune, or mount legacy data. A real migration rollback needs
   tested database and attachment restoration. Do not automatically restart
   the canary on host reboot; convert to managed service only after acceptance.

## Preserve-or-start-fresh checkpoint (read-only)
Before even an approved canary startup, explicitly verify the Docker engine
name against the known Oracle VPS and run the read-only metadata inventory:
```sh
bash tools/twenty-preflight.sh EXPECTED_DOCKER_ENGINE_NAME
```
It checks stopped containers as well as running ones, selected mount metadata
and named volumes, and relevant host listeners. It never reads container
environments, command lines, private data, logs, or secret values. No match
does **not** establish that previous state is absent. Review any anonymous
or differently named mounts privately. The old repository identifies
`twenty_db_data`, `twenty_local_storage`, `twenty_docker_data` and an
existing `TWENTY_APP_SECRET` reference; do not guess their actual names or
reuse old credentials without verification.

If previous state exists, inventory the real database major/image and
attachment storage and verify protected key references (never print key
values). Back up state and rehearse a separate logical restore onto a new
PostgreSQL 16 destination; never mount the old PG15 data directory there.
Follow the supported [Twenty upgrade guide](https://docs.twenty.com/developers/self-host/capabilities/upgrade-guide).
Require approval of the preservation/restore plan or a consciously fresh
workspace. An empty healthy installation does not prove the old workspace
has been restored.

Legacy Caddy points CRM aliases at localhost:3020, while the Cloudflare
tunnel targets twenty:3000 and the older Compose publishes host port 3000.
Treat these as repository clues only. Verify actual listener ownership,
network membership, ingress target, TLS/Access policy and authentication
before changing any route to the new loopback 13000. Do not expose Twenty
publicly. The sandbox uses synthetic records and does not need the old
workspace to prove lead intake. Use a record-scoped, time-bounded API key;
verify it cannot edit schema. Test actual field mapping, no consent/no
record, duplicate retries and concurrent races, distinct inquiries from one
person, and outage reconciliation without duplicate creation.

## Lead handoff (not enabled)
RateHunter's existing `/api/leads/ingest` forwards to lead-capture API and
currently forces consent true. The backend also accepts omitted consent,
logs borrower email, and writes through a CRM API. The CRM API expects
TWENTY_CRM_URL and TWENTY_CRM_API_KEY and invokes a custom MortgageLead
GraphQL integration. The n8n lead workflow also has Twenty connector nodes.
These are not tested against this release and are intentionally disconnected.
Before enabling any public form, make consent explicit and provable, remove
PII from logs, validate schema and identity, use only one authoritative writer
with retry/idempotency and a least-privilege API credential, test restricted
private access and duplicate/failure behavior with synthetic data, and confirm
actual workspace object definitions. Never send borrower data through an LLM,
a public unauthenticated CRM endpoint or an unapproved provider.

Additional code-level blockers verified in the existing chain: lead-capture
uses `x-crm-api-key` but crm-api checks `x-api-key`; crm-api can accept
unauthenticated calls when CRM_API_KEY is empty; lead-capture expects
`mortgageLeadId` whereas crm-api returns `result.id`; Lead.create does not
persist `tcpaConsent`. Review and fix these contract mismatches in separate,
tested changes before enabling integration. The custom MortgageLead type and
API permissions must be verified on an isolated workspace with synthetic
data before deployment.

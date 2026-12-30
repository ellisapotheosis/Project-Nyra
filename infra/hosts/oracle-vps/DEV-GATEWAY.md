# DB-backed LiteLLM gateway: isolated development canary

Status: offline candidate, not deployed. The existing AIO gateway at Oracle
loopback port 14000 is unchanged. This independent Compose project is a
temporary migration canary, **not** an additional production router. Replace the
old listener only after acceptance and a separately approved cutover.

The pinned LiteLLM 1.115.1 image is the existing AIO OCI index reference
(`worker-rtx5090-aio/image-lock.aio.json`); PostgreSQL 16 is the already
reviewed index in `docker-compose.twenty-aio.yml`, not the CRM's database or
volume. Verify host architecture, registry provenance, available disk, current
advisories, prior backups and resource headroom before start. Limits: 5 GiB RAM
and 2 OCPUs across the two services (configured ceilings, **not measurements**).
Do not start all historical Oracle services alongside this canary.

## Trust boundaries

**All modes are development-only.** No borrower data, customer records, private
screenshots, private code that lacks explicit external processing approval,
provider credentials in prompts, unrestricted desktop or shell tools. The
existing local AIO route itself is not independently egress-qualified either.
For genuinely private workloads, deploy a distinct credential-isolated
local-only listener with IPv4/IPv6 egress denial; prove worker-down and override
tests count zero cloud attempts. Do not claim `nyra-private` exists here.

| Mode | Gateway catalog | Allowed callers |
| --- | --- | --- |
| `local` (default) | `nyra-local` only | Scoped local development model keys; synthetic data. |
| `subscription` | Above + `chatgpt/gpt-*`, `chatgpt/codex-*` | Owner-supervised Codex session using its own official login, never a gateway-owned account. |
| `subscription-free` | **Disabled:** generator rejects this mode and Compose supplies no provider credentials. | None. |

No configured routing fallbacks, no extra retries, no paid provider credentials,
wildcards for non-subscription routes, or shared ChatGPT tokens. The native
Codex route does not use configured paid fallbacks. No API key can subscribe on
the proxy's behalf. Avoid relying on a budget of 0 as meaning deny spend.

Free mode is **hard-disabled in this revision**, even with an account attestation.
A separate reviewed change is required after independently verifying the exact
current model catalog entry and **an account that cannot incur paid inference**
(no credits, auto top-up, paid payment setup, or BYOK/provider-billed
integration). The reserved attestation field is not an account or pricing probe. A `:free` label alone is insufficient: OpenRouter
supports caller-provided paid fallback lists and account routing preferences;
verify negative attempts and provider usage before giving workers any key.
Never enable free mode on an account capable of charges. Do not include
OmniRoute here until its exact deployed version demonstrates strict exhaustion
by failing without a paid request. Do not infer strictness from a UI label.

Logs store no prompt/answer content by default, no third-party callbacks,
metadata-only spend logs; admins must not enable prompt retention. Verify logs
with a synthetic marker and a regular member key. Request bodies, resolved
Compose, actual credentials, provider account details or raw logs must never
be pasted or sent to a cloud model.

## Preflight and staged startup

On the **actual Oracle VPS**, reconcile the authoritative local checkout first.
Do not run migration or startup commands from a cloud scratch checkout. The
helper only prepares new ignored files. It fails rather than overwrite existing
files; it never connects, emits secret values, or runs Docker. Keep the
environment file owned by the operator with mode 0600.

```bash
cd infra/hosts/oracle-vps
# Review code and git status; verify that this candidate project's ports are unused.
python3 tools/dev_gateway.py init
# Privately edit .env.dev-gateway.local:
# set independently verified worker MagicDNS HTTPS /v1 URL and existing
# dedicated worker token; default local mode only.
# NYRA_AIO_WORKER_MODEL is blank by design; set openai/<exact authenticated
# worker /v1/models id> only after verifying catalog and healthy inference.
# Recorded Glimmer llama.cpp identity (not an Ollama/vLLM pull tag):
# openai/Muse-Glimmer-1.5-30B-Abliterated-INT4-Q4_K
# Leave closed when worker unavailable. Do not start retired Qwen as fallback.
python3 tools/dev_gateway.py render
python3 tools/dev_gateway.py check
```

Use the isolated project's exact Compose file, explicit environment file and
verified Docker context. Strip inherited variables so shell-side values cannot
override the checked file. Do not share Compose's interpolated output. Example
(choose the actual verified context before running):

```bash
# This is a static render only.
env -i HOME="$HOME" PATH="$PATH" docker --context VERIFIED_CONTEXT compose \
  --env-file .env.dev-gateway.local -f docker-compose.dev-gateway.yml config --quiet

# Only after separate approval for the fresh candidate DB/schema creation:
# verify identified host, architecture, disk, port ownership and image provenance.
env -i HOME="$HOME" PATH="$PATH" docker --context VERIFIED_CONTEXT compose \
  --env-file .env.dev-gateway.local -f docker-compose.dev-gateway.yml up -d gateway-db model-gateway
```

No implicit use of the active AIO Makefile, no public admin endpoint, Cloudflare
Pages credentials, live DNS or Tailscale grants changes. If a render or database
migration fails, leave the existing AIO untouched, record a sanitized error,
and stop only these candidate services after approval. No `down -v` or reset.
For configuration changes, preserve the prior ignored config and env under
new owner-only ignored archive names; regenerate and check once the files are
reviewed. Preserve the database and its salt key; do not rotate them casually.
Before changes, back up the canary DB separately and verify an isolated restore.

Access the admin UI via an authorized private SSH tunnel or existing approved
Tailscale HTTPS transport. The published Docker port binds only
`127.0.0.1:14001`. Use `http://127.0.0.1:14001/ui` over a private tunnel; no
public endpoint. Example from authorized laptop SSH:

```bash
ssh -N -L 14001:127.0.0.1:14001 USER@VERIFIED_ORACLE_TAILNET_HOST
```

Use only the separately generated master key inside this private administrator
session; do not use it in agents, OpenClaw, Nexus UI, public sites or scripts.
On Virtual Keys mint one per role, allow exact listed aliases, short duration
and bounded RPM/TPM, limited route scope where supported. Keep model changes
file-owned with DB model storage explicitly disabled; avoid adopting dynamic
provider configuration until fee and auth isolation are verified. The DB is
for gateway key/usage metadata and later explicitly approved object storage,
not CRM records or task payloads.

## Codex native login canary

**Native mixed-model routing is not a private/local-only boundary.** The pinned
[1.115.1 implementation](https://github.com/BerriAI/litellm/blob/e52bd401869cea105660e70d5232ea2a9219e33a/litellm/proxy/pass_through_endpoints/codex_passthrough_endpoints.py#L314-L328)
requires positive account-catalog identification before routing an exact alias to
LiteLLM; otherwise it can forward to ChatGPT. The official tutorial documents
this on catalog failure. Keep the native profile disabled for the first pilot,
use direct owner Codex login plus a separate OpenCode process, and do not use
this native mixed route for local-only workloads. No paid fallback permitted.

Only after local mode acceptance, approval to enable subscription mode, and
confirmation your account is eligible for the official gateway mechanism, use
`codex login` in your normal supervised Codex session. No extracting or copying
auth files, subscription credentials, or importing them into gateway storage.
Configure the gateway mode as described above. In LiteLLM mint a distinct
user virtual key allowing the **two exact names** `chatgpt/gpt-*` and
`chatgpt/codex-*` plus only the tested dedicated aliases. Do not rely on
Enterprise-only access group features. Save only the LiteLLM virtual key as
`LITELLM_API_KEY` inside the private Codex env file (owner-only). Do not
overwrite an existing Codex config; reconcile this sample provider table with
it:

```toml
model_provider = "litellm_subscription"
[model_providers.litellm_subscription]
name = "Nyra LiteLLM subscription"
base_url = "http://127.0.0.1:14001/backend-api/codex"
wire_api = "responses"
supports_websockets = false
requires_openai_auth = true
env_http_headers = { "x-litellm-api-key" = "LITELLM_API_KEY" }
```

Keep `env_key` unset. The gateway's virtual credential and your official
first-party login are distinct. Mixed catalog support is documented for LiteLLM
1.110+; the explicit allowlist must permit `/v1/responses` for non-ChatGPT
models. If a native child agent cannot override to a gateway-exposed model,
route a distinct OpenHarness/OpenCode worker through `/v1` with its own
scoped bearer key, never repurpose the subscription token. The native route
must strip ChatGPT identity before forwarding to a non-ChatGPT model; verify
that behavior with a synthetic request and a controlled backend header
capture (record names, never values). If the native route pushes a task onto
the subscription despite selecting a local alias, stop rather than silently
consuming quota. If a provider rejects Codex built-in app tools, keep those
features disabled in that isolated dev session or use a dedicated worker.

## MCP and Skills Hub: stage, then approve narrowly

LiteLLM is the one MCP aggregator; no parallel Nexus Router proxy.
No MCP servers are pre-registered. All member keys must carry explicit MCP
permissions; default denies, no shared wildcard grants or automatic global
server registry. This avoids inheriting historical filesystem, shell, Docker
or CRM privileges. Review an inventory of existing actual MCP consumers before
migration. Pilot a single authenticated, read-only HTTPS synthetic server
through `/mcp`, explicit server grants and tool allowlist, after origin
allowlisting and identity verification. Confirm a distinct denied member key
cannot list or call that server, then test one required read tool. Deny all
write/executable tools pending review. Gateway registration provides namespace
and auth, not sandboxing of the upstream server.

Keep MCP and model storage file-owned for this offline phase: configure
reviewed non-sensitive servers with `mcp_servers` in a separately reviewed
config patch before activation. To later evaluate admin UI editing of MCP
registrations, test upstream's optional `store_model_in_db: true` combined with
`supported_db_objects: ["mcp"]` on a **disposable separate database** first;
exact support on this pin must be validated locally. Do not override model
storage in the live candidate or permit unknown dynamic endpoints. No broad
LiteAdmin MCP admin grants.

Skills Hub depends on actual DB migrations. Verify its dashboard appears on
the pinned release and register **only a synthetic harmless skill** in an
isolated canary under admin supervision. Upstream Skills Hub publishes new
skills publicly by default, independent of source repo privacy. Do not
upload/publish any real private skill here. Confirm public visibility only for
synthetic content; validate unpublish/private grants with permitted and
denied regular member keys. Admin users see everything, so they cannot prove
member isolation. Leave standalone skills discovery disabled until tested.
Private operational skills and scripts stay in the local repo.

## Acceptance and rollback

All runtime tests below require connection, approval and synthetic inputs:
1. Exact pinned image/architecture, fresh PG readiness/migrations, authenticated
   private UI; unauthenticated catalog and all admin mutation attempts from a
   regular member key denied; no copied ChatGPT auth files.
2. Local model exact alias, key-only allowed route, successful bounded
   greeting/reasoning/structured tool-call, no external credential headers
   observed on worker. Unsupported aliases denied. Worker off/down/timeout:
   local route errors, no cloud attempt; gateway UI remains available.
3. Native Codex owner login canary and model picker selecting exact local
   alias; usage shown on expected route. Quota exhaustion must fail closed,
   never switch to a paid API credential. No copied subscription tokens.
4. Free mode, only after verified non-billable account: price/usage checks,
   explicit fallback and routing/provider override attempts
   (`models`, `fallbacks`, `api_base`, `api_key`), rate exhaustion and worker loss.
   Prove zero paid attempts and actual upstream cost before granting any key.
5. MCP authorized/denied discovery, normal-key skill read/unpublish negative
   checks, no customer access or uncontrolled desktop tools.
6. DB unavailable, gateway restart: verify virtual-key denial bounds, revoke
   canary key, stop the canary and verify baseline AIO unchanged. Auth cache
   expiry may not be immediate; do not interpret one denied request as proof.

Use the explicit context/project/file above to stop only the candidate after
approval. Do not delete volumes or old project files. Restore known previous
configuration from a reviewed archive and test prior readiness before a
cutover. No runtime results are claimed by static checks.

## Verified upstream references

- [LiteLLM DB-backed Docker quickstart](https://docs.litellm.ai/docs/proxy/docker_quick_start)
- [Native Codex subscription + mixed catalog](https://docs.litellm.ai/docs/tutorials/openai_codex_byok)
- [OpenAI gateway integration guide](https://learn.chatgpt.com/docs/enterprise/connect-to-a-gateway)
- [LiteLLM model management](https://docs.litellm.ai/docs/proxy/ui_credentials)
- [MCP access](https://docs.litellm.ai/docs/mcp_control)
- [Skills access](https://docs.litellm.ai/docs/skills_gateway/access)
- [OpenRouter free catalog](https://openrouter.ai/collections/free-models/)
- [OpenRouter fallback billing caveat](https://openrouter.ai/docs/guides/routing/model-fallbacks)
- [OmniRoute strict policy known limitation in v3.8.56 release](https://github.com/cheaper-inference/OmniRoute/releases/tag/v3.8.56)

Revised pilot: see [MCP-PILOT.md](MCP-PILOT.md) for the scoped synthetic
fixture and probe; [PRIVATE-INTERFACES-PILOT.md](PRIVATE-INTERFACES-PILOT.md)
for owner-only UI checks. Neither is activated by rendering the gateway.

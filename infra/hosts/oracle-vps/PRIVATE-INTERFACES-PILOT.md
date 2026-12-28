# Private interfaces: December 28 revised pilot acceptance

Status: staged against main `d42c7b0`. No installed host version, real listener,
operator login, browser/phone pairing, or private URL is verified by this
checkout. No production or Pages change is part of this pilot. Keep one Codex
owner and Orca only as the session supervisor. OpenCode V2 is the isolated
handoff; ClawTeam/OpenHarness/AutoSwarm are optional challengers, not running
services. Use synthetic inputs throughout.

## Owner entry points, after approval and successful runtime preflight

| Function | Client endpoint (example loopback tunnel; not a live claim) |
| --- | --- |
| LiteLLM DEV administrator | `http://127.0.0.1:14001/ui` |
| Regular member conversation | `http://127.0.0.1:14001/ui/conversations` |
| Native Nexus mode | Select Nyra Nexus inside the owner DEV UI; distinct origin on `127.0.0.1:13016` |
| Text-only OpenClaw Control UI | `http://127.0.0.1:19189/` |
| Orca supervision | Owner laptop desktop; iPhone direct private path contingent on listener test |

Confirm the exact host SSH key using a trusted source (not `ssh-keyscan` alone).
After approved startup on the actual Oracle host, forward only the approved
listeners from the owner's device; explicitly bind the client ends to loopback:

```bash
ssh -N -o ExitOnForwardFailure=yes -o StrictHostKeyChecking=yes \
  -L 127.0.0.1:14001:127.0.0.1:14001 \
  -L 127.0.0.1:13016:127.0.0.1:13016 \
  -L 127.0.0.1:19189:127.0.0.1:19189 VERIFIED_OWNER@VERIFIED_ORACLE
```

Do not start OpenClaw just to make its optional forward usable. An SSH local
forward is only usable from that client itself; it does not make the destination
accessible to the phone or to the LiteLLM container. Verify both separately.
Do not publish private endpoints via Cloudflare Pages, DNS, Access policy,
Tailscale Funnel, or a public reverse proxy. Keep the existing AIO listener
untouched. No private host identity/key in the repo or exported logs.

## Chat: retention and member authorization before real chat

The v1.115.1 pinned upstream source contains
[`conversations/page.tsx`](https://github.com/BerriAI/litellm/blob/v1.115.1/litellm/ui/litellm-dashboard/src/app/conversations/page.tsx)
with create, rename and delete flows, and the
[Prisma schema](https://github.com/BerriAI/litellm/blob/v1.115.1/litellm/proxy/schema.prisma)
contains `LiteLLM_ChatUIConversation` and `LiteLLM_ChatUIMessage` with cascade
relationship. That is source evidence, not proof that the installed image
includes the UI, that migrations succeeded, or that retention covers these
rows. Current upstream [Chat](https://docs.litellm.ai/docs/proxy/deploy/chat)
and [Chat UI](https://docs.litellm.ai/docs/proxy/ui/chat_ui) distinguish durable
and older browser-local modes. Spend log omission/expiry is not chat deletion.

1. Start only the independent DEV database and gateway per DEV-GATEWAY.md;
   local-only mode, no external providers, no A2A agents, no skills or MCP
   grants on the chat user. Inspect effective retention, migrations, title
   generation model and export/delete behavior before sending content.
2. Create two synthetic regular members, both restricted to `nyra-local` and
   no admin privileges. Use separate browser profiles; no administrator key.
   Verify the actual Chat route and picker. If route unavailable, inspect the
   pinned build's Chat/Playground instead; do not claim persistent chat.
3. User A sends one public synthetic marker; verify an actual worker request,
   one local model turn, no provider tools or paid request. Monitor sanitized
   outbound mock body/headers in an independently approved test environment;
   any title generation, retries or other model selection must stay local and
   authorized. If additional attempts cannot be bounded, stop this mode.
4. Refresh, then reconnect after a supervised canary restart; check that A's
   intended history survives if persistent mode. B cannot list/read/rename/
   delete A's thread, attach an unauthorized tool or use another model. Check
   both browser and API authorization. Confirm admin session is separate.
5. Delete the synthetic thread through A's UI. Before claiming deletion,
   verify its absence by list/get, messages and titles from the isolated DB,
   browser cache and exports; log only boolean outcomes. Inspect backups and
   define expiry/restore rules; metadata-only spend logs may remain. Refuse
   real data until these controls are demonstrated. Revoke both pilot keys and
   verify denial after cache expiry.

## Nexus native plugin

Follow NEXUS-PLUGIN.md for an independent, owner-only key and exact distinct
origins. v1.115.1's
[plugin implementation](https://github.com/BerriAI/litellm/blob/v1.115.1/litellm/proxy/plugin_routes.py)
and [dashboard iframe](https://github.com/BerriAI/litellm/blob/v1.115.1/litellm/ui/litellm-dashboard/src/app/(dashboard)/layout.tsx)
supports the existing short-lived Fernet claim + postMessage mechanism in
standard/non-FIPS mode. No need to add proxy actions or a second MCP router.
Review current advisories and digest/signature before any startup; the pinned
version exceeds published fixed version ranges in
[GHSA-pr9m-xfj5-j534](https://github.com/BerriAI/litellm/security/advisories/GHSA-pr9m-xfj5-j534),
[GHSA-6g5v-v6mm-qqfv](https://github.com/BerriAI/litellm/security/advisories/GHSA-6g5v-v6mm-qqfv),
and [GHSA-w3rf-r5cc-8jcg](https://github.com/BerriAI/litellm/security/advisories/GHSA-w3rf-r5cc-8jcg).
This is not a whole-image vulnerability scan or live version confirmation.

For the isolated browser run, use the existing NEXUS-PLUGIN.md synthetic setup.
Additionally run `node apps/nexusUI/scripts/verify-plugin-http.mjs` after building
standalone in an isolated checkout. It starts its own ephemeral loopback-only
synthetic instances, verifies the compiled routes/CSP, valid owner, wrong
owner/role/audience/expiry/origin, absent key, direct load and plugin-disabled
rollback; it stops only its own servers. This is **not** browser postMessage QA,
real gateway registration or a live plugin check. No credentials are read.

After owner-approved dependency and service startup, register only in DEV, test
that the owner can choose Nexus and return to AI Gateway. Independently confirm
that an unapproved browser origin cannot frame it; regular member cannot get
an owner claim; invalid/expired claim, absent key and direct visit lock it.
Delete only the DEV plugin registration to roll back; leave unrelated apps, DB,
master key and shared salt untouched. Never reuse the signed identity token as
an API key. No privileged actions are added to the Nexus inventory.

## Orca owner workflow

Use desktop Orca with a reviewed pinned release on the Alienware. Do not import
an existing permissive native Codex profile. Start the known-good owner-only
native Codex CLI in an Orca terminal from a fresh synthetic workspace; verify
its effective config, personal login, approvals and no broad MCP. Follow the
agent-pilot preflight and explicit OpenCode handoff. The phone supervises that
same task; it cannot acquire another lifecycle owner. Worktrees are not OS or
network sandboxes. No user transcripts or secrets in exported evidence.

Current [Orca remote docs](https://github.com/stablyai/orca/blob/main/docs/site/content/docs/remote-servers.mdx)
explicitly describe all-interface binding for headless `--mobile-pairing`;
**do not use that switch in this pilot**. A pairing address is not a listen
address. Desktop [mobile docs](https://github.com/stablyai/orca/blob/main/docs/site/content/docs/mobile.mdx)
provide direct network pairing and revocation; choose direct private transport
only if its actual bind and access restriction are acceptable. Check the
listener before pairing. If version cannot bind only to loopback through a
private tunnel or to the verified Tailnet address, leave mobile pairing
pending, do not substitute paid relay. Use existing owner-approved Tailscale
identity, verify only the paired phone can connect, and test negative auth,
reconnect and revoked device access. Keep pairing codes private; owner scans
QR on device. Record only yes/no outcomes and version; no private addresses.

## OpenClaw standalone Control UI

Do not attach the laptop node, use personal channels, or import the existing
memory/plugin/profile. After dedicated local-only gateway key and IPv4/IPv6
egress proof, use `../worker-rtx5090/agent-pilot/openclaw.local.json.example`
on Oracle under a fresh non-admin identity. Verify no inherited env keys,
separate state/home, required sandbox Docker support and no broad sockets.
Review exact release schema and check all derived listeners. Use the existing
secret mechanism and independent `NYRA_OPENCLAW_CANARY_TOKEN` (UI authentication)
and `NYRA_OPENCLAW_CANARY_KEY` (LiteLLM local virtual key); never pass tokens
as command-line values or transmit them through chat. Only these pilot secrets
are available. Set `OPENCLAW_CONFIG_PATH`, `OPENCLAW_STATE_DIR` and
`OPENCLAW_CONFIG_READONLY=1` and on the verified Oracle host run:

```bash
openclaw config validate
# Stop if validation fails; no doctor --fix or plugin installs.
# After host startup approval and confirmed unused listener + sandbox/egress:
openclaw gateway run
```

See official [running](https://docs.openclaw.ai/cli/gateway/running),
[Control UI pairing](https://docs.openclaw.ai/web/control-ui/connect-and-pair),
and [devices](https://docs.openclaw.ai/cli/devices). Access via the owner's
loopback tunnel with the separate token; don't send generated token-bearing
links, logs or browser storage. Do not use `--force` or allow remote/public
binding. On the same dedicated host identity/config, inspect only the pilot's
device list and approve specific owner browser pairing if needed. Loopback may
pair automatically after authentication; that is not proof of a denied
unauthenticated remote device. A second clean browser with wrong/missing token
must not receive sessions or write chat. Test separate synthetic sessions,
wrong access/expired approval, denied exec/tool, worker offline (unavailable,
no replay or fallback), and revoke the specific pilot device using the UI or
`openclaw devices revoke --device <verified-pilot-device-id> --role operator`
if supported by installed build. Test revoked access with no shared token.
Revoke the dedicated model key; stop only this foreground process. Preserve
pilot state privately for evaluation; no clearing older paired devices.

No laptop node pairing, shell, screenshot, personal-files or browser access;
only a separately approved later read-only status capability can be considered.
If native memory cannot be verified, use no memory for the first text-only
turn, then separately test the existing policy and Mem0 or isolated built-in
local index. Do not enable a second default memory writer.

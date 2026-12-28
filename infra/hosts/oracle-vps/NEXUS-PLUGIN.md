# Nexus native LiteLLM plugin (DEV canary)

This is a separate private instance of the existing Nexus application, not a
LiteLLM fork and not the Cloudflare Pages Nexus site. LiteLLM remains the single
authoritative model/MCP/skill/key/chat administrator. Nexus defaults to the Agent
operations inventory and preserves worker, integrations and access views.

## Prerequisites

- The approved independent DEV gateway (see DEV-GATEWAY.md) must already be
  verified on LiteLLM 1.115.1, standard (non-FIPS) mode, without production/CRM data.
- Verify the exact LiteLLM owner user ID from the authenticated **proxy_admin**
  account. Do not assume the master-key fallback has a nonempty user ID.
- Use two distinct browser-reachable origins on the private network. No public
  DNS, Access policy, cookie, firewall or TLS changes are required for the local
  SSH-forwarded canary. For durable remote use qualify two distinct HTTPS
  origins behind the user's private Tailnet and confirm both browser and proxy
  can resolve the plugin origin; no production origin changes in this PR.
- No claim keys or gateway salt on Cloudflare Pages, in browser storage, or Git.
  No provider credentials, real customer data or unrestricted remote actions.
- On the Oracle host use an approved current repo checkout, the pinned
  workspace package manager and compatible Node runtime. Build with no plugin
  secrets in the build environment.

## Isolated local canary (after host/startup approval)

On Oracle, from repo root:

```bash
pnpm --filter @nyra/projectnyra-nexus... install --frozen-lockfile
pnpm --filter @nyra/projectnyra-nexus build
cd infra/hosts/oracle-vps
# Replace owner ID with the exact verified LiteLLM user ID.
python3 tools/nexus_plugin_setup.py --origin http://127.0.0.1:13016 \
  --parent http://127.0.0.1:14001 --owner-id '<verified-owner-id>'
```

The tool reads the existing owner-only DEV environment and derives the scoped
Fernet key into ignored .env.nexus-plugin.local (0600, refuses overwrite).
It does not print keys or write a registration. Do not run with FIPS mode,
which uses a different key derivation.

Prepare standalone static assets and run the separate server in a private shell
(from repo root):

```bash
cd apps/nexusUI
mkdir -p .next/standalone/apps/nexusUI/.next
cp -a .next/static .next/standalone/apps/nexusUI/.next/
set -a
. ../../infra/hosts/oracle-vps/.env.nexus-plugin.local
set +a
HOSTNAME=127.0.0.1 PORT=13016 node .next/standalone/apps/nexusUI/server.js
```

From the operator's own device, establish approved SSH forwarding:

```bash
ssh -N -L 14001:127.0.0.1:14001 -L 13016:127.0.0.1:13016 <verified-oracle-host>
```

Open http://127.0.0.1:14001/ui, authenticate with the verified owner account,
and select **Admin Settings → Plugins**. Register identifier **nyra-nexus**,
display **Nyra Nexus**, URL **http://127.0.0.1:13016** (no trailing slash).
The v1.115.1 registry supports an optional plugin_key. Leave it blank if allowed:
this read-only plugin has no server-to-server privileged API; the signed iframe
claim is the only identity credential. If the UI requires a plugin_key, generate
a separate random plugin-only value locally; do not provide a gateway key.
Use the mode selector to open Nyra Nexus. The local tunnel is for the direct
browser iframe only; the container cannot use its own loopback to reach the
host service. Do not depend on /plugin-proxy for HTML or claim exchange.
If the registry requires manifest/server-side connectivity for registration,
stop and qualify a distinct private HTTPS endpoint instead.

Upstream v1.115.1 implementation sends a scoped 30-second Fernet claim directly
via postMessage; it does not load executable UI through the reverse proxy.
The plugin validates the exact parent origin and window, same-origin POST,
authenticated ciphertext, audience, lifetime, proxy_admin role and owner ID.
It never sends a session claim, gateway credentials or identity to an external
provider. No cookie or long-lived token is created. The authenticated view
contains only static repository inventory already present in the existing app;
client presentation state is not authorization for any privileged operation.
A fresh mode selection is needed if claim expires before loading. The proxy
continues to enforce actual administrative permissions; plugin mode disables
live readiness probing. Do not add live data APIs without independently
implementing server-side session and authorization controls.

## Acceptance and rollback

Verify the registry lists the plugin and defaults to AI Gateway; switch to Nyra,
then back. Test wrong parent, direct visit, wrong user/role, tampered/expired
claim, unavailable plugin, and default standalone Pages behavior. Verify no
keys or claim in URLs, localStorage, logs or browser response, no live readiness
probe, no tool invocation, and no spend. Check headers include exact
frame-ancestors policy. Test the real signed-in live dashboard before declaring
integration operational. The plugin is intended for an owner only.

Rollback: remove only nyra-nexus from the DEV gateway Plugins registry, switch
back to AI Gateway, close the private Nexus process and SSH tunnel. Do not
remove volumes or rotate the shared salt. Retain the owner-only local env for
rollback/forensics; archive it privately if retired. The existing Pages service
and production gateway are unchanged.

Official upstream [Plugins guide](https://docs.litellm.ai/docs/proxy/plugins),
[pinned proxy implementation](https://github.com/BerriAI/litellm/blob/v1.115.1/litellm/proxy/plugin_routes.py)
and [pinned dashboard iframe](https://github.com/BerriAI/litellm/blob/v1.115.1/litellm/ui/litellm-dashboard/src/app/(dashboard)/layout.tsx).

### Repeat local synthetic browser check

Run only in an isolated test checkout on a machine where ports 13016, 14001
and 14002 are unused. Use the generated standalone build above, **not** the
real gateway or its env. The following deliberately synthetic claim key is not
a deployment secret:

```bash
# Terminal 1, repo root:
cd apps/nexusUI
cp -a .next/static .next/standalone/apps/nexusUI/.next/
NYRA_NEXUS_PLUGIN_MODE=1 \
NYRA_NEXUS_PLUGIN_ORIGIN=http://127.0.0.1:13016 \
NYRA_NEXUS_PLUGIN_PARENT_ORIGIN=http://127.0.0.1:14001 \
NYRA_NEXUS_PLUGIN_OWNER_ID=owner-1 \
NYRA_NEXUS_PLUGIN_AUTH_KEY="$(node -e 'console.log(Buffer.alloc(32,123).toString("base64url")+"=")')" \
HOSTNAME=127.0.0.1 PORT=13016 node .next/standalone/apps/nexusUI/server.js

# Terminal 2, repo root; uses existing Playwright Chromium installation:
node apps/nexusUI/scripts/verify-plugin-browser.mjs
```

This tests direct access, allowed frame origin, wrong parent, wrong role,
expired claim, valid owner, tab navigation, and fail-closed readiness using
synthetic claims and the real compiled Next.js app, not a live LiteLLM instance.

For the additional compiled HTTP negative checks and revised private interface
acceptance sequence (including member Chat, Orca, and isolated OpenClaw), see
[PRIVATE-INTERFACES-PILOT.md](PRIVATE-INTERFACES-PILOT.md). No private host
registration or pairing is inferred from these offline tests.

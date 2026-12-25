# Nyra LiteLLM Control Plane UI

The Pages candidate preserves the existing `.open-next` deployment path.
The raw OpenNext adapter tree is moved to a Git-ignored `.wrangler/` build
archive after validation; only the verified static assets and isolated
prebundled `_worker.js` file remain in the deployable root. OpenNext officially
targets Workers; this Pages compatibility artifact is covered by the local/CI
preview checks and must be verified before any production publish.

Operator console for the Project Nyra control plane.

This app is the separate surface for:

- LiteLLM model-router and fallback visibility
- LiteLLM MCP proxy aggregation and scoped tool inventory
- Skill database/context-budget visibility
- LiteLLM routing intent
- Grafana, Prometheus, Loki, and OpenLIT links
- worker host status and private Nerve UI links
- access and hostname policy

It is intentionally separate from `apps/projectnyra`.

The same `*.projectnyra.com` hostname can be served in two ways:

- public through Cloudflared plus Cloudflare Access
- private through Tailscale SplitDNS for the same hostname

The hostname does not need to change when the access path changes.

## Run

```bash
pnpm install
pnpm --filter @nyra/projectnyra-nexus dev
```

Default local URL:

```text
http://localhost:3016
```

## Build

```bash
pnpm --filter @nyra/projectnyra-nexus typecheck
pnpm --filter @nyra/projectnyra-nexus build
```

## Environment

Copy `.env.example` to `.env.local` if you want to override defaults.

```bash
cp .env.example .env.local
```

The app is designed to be usable with Cloudflare Access, Cloudflared tunneling, or a Pages-style deployment fronting the same control plane.

## Hostname split

- `projectnyra.com`: public landing page
- `app.projectnyra.com`: product app
- `nexus.projectnyra.com`: control-plane console
- `litellm.projectnyra.com`: protected LiteLLM API and MCP endpoint
- `openmemory.projectnyra.com`: memory UI

## Notes

This UI only renders desired state and live probes. It should not be used to store raw tokens or secret values.

## Gateway transition

Nexus is a read-only status and inventory view. Use LiteLLM's separate private
Admin UI for model routing, virtual keys, MCP tool permissions, and Skills Hub.

Set `NYRA_LITELLM_STATUS_ORIGIN` only in the Nexus server runtime, to the
reviewed internal HTTP(S) origin without a path or credentials. With no origin,
unreachable/authenticated upstream, or a redirect, the console reports unknown.
A healthy response is only gateway readiness, not proof that any model or tool
is working. Do not publish an admin key or make LiteLLM management endpoints
public to make the status indicator green.

### Private readiness authorization

The Pages alias may serve static desired-state inventory without signing in,
so its API must not rely on the hostname or an unverified identity header.
A live readiness request requires a Cloudflare Access token with a valid
RS256 signature, exact configured issuer and application audience, subject
and expiration. The server retrieves rotating public verification keys from
the configured Cloudflare Access team domain; an absent, malformed, expired
or wrong-audience assertion yields only unknown and no gateway request.
Configure `NYRA_CF_ACCESS_TEAM_DOMAIN` (the exact HTTPS issuer) and
`NYRA_CF_ACCESS_AUDIENCE` (the application AUD tag) server-side together with
the approved private readiness origin. Do not change actual Access policies
or expose gateway admin credentials; test the operator session and private
network on the intended host before enabling live status. See Cloudflare's
[Access JWT validation documentation](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/).

### Production Pages release

The Nexus Pages CI validates the no-provider local preview, then allows a
production upload only from the current main commit of this repository to
the existing `projectnyra-nexus` project. It uses the existing Cloudflare
Pages credential pair only for that job. It verifies the project identity,
production branch, Git source (if connected), tested Node compatibility
settings, custom-domain inventory, previous production deployment, and
existing Access login redirect. Unexpected settings stop the release,
rather than creating a project or editing domain/Access policies.

The upload runs from an isolated temporary working directory without the
repository's Wrangler config, using the already validated artifact; this
preserves the current dashboard-managed bindings and runtime settings.
See [Cloudflare Pages configuration](https://developers.cloudflare.com/pages/functions/wrangler-configuration/)
and [the Pages project API](https://developers.cloudflare.com/api/pages/methods/get/).
The final check compares the actual served public CSS/JS bytes to the
verified build and checks that the custom host still redirects to Access.
It does not query private gateway status or configure any gateway origin.
If publishing fails after the upload, use the previous production deployment
identifier printed by preflight to inspect and, with operator approval,
[roll back](https://developers.cloudflare.com/pages/configuration/rollbacks/)
in the existing Pages project. Do not change DNS, credentials, bindings or
Access policy to bypass a failed preflight.

### Function size guard

Cloudflare Pages rejected the previous raw module directory with error
8000101 (25 MiB uncompressed). The shared build helper uses the installed
Wrangler to compile the single advanced-mode entry and its actual import graph,
then requires exactly one self-contained Worker under a conservative 24 MiB
uncompressed release budget. Raw generated modules stay in the ignored
archive, never in the public upload. Both loopback verification and production publish use the same compact input
with Wrangler’s standard module bundling. We verified the second bundling pass
stays within the budget; the raw dependency tree is never uploaded. No paid plan,
new project, or dashboard configuration change is needed.

### Restricted CI requests to the existing Access hostname

Cloudflare can deny a CI-origin unauthenticated request with HTTP 403 instead
of sending the browser login redirect. A bare 403 is not proof that the
intended Access application protects the hostname. In that case the release
guard uses the existing scoped credential only to read the exact self-hosted
Nexus application and its attached policies. It requires the precise root
hostname, complete non-ambiguous metadata, no public path overrides or
bypass policies, and at least one authenticated allow policy. If the scoped
credential cannot read that restricted application, or any check differs,
the release stops. Postflight repeats the same proof. No policy, token
permissions, DNS record, dashboard settings or identity provider is changed,
and authorization is never sent to the public custom hostname.

See [Cloudflare Access application metadata](https://developers.cloudflare.com/api/zero-trust/access/applications/methods/list/)
and [application policies](https://developers.cloudflare.com/api/zero-trust/access/applications/policies/methods/list/).

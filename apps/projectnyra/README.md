# Project Nyra

Primary Project Nyra webapp for `app.projectnyra.com`.

Core surfaces:

- Broker CRM mirror, lead desk, pipeline, applications, and quotes
- Campaign management and campaign builder
- Admin route group for operator controls
- Assistant workspace with private-inference readiness (live relay currently blocked)
- Links to protected control-plane tools such as Nexus UI and Twenty CRM

The public classic and spatial landing pages for `projectnyra.com` lives in
`apps/projectnyra-landing`.

## App Role

This folder is the canonical place for the primary Project Nyra webapp routes.
Do not add new Project Nyra product pages under `apps/webapp`, `apps/admin`, or
`apps/mortgage-crm`.

Use older app roots as migration sources:

- `apps/mortgage-crm`: lead Kanban, lead detail, and mortgage-domain prototype
  ideas.
- `apps/admin`: older operator dashboard, quote, and lead admin ideas.
- `apps/nexusUI`: separate active control-plane UI linked from this app.
- `apps/twenty*`: TwentyCRM bootstrap/integration surfaces, not Project Nyra
  product pages.

Current route groups:

```text
app/
  (public)/
  (broker)/
  (admin)/
  (assistant)/
  api/
```

## Assistant readiness

The broker assistant and OpenClaw tools are read-only navigation/readiness surfaces
until the application session and local-only zero-cost inference path are
qualified. The two route handlers return HTTP 503 without reading borrower
messages or contacting an upstream. Prior relay and workspace code is preserved
under the repository history archive.

Before restoring chat, verify server-side Supabase operator authorization (not
just presence of a cookie), tenant/role scope, request origin/CSRF controls,
bounded payloads, explicit authenticated private worker-only model routing with
no fallback, and failure when the worker is offline. Use synthetic requests;
never put customer details, credentials or raw upstream error bodies in logs.
A local health probe alone is not proof of readiness.

## Hosting and auth direction

The repository-configured target for the authenticated broker portal is Oracle VPS. See [deployment boundary](CLOUDFLARE-PAGES.md); actual runtime and access controls are still unverified. Keep Cloudflare in front for DNS, TLS, WAF, Access, and
routing, but run the Next.js server close to the Oracle-hosted Supabase stack.

Recommended split:

- `apps/projectnyra-landing`: Cloudflare Pages, public 3D landing page for `projectnyra.com`.
- `apps/ratehunter`: Cloudflare Pages, public mortgage marketing and lead capture for `ratehunter.net`.
- `apps/ratehunter-3d`: Cloudflare Pages, static 3D landing for `3d.ratehunter.net`.
- `apps/projectnyra`: Oracle VPS, primary full-stack webapp at `app.projectnyra.com`.
- Supabase: Oracle VPS, exposed only through HTTPS API/auth routes at the configured
  `api.projectnyra.com` origin (verify actual tunnel/host first).
- Postgres: private Docker/network access only; never publish the raw database
  port.

Supabase env contract lives in `apps/projectnyra/.env.example`. The browser
should only receive `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_ANON_KEY`; server-only routes may use
`SUPABASE_SERVICE_ROLE_KEY` when needed.

## Security disclosure files

Production `security.txt` is managed by Cloudflare Security Center at the zone
layer. The OpenPGP key referenced by `projectnyra.com` is hosted from the R2
bucket `nyra-cdn-assets` through:

```text
https://cdn.projectnyra.com/security/projectnyra-pgp-key.asc
```

The local files under `public/.well-known/` are fallback/static deploy copies
for the app host. Do not make Oracle app routing or Cloudflare Access the
primary path for these disclosure assets. See
`docs/operations/SECURITY_DISCLOSURE_ASSETS.md`.

## Staged broker session UI

Settings includes an opt-in existing-account Supabase email/password session
form. It is not enabled by default, never creates an account or initiates OAuth,
and uses only the exact HTTPS Auth gateway `https://api.projectnyra.com`.
The public key must be publishable or legacy anon, never service-role.
No login is attempted during builds or automated acceptance. The browser SDK
is lazy-loaded when explicitly enabled, uses memory-only sessions (reload clears
them), and restricts fetches to Auth token/user/logout endpoints with no redirects.
Only a same-origin GET /api/leads can receive this session bearer; server-side
Auth verification and exact owner configuration remain authoritative. UI sign-in
alone never proves broker access, and writes remain disabled.

Keep both `NEXT_PUBLIC_NYRA_BROKER_SESSION_UI_ENABLED=false` and
`NYRA_BROKER_READS_ENABLED=false` until actual private routing, identity, role,
MFA/security policy, CRM mapping and synthetic end-to-end acceptance are reviewed.
A reviewed live build must opt in explicitly; do not expose a broker Pages alias.
See [Supabase sign in with password](https://supabase.com/docs/reference/javascript/auth-signinwithpassword),
[initialization](https://supabase.com/docs/reference/javascript/initializing),
and [server user validation](https://supabase.com/docs/reference/javascript/auth-getuser).

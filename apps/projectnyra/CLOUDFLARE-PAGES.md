# Broker app deployment boundary

`apps/projectnyra` is the canonical full-stack broker app, not the public Pages
landing. The repository's historical Oracle VPS apps overlay defines `webapp`
using `infra/images/Dockerfile.nextjs`, port 3001, with the standalone server
`apps/projectnyra/server.js`. The legacy tunnel configuration points
`app.projectnyra.com` to that service and expects Cloudflare Access. These
definitions do **not** establish the actual runtime state. The two-host AIO
canary does not launch the broker app.

Do not publish this full-stack app's `.next` directory to a Pages alias or
create an alternate public domain. That could expose broker/server routes,
and is not the deployment architecture tested for the portal. The public
classic/spatial Project Nyra landing is a separate Pages project built from
`apps/projectnyra-landing`.

## Preflight before the existing operator portal is released

- Verify the actual existing Oracle project, webapp container, image, ports,
  tunnel and rollback target; preserve any local work.
- Reconcile the legacy apps overlay's obsolete Clerk variables with the
  intended Supabase server-side session and operator role boundary.
- The legacy webapp port is not restricted to loopback in the checked-in
  overlay; independently verify the actual bind/firewall and approved
  access controls. Do not start it as-is on a public host.
- Ensure each broker API enforces authorization even when direct ingress
  reaches the app, and does not fall back to synthetic success on production
  failure. The current assistant routes fail closed while unqualified.
- Test with synthetic fixtures, verify user/tenant authorization and a
  no-credential, no-provider build. Only then perform an explicitly
  approved, reversible deployment to the existing protected host.

## Development verification

From the repository root, with the pinned lockfile:

```bash
pnpm install --frozen-lockfile
pnpm -C apps/projectnyra exec jest --runInBand tests/broker-route-compat.test.tsx tests/assistant-guard.test.tsx tests/site-header.test.tsx
pnpm -C apps/projectnyra typecheck
pnpm -C apps/projectnyra build
```

Passing these tests validates the source and standalone build, not live host
deployment, CRM authorization, or privacy qualification. Keep the Access
boundary intact. Do not put real borrower data into the preview.

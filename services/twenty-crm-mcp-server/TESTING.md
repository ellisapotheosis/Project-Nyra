# Legacy Twenty CRM MCP dormant boundary

This legacy HTTP bridge and its root `container_index.js` mirror have a service-wide CRM client but no qualified inbound caller, revocation, tenant or tool authorization. The current optional independent Twenty stack does not include this bridge. A historical migrated manual Compose entry references it; that is not evidence of a deployed service, and the app's historical MCP adapter is explicitly dormant. No tracked caller of the container mirror was identified. This is a source-only default-deny boundary, not deployment or an auth implementation.

Only exact raw `GET /health` is process liveness (HTTP 200, `status: alive`, `readiness: unavailable`). `/mcp/capabilities` returns HTTP 503 with empty resources/tools; every other method/target (including readiness paths) returns 503/no-store. Case, slash, encoded, query, absolute-target, override header and claimed-authority variants do not grant access. The two static paths respond before body parsing, CORS and request logging; historical data handlers are retained but inaccessible. No enabling flag or credential-based bypass is supplied. Do not use liveness as data-plane readiness.

## Offline contract

```sh
pnpm --filter twenty-crm-mcp-server test
```

The Node test uses actual installed Express 5.2.1, Helmet, wrapped CORS and body parser through in-memory IncomingMessage/ServerResponse and a Duplex (no listening socket). ESM source is evaluated with inert GraphQL, Winston, dotenv, process and listen seams. It verifies both source copies byte-identical, exact liveness/discovery, anonymous and claimed-authority data denial, direct quote denial, malformed/oversized body, strict paths/methods and zero parser/CORS/request-log/GraphQL calls in the revised contract. Prior source failed 62/63 cases; separate diagnostics showed old read/quote routes reached the inert GraphQL stub twice per copy (not live exposure). Revised actual package default 63/63 on Node24.24.0 and [official checksum-verified Node20.20.2](https://nodejs.org/en/blog/release/v20.20.2/) (compatibility only, not a deployment recommendation), SHA256 df770b2a6f130ed8627c9782c988fda9669fa23898329a61a871e32f965e007d. Package lint and syntax checks pass.

The previous default Jest suite had no tests and exited 1; preserved as explicit `test:jest`. Existing scheduled/manual enhanced workspace test dispatcher invoked actual package test 63/63 with stub workspace selection; execution depends on this workspace being selected (not a required per-PR check). No dependency/lock/Compose changes. No actual CRM, auth, client records, provider, logs, live port, deployment, or tenant qualification. Keep this legacy bridge dormant pending a separately reviewed real authorization and transport boundary.

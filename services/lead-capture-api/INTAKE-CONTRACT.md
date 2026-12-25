# Staged authenticated RateHunter intake contract

This candidate is not deployed; no real leads, production schema or Twenty
workspace were accessed. Keep public intake disabled pending acceptance.

- The RateHunter server proxy authenticates to lead-capture-api using the
  server-only NYRA_LEAD_CAPTURE_API_KEY as x-api-key; lead-capture-api requires
  a nonempty matching key. CRM_API_URL must be a private, approved HTTP(S)
  origin (no paths, userinfo, query or fragment); lead-capture-api needs a
  distinct CRM_API_KEY and sends it to crm-api as x-api-key, disables redirects,
  and times out after five seconds. crm-api refuses startup with no key. All
  existing direct producers must be inventoried before rollout. Existing broker
  callers use legacy x-crm-api-key; the CRM API accepts that header with the
  same secret, rejects conflicts, and uses x-api-key as the canonical header.
  The legacy Oracle healthcheck is changed to /health (no records queried).
  The CRM image remains gated on verified host secrets and real runtime;
  repository source is not a migration or borrower intake activation.
- Explicit JSON boolean consent=true and a valid UTC ISO timestamp (JS
  Date.toISOString format; no older-date policy asserted; future >5 minutes is
  rejected) are mandatory for this public-origin intake route. The existing
  JSONB custom_fields column saves nyraConsent with affirmative input, supplied
  timestamp, and server receipt timestamp, replacing client-spoofed metadata.
  This is a minimal repository-side audit record, not a legal certification of
  consent. Retain versioned disclosure, source and evidence according to a
  reviewed policy; this does not authorize marketing calls or campaigns. The
  caller must present the actual consent control and timestamp on affirmative
  action; never synthesize consent for incoming contacts. Treat arbitrary
  timestamps as client claims. CRM consent mapping is not verified and cannot
  activate outreach automatically. The existing CRM client's arbitrary
  customFields.consentStatus is removed for this lane.
- CRM API returns result.id, not result.mortgageLeadId. The local id update
  only occurs on a valid returned id. 201 means synced; 202 means locally
  captured, CRM sync pending manual review. A timed-out or malformed response
  may have been accepted upstream. Do not automatically retry it. Existing
  local DB records with null twenty_crm_id need a private reconciliation
  workflow and durable idempotency/outbox design, not another create request.
  A future outbox should atomically persist the lead and sync event, use a
  bounded lease/retry policy and externally supported idempotency keyed by
  local lead ID; reconcile ambiguous success before resubmitting. Define
  duplicate policy, migration and rollback separately. No DB schema changes
  performed here.
- Error logs no longer include raw errors, upstream response bodies, email,
  URLs/referrers or lead identifiers in this path. Review remaining proxy,
  platform, CRM and access-log configuration before real traffic.
- Existing PostgreSQL schema, downstream custom MortgageLead object,
  GraphQL field/money/consent mapping, existing callers, private ingress,
  rate limits and authentication need live-safe isolated verification.
  No LLM is needed or approved for this intake path.

Offline regression commands from repository root (existing package deps
required only for the CRM transpilation test):
```sh
node --test services/lead-capture-api/tests/intake-contract.node.cjs
node --test services/crm-api/tests/auth-contract.node.cjs
```
Both tests execute real registered handler/middleware source using synthetic
transport/dependency stubs, not live DB/CRM. Consent persistence is asserted
at model-call boundary and relies on the existing custom_fields column;
an actual DB write and full CRM delivery remain untested.

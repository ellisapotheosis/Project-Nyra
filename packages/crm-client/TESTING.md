# CRM client offline producer contract

Run from the repository root:

```sh
pnpm --filter @nyra/crm-client test
pnpm --filter @nyra/crm-client lint
pnpm --filter @nyra/crm-client build
```

The tests exercise the actual CRM client, installed GraphQL client constructor and PQueue using an inert GraphQL request method installed before client instantiation. They check the repository-tracked MortgageLead field names/defaults, outgoing synthetic GraphQL variables and the existing legacy wrapper mapping. No real CRM, credentials, contact records, transport or provider API runs.

## Consent and status scope

This producer is not a consent authority. New leads use existing false channel defaults, never grant positive SMS/email/call flags from generic or affirmative caller claims, and treat explicit negative, contradictory or malformed suppression signals conservatively. Updates write only explicit suppression booleans when applicable; they omit status, raw intake payload and consent/suppression/provenance fields on unrelated or unqualified affirmative updates. Legacy wrappers normalize once.

Only already emitted outbound boolean fields are used for suppression. The existing create status default remains unchanged; no new generated enum or live DNC/provenance field mapping is inferred, and no DNC date/reason is newly written. DNC/date/reason inputs are negative signals. Existing non-consent mapper defaults are unchanged; generic update preservation, raw intake merge and live schema/tenant/provenance qualification remain separate tasks.

Direct generic request/bulk update paths and the dormant campaign/dispatch consumer are not changed or qualified. This test does not establish live consent, legal authorization, per-tenant access, current provider metadata or send permission. Keep outbound campaigns inactive until those independent gates pass.

Verified exact source baseline 3/32, revised 32/32, actual package test/lint/build pass with installed TS7.0.2, GraphQL request 6.1.0 and PQueue 8.1.1. The unchanged CRM API synthetic auth contract separately passes 3/3 using its mocked CRM dependency; this is not real API authorization or integration. The existing scheduled/manual enhanced CI workspace dispatcher invoked the actual package test (32/32) with stub workspace resolution; invocation depends on workspace selection and is not a required per-PR check. No dependency installation, frozen-lock reinstall, lockfile or workflow changes.

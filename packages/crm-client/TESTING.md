# CRM client offline producer contract

Run from the repository root:

```sh
pnpm --filter @nyra/crm-client test
pnpm --filter @nyra/crm-client lint
pnpm --filter @nyra/crm-client build
```

The tests compile the actual CRM-client TypeScript project and tracked MortgageLead schema to disposable JavaScript using the installed compiler before importing them. This preserves the root Node20 compatibility contract without a TS loader or stale dist imports. They exercise the actual client, installed GraphQL client constructor and PQueue with an inert GraphQL request method installed before client instantiation, and check field defaults, synthetic outgoing variables, legacy wrappers and typed direct suppression claims. No real CRM, credentials, contact records, transport or provider API runs.

## Consent and status scope

This producer is not a consent authority. New leads use existing false channel defaults, never grant positive SMS/email/call flags from generic or affirmative caller claims, and treat explicit negative, contradictory or malformed suppression signals conservatively. Updates write only explicit suppression booleans when applicable; they omit status, raw intake payload and consent/suppression/provenance fields on unrelated or unqualified affirmative updates. Legacy wrappers normalize once.

Only already emitted outbound boolean fields are used for suppression. The existing create status default remains unchanged; no new generated enum or live DNC/provenance field mapping is inferred, and no DNC date/reason is newly written. DNC/date/reason inputs are negative signals. Existing non-consent mapper defaults are unchanged; generic update preservation, raw intake merge and live schema/tenant/provenance qualification remain separate tasks.

Direct generic request/bulk update paths and the campaign/dispatch scheduler remain unchanged and unqualified. The dormant compliance preflight now rejects false/missing/malformed channel claims, contradictory suppression and unsupported outbound channels, and returns REQUIRES_APPROVAL even for exact positive strings (planning only). No caller or transport has been wired or activated.

The actual preflight source is emitted into a disposable test directory with no type qualification and its existing unresolved @nyra/domain-models import replaced only there by an inert seam. The package index does not export five imported compliance members (identical baseline/revised TS2305 errors); this change does not repair those exports, qualify actual quiet-hours helpers, or prove a working live integration. The tests exercise actual consumer decision logic and producer-generated false flags with fake data; the quiet-hours seam is a deterministic branch fixture only. No actual caller was found in the repo. None of this establishes live consent, legal authorization, per-tenant access, current provider metadata or send permission. Keep outbound campaigns inactive until those independent gates pass.

Verified exact source original producer baseline 3/32, initial correction 32/32. The initial native TypeScript import command fails on Node20.20.2 before tests (ERR_UNKNOWN_FILE_EXTENSION); the expanded compiled harness on the prior PR source runs 32/48 with 16 intended consumer/type failures, and revised 48/48 on official checksum-verified Node20.20.2 and Node24.24.0. Actual package test/lint/build pass with installed TS7.0.2, GraphQL request 6.1.0 and PQueue 8.1.1. The unchanged CRM API synthetic auth contract separately passed 3/3 during initial verification using its mocked CRM dependency. The existing scheduled/manual enhanced CI workspace dispatcher invoked the initial actual package test with stub workspace resolution; invocation depends on workspace selection and is not a required per-PR check. No dependency installation, frozen-lock reinstall, lockfile or workflow changes.

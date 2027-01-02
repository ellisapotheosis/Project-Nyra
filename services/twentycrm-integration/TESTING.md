# TwentyCRM integration offline retry tests

The default package test is an offline regression of the retry diagnostic boundary:

```sh
pnpm --filter @nyra/twentycrm-integration test
pnpm --filter @nyra/twentycrm-integration run test:retry
```

The test compiles the exact retry utility and its import graph using the installed TypeScript CLI with the service's strict node16/ES2020 settings. The CommonJS harness intentionally loads only a mock of the compiled logger; the actual Winston sinks, dotenv configuration, CRM and network never execute. No credentials or real contact records are required.

Test coverage is deliberately scoped: fixed diagnostic event plus bounded numerical metadata, no inspection/coercion of the provider error, logger failure does not disrupt retry, terminal error identity and retry decisions remain unchanged. This does **not** sanitize arbitrary logger callers or downstream terminal error handlers, qualify an outbound retry policy, or authorize a retry of an ambiguous external operation.

The prior package Jest default was not runnable on the exact repository configuration: its required tests/setup.ts is absent and no tracked tests directory existed. The legacy commands remain available explicitly as `test:jest`, `test:watch` and `test:coverage` for a separately qualified repair; do not treat them as passing. No dependency or lockfile change is included. The scheduled/manual enhanced CI workspace dispatcher invokes the package's default test when that workspace is selected; it is not a required per-PR check.

Verified offline with Node24.24.0 and installed TypeScript7.0.2; original source 4/14 passes, revised14/14; scoped strict compilation passes. Full service build/runtime, real CRM and provider failure behavior are not qualified.

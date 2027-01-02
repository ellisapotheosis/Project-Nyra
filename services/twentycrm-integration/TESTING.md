# TwentyCRM integration offline retry tests

The default package test is an offline regression of the retry diagnostic boundary:

```sh
pnpm --filter @nyra/twentycrm-integration test
pnpm --filter @nyra/twentycrm-integration run test:retry
```

The test compiles the exact retry utility and its import graph using the installed TypeScript CLI with the service's strict node16/ES2020 settings. The CommonJS harness uses an in-memory logger stub for retry tests and real Winston with in-memory transport subclasses and fabricated configuration for transport-error tests. Actual file/console transports, dotenv configuration, CRM and network never execute. No credentials or real contact records are required.

If compilation fails the test reports bounded TypeScript diagnostic codes and process categories, not raw compiler output or stack. To investigate in a clean local checkout using the installed compiler, run from this package directory:

```sh
pnpm exec tsc --ignoreConfig --noEmit --target ES2020 --module node16 --moduleResolution node16 --lib ES2020 --strict --esModuleInterop --skipLibCheck --forceConsistentCasingInFileNames --types node --rootDir src src/utils/retry.util.ts
```

Test coverage is deliberately scoped: fixed diagnostic event plus bounded numerical metadata, no inspection/coercion of the provider error, synchronous logger failure does not disrupt retry completion, actual requested wait sequence, terminal error identity and retry decisions unchanged. The shared logger handles observed transport error events with a once-per-process/module-instance fixed degradation notice (best effort, no recursive reporting or raw exception). This does **not** prove asynchronous sink delivery, cover constructor failures or sanitize arbitrary logger callers/downstream terminal errors, qualify an outbound retry policy, or authorize a retry of ambiguous external operations.

The prior package Jest default was not runnable on the exact repository configuration: its required tests/setup.ts is absent and no tracked tests directory existed. The legacy commands remain available explicitly as `test:jest`, `test:watch` and `test:coverage` for a separately qualified repair; do not treat them as passing. No dependency or lockfile change is included. The scheduled/manual enhanced CI workspace dispatcher invokes the package's default test when that workspace is selected; it is not a required per-PR check.

Verified offline with Node24.24.0, installed TypeScript7.0.2 and Winston3.19.0; original retry source 4/14 passes, first revision 14/14; expanded review suite prior PR head 15/17 passes after reproducing the unhandled transport error path. Revised 17/17; scoped strict compilation passes. Full service build/runtime, actual transport delivery, real CRM and provider failure behavior are not qualified.

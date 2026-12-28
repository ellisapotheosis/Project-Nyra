# Offline tests

Run from the repository root after a frozen workspace install:

```sh
pnpm --filter ratehunter-api run test
pnpm --filter ratehunter-api run typecheck
```

TypeScript 7 compiles the test and application sources into the ignored
`.test-build/` directory before Jest runs. Source maps retain TypeScript coverage
and the existing 90% coverage gate. The suite mocks Redis and Prisma client
boundaries; it never connects to a real database or sends real customer data.
For iterative work, rerun the test command after editing TypeScript sources.

This package currently contains configuration, logging, types and a Prisma
schema, but not the `src/server.ts` referenced by its start script. A green test
suite covers the current implementation, not a working public lead-capture API.

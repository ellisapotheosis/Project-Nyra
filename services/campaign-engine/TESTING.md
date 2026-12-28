# Offline JavaScript campaign tests

```sh
pnpm --filter @nyra/campaign-engine run test
```

The Jest entry point enables native ESM via Node's VM modules flag. The suite
keeps the existing 70% global coverage requirements. API tests use ephemeral
Supertest listeners, a fake job scheduler and synthetic contacts. Axios adapters
block outbound connections by default; adapter contract tests use in-memory
responses. No real n8n, Activepieces, SMS, email or CRM calls are permitted.

The Oracle Compose image currently builds the separate Python FastAPI
implementation. These tests cover the JavaScript package, including its stored
message/consent checks before scheduling when configured. They do not establish
production readiness, legally sufficient consent, live cancellation or delivery.
The Python integration requires its own tests and separate runtime qualification.

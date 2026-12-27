# Nyra Orchestrator (retained policy-gate prototype)

**Status: historical prototype; not included in the canonical two-host AIO stack. Do not expose this service or enable real borrower traffic.**

The repository retains a standalone policy classification helper and a separate FastAPI app with lead-processing, compliance, escalation and audit routes. The helper's unit tests do not prove the live endpoints invoke it or enforce authentication, tenant isolation, consent, quiet hours, or authorized delivery. The current Python application imports no graph driver; an unused legacy Neo4j pin is no longer a hard dependency. Validate a future graph integration independently rather than starting a graph database for this prototype.

Use the [canonical AIO runbook](../../infra/hosts/worker-rtx5090-aio/APOTHEOSIS.md) for infrastructure. No real borrower records, credentials, or provider calls are necessary for these checks.

## Offline compatibility checks

In an isolated Python environment:

```bash
python -m pip install --only-binary=:all: -r requirements.txt
python -m pip check
python -m pytest -q tests
```

The tests cover the standalone classification helper and route metadata only. They do not start the service or claim that its endpoints are safe to deploy.

The unused python-jose dependency was removed because [GHSA-3qf3-8w2g-rqmx](https://github.com/advisories/GHSA-3qf3-8w2g-rqmx) has no patched release. The previous documentation and dependency manifest remain in `docs/archive/repo-history/20261225-retained-python-services`.

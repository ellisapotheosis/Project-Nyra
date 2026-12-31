# Campaign Engine (retained FastAPI service)

**Status: historical implementation; not included in the canonical two-host AIO stack. Do not expose this service or start it as a production borrower-facing endpoint.**

The current Python service registers campaign trigger/pause/resume, status, template and message-send routes. Contrary to the old README, its implementation can also call Twilio and SendGrid directly. Authentication, tenant isolation, affirmative consent, quiet hours, duplicate/retry behavior and data handling must be independently verified before any real campaign or outreach. The repository's newer broker and lead-intake paths intentionally remain disabled until their private backend is qualified.

Use the [canonical AIO runbook](../../infra/hosts/worker-rtx5090-aio/APOTHEOSIS.md) for deployment. No provider credentials or production communications are needed for these dependency checks.

## Offline compatibility checks

In an isolated Python environment:

```bash
python -m pip install --only-binary=:all: -r requirements.txt
python -m pip check
python -m pytest -q tests
```

The tests examine route registration without starting the application, connecting to databases, sending messages, or calling providers. They are not an authentication or campaign acceptance test.

The unused python-jose dependency was removed because [GHSA-3qf3-8w2g-rqmx](https://github.com/advisories/GHSA-3qf3-8w2g-rqmx) has no patched release. The earlier documentation, dependency manifest and obsolete test are preserved in `docs/archive/repo-history/20261225-retained-python-services`.


### JavaScript scheduler dispatch safety boundary

Enrollment and each scheduled/retry dispatch require enabled DNC and consent checks.
Any negative status or contradictory consent flag blocks the send; a suppressed
step is skipped without a provider request or automatic retry. A missing contact
is denied. The repository CRM and domain consent schemas enumerate UNKNOWN,
OPTED_IN, OPTED_OUT and DO_NOT_CONTACT; only OPTED_IN is affirmative when a
status is supplied. Unverified aliases remain denied. Paused/stopped
executions cannot dispatch from queued callbacks.

The current JavaScript scheduler still receives a contact snapshot, not a
fresh authoritative consent record. This check is defense in depth, not
permission to activate live messaging. Keep dispatch disabled until a tenant-scoped
authoritative consent/suppression lookup, cancellation/replay behavior, and the
provider boundary are qualified. Re-read consent immediately before each send;
if lookup is unavailable or the identity is uncertain, deny dispatch.

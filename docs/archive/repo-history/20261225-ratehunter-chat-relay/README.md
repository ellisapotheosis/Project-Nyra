# Archived unverified public borrower chat relay

These text files preserve the exact prior source for reference and rollback
review, not deployment. They contained no actual credentials. Do not restore
the old public relay or browser URL overrides: the handler accepted arbitrary
message bodies and caller-provided tenant identity, could send without a
configured private API key, and had no redirect or request size boundary.

The active endpoint intentionally returns HTTP 503 without reading any payload,
and a future mount of the widget directs visitors to Ellis. No production
customer chat or upstream model request was exercised during the audit.

Before implementing a replacement, verify the intended private OpenClaw/LiteLLM
backend and immutable zero-cost routing; require authenticated tenant identity,
bounded and validated requests, no public browser override, no redirect
following, abuse/rate limits, explicit data handling and synthetic offline and
worker-unavailable tests. Enable public intake only after successful isolated
acceptance and approval of the deployed private backend.

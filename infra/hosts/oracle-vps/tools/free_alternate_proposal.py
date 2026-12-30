"""Offline-only exact OpenRouter candidate contract; not wired into LiteLLM or a server.

The owner chooses one immutable candidate before instantiating this trial.
The worker cannot choose provider, prompt, endpoint, credentials or fallback.
A process is one attempt; actual use requires the separate owner lease,
fixed private relay, and account authorization described in the runbook.
"""
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from threading import Lock
from free_guard import ATTESTATION, Denied, FIXTURE, LIMIT, MAX_PRICE, zero, zero_pricing, validate_fixture

CATALOG_PATH = "/api/v1/models?limit=1000"
POST_PATH = "/api/v1/chat/completions"

@dataclass(frozen=True)
class Candidate:
    model: str
    tag: str

    @property
    def endpoint_path(self):
        return f"/api/v1/models/{self.model}/endpoints"

CANDIDATES = (
    Candidate("z-ai/glm-5.3:free", "decart/fp4"),
    Candidate("particle-ai/particle-1:free", "particle-ai/fp8"),
    Candidate("recursive/flint-v1.1:free", "recursive/bf16"),
)

def select_candidate(model, tag):
    """Exact offline owner selection only; never called with client inputs."""
    if type(model) is not str or type(tag) is not str:
        raise Denied("invalid candidate selection")
    for candidate in CANDIDATES:
        if (model, tag) == (candidate.model, candidate.tag):
            return candidate
    raise Denied("candidate not in reviewed allowlist")

def data(api, path, expected):
    raw = api("GET", path)
    if type(raw) is not dict or type(raw.get("data")) is not expected:
        raise Denied("malformed qualification response")
    return raw["data"]

def finite_decimal(value):
    if type(value) not in (int, float, str):
        raise Denied("invalid account amount")
    try:
        result = Decimal(str(value))
    except InvalidOperation:
        raise Denied("invalid account amount") from None
    if not result.is_finite():
        raise Denied("invalid account amount")
    return result

def qualify(api, candidate):
    # Revalidate pinned server-side identity; never use request-provided path.
    candidate = select_candidate(candidate.model, candidate.tag)
    account = data(api, "/api/v1/key", dict)
    quota = account.get("free_model_daily_requests")
    if (account.get("is_free_tier") is not True or account.get("is_management_key") is not False
            or not zero(account.get("byok_usage")) or type(quota) is not dict
            or type(quota.get("remaining")) is not int or quota["remaining"] <= 0):
        raise Denied("account or remaining free quota unavailable")
    # A standard key unable to read credits remains unqualified. Zero purchased
    # credits alone cannot prove a non-negative balance: the previous pilot
    # observed negative historical balance and a refusal. Require both fields.
    credits = data(api, "/api/v1/credits", dict)
    total = finite_decimal(credits.get("total_credits"))
    usage = finite_decimal(credits.get("total_usage"))
    if total != 0 or usage < 0 or usage > total:
        raise Denied("account credit state not qualified")
    catalog = data(api, CATALOG_PATH, list)
    if any(type(row) is not dict for row in catalog):
        raise Denied("malformed catalog")
    rows = [row for row in catalog if row.get("id") == candidate.model]
    # Case variants of the literal must not hide ambiguous matches.
    variants = [row for row in catalog if type(row.get("id")) is str
                and row["id"].casefold() == candidate.model.casefold()]
    if len(rows) != 1 or len(variants) != 1 or not zero_pricing(rows[0].get("pricing")):
        raise Denied("catalog absent, ambiguous, or priced")
    record = data(api, candidate.endpoint_path, dict)
    endpoints = record.get("endpoints")
    if record.get("id") != candidate.model or type(endpoints) is not list:
        raise Denied("endpoint model mismatch")
    if any(type(row) is not dict or type(row.get("tag")) is not str for row in endpoints):
        raise Denied("malformed endpoint registry")
    tag = candidate.tag.casefold()
    matches = [row for row in endpoints if row["tag"].casefold() == tag
               or row["tag"].casefold().startswith(tag + "/")]
    if len(matches) != 1:
        raise Denied("endpoint absent or ambiguous")
    row = matches[0]
    params = row.get("supported_parameters")
    if (row["tag"] != candidate.tag or row.get("model_id") != candidate.model
            or not zero_pricing(row.get("pricing")) or type(params) is not list
            or "max_tokens" not in params):
        raise Denied("endpoint unqualified")

class Trial:
    """Pure injected-transport prototype; no actual networking implementation."""
    def __init__(self, api, candidate, attestation, *, external_owner_lease=False):
        if type(candidate) is not Candidate:
            raise Denied("invalid candidate")
        self._candidate = select_candidate(candidate.model, candidate.tag)
        self._api = api
        self._enabled = attestation == ATTESTATION and external_owner_lease is True
        self._used = False
        self._lock = Lock()

    @property
    def candidate(self):
        return self._candidate

    def complete(self, body):
        # Existing exact synthetic fixture validator; harmless invalid requests
        # fail before qualification or consumption. No arbitrary worker text.
        validate_fixture(body, self._candidate.model)
        with self._lock:
            if not self._enabled or self._used:
                raise Denied("owner authorization absent or trial consumed")
            self._used = True
        c = self._candidate
        qualify(self._api, c)
        payload = {
            "model": c.model, "messages": [{"role": "user", "content": FIXTURE}],
            "max_tokens": body.get("max_tokens", LIMIT), "temperature": 0,
            "stream": False, "service_tier": "default",
            "provider": {"only": [c.tag], "order": [c.tag],
                         "allow_fallbacks": False, "require_parameters": True,
                         "max_price": dict(MAX_PRICE)},
            "usage": {"include": True},
        }
        response = self._api("POST", POST_PATH, payload)
        if type(response) is not dict or response.get("model") != c.model:
            raise Denied("response model mismatch")
        usage = response.get("usage")
        if type(usage) is not dict or not zero(usage.get("cost")) or usage.get("is_byok") is not False:
            raise Denied("response zero-cost evidence missing")
        choices = response.get("choices")
        if type(choices) is not list or len(choices) != 1 or type(choices[0]) is not dict:
            raise Denied("invalid completion")
        choice = choices[0]
        message = choice.get("message")
        if (type(message) is not dict or message.get("role") != "assistant"
                or message.get("tool_calls") or message.get("function_call")
                or type(message.get("content")) is not str
                or choice.get("finish_reason") not in ("stop", "length")):
            raise Denied("unexpected model action or completion")
        # No logging, metadata persistence, vendor headers or transcript.
        # Endpoint identity is a preflight/request restriction, NOT a claim of
        # independently observed provider receipt. Record that separately.
        return {"model": c.model, "choices": [{"index": 0, "message": {
            "role": "assistant", "content": message["content"]},
            "finish_reason": choice["finish_reason"]}],
            "usage": {k: v for k, v in usage.items() if k in {
                "prompt_tokens", "completion_tokens", "total_tokens"} and type(v) is int and v >= 0}}

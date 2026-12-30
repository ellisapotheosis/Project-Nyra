"""Offline, source-only legacy migration policy contract; no gateway hooks or I/O.

All inputs (role, model lineage, consent, backend availability) represent verified
server facts, never model/client-supplied identity or declarations. The fixture
cannot activate routes, change production configuration, or prove runtime safety.
"""
from dataclasses import dataclass
from typing import Mapping


class MigrationDenied(ValueError):
    pass


@dataclass(frozen=True)
class Route:
    purpose: str
    lane: str
    legacy_alias: str
    target: str | None


ROUTES = (
    Route("general private", "local", "nyra-general", "nyra-local"),
    Route("reasoning private", "local", "nyra-reasoning", "nyra-local"),
    Route("coding private", "local", "nyra-coding", "nyra-local"),
    Route("fast private", "local", "nyra-fast", "local-glimmer"),
    Route("consent-bound memory extraction", "memory", "nyra-memory", "nyra-local"),
    Route("existing collection embedding", "legacy-embedding", "nyra-embedding", None),
    Route("generic cloud auto", "disabled", "omniroute-free", None),
    Route("generic cloud auto", "disabled", "omniroute-fast", None),
    Route("generic cloud auto", "disabled", "omniroute-coding", None),
    Route("direct external", "disabled", "openrouter-nemotron", None),
    Route("direct external", "disabled", "openrouter-minimax", None),
)
_BY_ALIAS = {r.legacy_alias: r for r in ROUTES}
_GRANTS = {
    "fixture-development": frozenset({"nyra-general", "nyra-reasoning", "nyra-coding", "nyra-fast"}),
    "fixture-mem0": frozenset({"nyra-memory", "nyra-embedding"}),
    "fixture-openmemory": frozenset({"nyra-memory", "nyra-embedding"}),
}
# These are intentionally synthetic service identities. Actual keys are not
# issued until consumers' effective calls and authorization are verified.
_STANDARD_REQUEST = {"model", "messages", "max_tokens", "stream", "temperature"}
_EMBED_REQUEST = {"model", "input", "encoding_format"}


@dataclass(frozen=True)
class VerifiedContext:
    service: str
    private: bool
    local_available: bool
    memory_authority_verified: bool
    same_embedding_identity_verified: bool
    preserved_legacy_embedding_available: bool


def _text(value) -> bool:
    if type(value) is not str or not value.strip():
        return False
    try:
        value.encode("utf-8", "strict")
    except UnicodeError:
        return False
    return True


def _chat_payload(request: Mapping) -> bool:
    messages = request.get("messages")
    if type(messages) is not list or not messages:
        return False
    if any(type(m) is not dict or set(m) != {"role", "content"}
           or type(m["role"]) is not str or m["role"] not in {"system", "user", "assistant"}
           or not _text(m["content"]) for m in messages):
        return False
    if "max_tokens" in request and (type(request["max_tokens"]) is not int or request["max_tokens"] <= 0):
        return False
    if "stream" in request and type(request["stream"]) is not bool:
        return False
    if "temperature" in request and (type(request["temperature"]) not in (int, float)
                                      or not 0 <= request["temperature"] <= 2):
        return False
    return True


def _embedding_payload(request: Mapping) -> bool:
    value = request.get("input")
    texts = [value] if type(value) is str else value
    return (type(texts) is list and bool(texts) and all(_text(t) for t in texts)
            and ("encoding_format" not in request or request["encoding_format"] == "float"))


def select_candidate(ctx: VerifiedContext, route: str, request: Mapping) -> str:
    """Return an exact local logical target for a synthetic dry-run.

    No retry/fallback, generic/paid/free cloud route, wildcard or request override.
    Existing embedding identity is never mapped to the new BGE candidate by
    dimensions alone. "preserved-legacy-embedding" is a placeholder, not a
    currently proven backend, and only selected with all identity gates true.
    """
    if (type(ctx) is not VerifiedContext
            or not isinstance(ctx.service, str)
            or any(type(v) is not bool for v in (
                ctx.private, ctx.local_available, ctx.memory_authority_verified,
                ctx.same_embedding_identity_verified, ctx.preserved_legacy_embedding_available))
            or ctx.private is not True
            or type(route) is not str
            or not isinstance(request, Mapping)):
        raise MigrationDenied("Route denied")
    alias = request.get("model")
    if not isinstance(alias, str) or alias not in _GRANTS.get(ctx.service, ()):
        raise MigrationDenied("Route denied")
    entry = _BY_ALIAS.get(alias)
    if entry is None or entry.lane not in {"local", "memory", "legacy-embedding"}:
        raise MigrationDenied("Route denied")
    if entry.lane == "legacy-embedding":
        if (route != "/v1/embeddings" or not {"model", "input"} <= set(request) <= _EMBED_REQUEST
                or not _embedding_payload(request)
                or not ctx.memory_authority_verified
                or not ctx.same_embedding_identity_verified
                or not ctx.preserved_legacy_embedding_available):
            raise MigrationDenied("Route denied")
        return "preserved-legacy-embedding"
    if (route != "/v1/chat/completions" or not {"model", "messages"} <= set(request) <= _STANDARD_REQUEST
            or not _chat_payload(request)
            or not ctx.local_available
            or (entry.lane == "memory" and not ctx.memory_authority_verified)
            or entry.target is None):
        raise MigrationDenied("Route denied")
    return entry.target


def validate_candidate_settings(settings: Mapping) -> None:
    """Reject any declaration not matching the legacy migration dry-run contract."""
    expected = {
        "fallbacks": [], "default_fallbacks": [], "context_window_fallbacks": [],
        "content_policy_fallbacks": [], "num_retries": 0, "max_fallbacks": 0,
        "store_model_in_db": False, "provider_credentials": [],
        "external_routes": [], "wildcard_routes": [], "direct_mcp_bypass": False,
        "publish_host": "127.0.0.1", "unrestricted_keys": 0,
    }
    if not isinstance(settings, Mapping) or set(settings) != set(expected):
        raise MigrationDenied("Settings denied")
    for key, value in expected.items():
        if type(settings[key]) is not type(value) or settings[key] != value:
            raise MigrationDenied("Settings denied")

"""Pure synthetic pilot contract for the existing Mem0 policy boundary.

No HTTP handlers, credentials, I/O, store writes, model calls or deployment
hooks. Not an authentication system. The caller MUST supply a scope and current
authority from a verified server-side identity/consent ledger, never model
input or vector payload. The authoritative deletion ledger must remain current
across vector restores; no ledger means no recall.
"""
from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from typing import Mapping, Iterable
from urllib.parse import urlsplit
import json
import re


class PolicyError(ValueError):
    """Generic denial; never includes content or credentials."""


@dataclass(frozen=True)
class Scope:
    tenant: str
    user: str
    purpose: str
    role: str


@dataclass(frozen=True)
class Candidate:
    tenant: str
    user: str
    purpose: str
    key: str
    value: str
    origin: str
    proposed_at: datetime
    expires_at: datetime
    revision: str
    approved_at: datetime | None = None


@dataclass(frozen=True)
class Authority:
    """Current trusted state, NOT a vector payload or restorable vector cache."""

    scope: Scope
    consent: bool
    active: Mapping[str, str]
    tombstones: frozenset[str]
    generations: Mapping[str, int]


_ALLOWED = {"theme": frozenset({"dark", "light"}), "reply-length": frozenset({"brief", "detailed"})}
_ORIGIN = "synthetic-fixture"
_PURPOSE = "assistant-preference"
_TTL = timedelta(days=7)
_ID = re.compile(r"fixture-[a-z0-9-]{1,48}\Z")
_REVISION = re.compile(r"[a-f0-9]{64}\Z")
_WRITER = "fixture-existing-policy-writer"


def _utc(value: datetime) -> datetime:
    if not isinstance(value, datetime) or value.tzinfo is None or value.utcoffset() is None:
        raise PolicyError("UTC timestamp required")
    return value.astimezone(timezone.utc)


def _valid_scope(scope: Scope) -> bool:
    return (
        isinstance(scope, Scope)
        and isinstance(scope.tenant, str) and isinstance(scope.user, str)
        and bool(_ID.fullmatch(scope.tenant)) and bool(_ID.fullmatch(scope.user))
        and isinstance(scope.purpose, str) and scope.purpose == _PURPOSE
        and isinstance(scope.role, str) and scope.role in {"agent", "owner"}
    )


def _same_scope(scope: Scope, record: Candidate | Scope) -> bool:
    return (scope.tenant, scope.user, scope.purpose) == (record.tenant, record.user, record.purpose)


def _valid_value(key: object, value: object) -> bool:
    return isinstance(key, str) and isinstance(value, str) and value in _ALLOWED.get(key, ())


def _revision(record: Candidate) -> str:
    values = [
        record.tenant, record.user, record.purpose, record.key, record.value,
        record.origin, _utc(record.proposed_at).isoformat(), _utc(record.expires_at).isoformat(),
    ]
    return sha256(json.dumps(values, separators=(",", ":")).encode()).hexdigest()


def _valid_record(record: Candidate) -> bool:
    try:
        return (
            isinstance(record, Candidate)
            and _valid_scope(Scope(record.tenant, record.user, record.purpose, "agent"))
            and _valid_value(record.key, record.value)
            and record.origin == _ORIGIN
            and _utc(record.expires_at) == _utc(record.proposed_at) + _TTL
            and record.revision == _revision(record)
            and (record.approved_at is None or _utc(record.proposed_at) <= _utc(record.approved_at) < _utc(record.expires_at))
        )
    except (PolicyError, TypeError, AttributeError, OverflowError):
        return False


def propose(scope: Scope, payload: Mapping, *, now: datetime) -> Candidate:
    """Only approved structured preference fields; no arbitrary transcript."""
    if not _valid_scope(scope) or not isinstance(payload, Mapping) or set(payload) != {"key", "value"}:
        raise PolicyError("Candidate denied")
    key, value = payload["key"], payload["value"]
    if not _valid_value(key, value):
        raise PolicyError("Candidate denied")
    timestamp = _utc(now)
    record = Candidate(scope.tenant, scope.user, scope.purpose, key, value, _ORIGIN, timestamp, timestamp + _TTL, "")
    return replace(record, revision=_revision(record))


def approve(scope: Scope, record: Candidate, *, consent: bool, now: datetime) -> Candidate:
    """Produce an approved value; persistence remains the existing writer's job."""
    timestamp = _utc(now)
    if (
        not _valid_scope(scope) or scope.role != "owner" or consent is not True
        or not _valid_record(record) or not _same_scope(scope, record)
        or record.approved_at is not None or not record.proposed_at <= timestamp < record.expires_at
    ):
        raise PolicyError("Approval denied")
    return replace(record, approved_at=timestamp)


@dataclass(frozen=True)
class WriterContext:
    """Synthetic stand-in for an independently authenticated existing writer.

    Never construct this from an agent/model request. This contract is not
    a credential or actual authorization service.
    """
    writer_id: str
    scope: Scope


def _valid_revision(value: object) -> bool:
    return isinstance(value, str) and bool(_REVISION.fullmatch(value))


def _valid_generation(value: object) -> bool:
    return type(value) is int and value >= 0


def _valid_authority(authority: object) -> bool:
    return (
        isinstance(authority, Authority)
        and _valid_scope(authority.scope) and authority.scope.role == "owner"
        and type(authority.consent) is bool
        and isinstance(authority.active, Mapping)
        and all(isinstance(k, str) and k in _ALLOWED and _valid_revision(v)
                for k, v in authority.active.items())
        and isinstance(authority.tombstones, frozenset)
        and all(_valid_revision(revision) for revision in authority.tombstones)
        and isinstance(authority.generations, Mapping)
        and set(authority.generations) == set(_ALLOWED)
        and all(_valid_generation(value) for value in authority.generations.values())
    )


def _require_writer(writer: WriterContext, owner: Scope, authority: Authority) -> None:
    if (
        not isinstance(writer, WriterContext) or writer.writer_id != _WRITER
        or not _valid_scope(owner) or owner.role != "owner"
        or not _valid_scope(writer.scope) or writer.scope != owner
        or not _valid_authority(authority) or not _same_scope(owner, authority.scope)
    ):
        raise PolicyError("Writer transition denied")


def transition_candidate(
    writer: WriterContext, owner: Scope, record: Candidate,
    authority: Authority, *, expected_current_revision: str | None,
    expected_generation: int, now: datetime,
) -> tuple[Authority, Candidate | None]:
    """Return a synthetic next authority and approved record, or no duplicate write.

    The owner and writer must both be independently resolved by a real
    server. The expected revision and key generation must be captured together
    in the trusted owner decision, not refreshed at execution time or taken
    from an agent. The caller must later compare and commit the state, generation
    and event atomically in the existing authority; this pure function itself
    never persists a record.
    """
    _require_writer(writer, owner, authority)
    approved = approve(owner, record, consent=authority.consent, now=now)
    if not _valid_generation(expected_generation) or approved.revision in authority.tombstones:
        raise PolicyError("Writer transition denied")
    previous = authority.active.get(approved.key)
    if previous == approved.revision:
        return authority, None
    # A revision alone cannot distinguish never-written from deleted. The
    # monotonic per-key generation prevents absent -> present -> absent replay.
    if (expected_current_revision != previous
            or expected_generation != authority.generations[approved.key]):
        raise PolicyError("Writer transition denied")
    active = dict(authority.active)
    active[approved.key] = approved.revision
    tombstones = authority.tombstones | ({previous} if previous is not None else set())
    generations = dict(authority.generations)
    generations[approved.key] += 1
    return replace(authority, active=active, tombstones=frozenset(tombstones),
                   generations=generations), approved


def forget_preference(
    writer: WriterContext, owner: Scope, authority: Authority, key: str,
    *, expected_current_revision: str | None, expected_generation: int,
) -> Authority:
    """Synthetic deletion transition; keep tombstones outside the vector index."""
    _require_writer(writer, owner, authority)
    if not isinstance(key, str) or key not in _ALLOWED:
        raise PolicyError("Writer transition denied")
    active = dict(authority.active)
    previous = active.get(key)
    if (not _valid_generation(expected_generation)
            or expected_current_revision != previous
            or expected_generation != authority.generations[key]):
        raise PolicyError("Writer transition denied")
    active.pop(key, None)
    tombstones = authority.tombstones | ({previous} if previous is not None else set())
    # Even an already-absent deletion invalidates pending approvals for that key.
    generations = dict(authority.generations)
    generations[key] += 1
    return replace(authority, active=active, tombstones=frozenset(tombstones),
                   generations=generations)


def revoke_consent(writer: WriterContext, owner: Scope, authority: Authority) -> Authority:
    """Synthetic opt-out; no retained active preferences or automatic re-consent."""
    _require_writer(writer, owner, authority)
    return replace(
        authority, consent=False, active={},
        tombstones=authority.tombstones | frozenset(authority.active.values()),
        generations={key: value + 1 for key, value in authority.generations.items()},
    )


def recall(scope: Scope, records: Iterable[Candidate], authority: Authority | None, *, now: datetime) -> list[Candidate]:
    """Post-filter results even if a backend ignores requested tenant filters."""
    timestamp = _utc(now)
    if (
        not _valid_scope(scope) or not _valid_authority(authority)
        or not _same_scope(scope, authority.scope) or authority.consent is not True
    ):
        return []
    try:
        iterator = iter(records)
    except TypeError:
        return []
    result = []
    seen = set()
    for record in iterator:
        if (
            not _valid_record(record) or not _same_scope(scope, record)
            or record.approved_at is None or not record.approved_at <= timestamp < record.expires_at
            or authority.active.get(record.key) != record.revision
            or record.revision in authority.tombstones or record.revision in seen
        ):
            continue
        result.append(record)
        seen.add(record.revision)
    return result


@dataclass(frozen=True)
class EmbeddingIdentity:
    model: str
    model_digest: str
    preprocessing_digest: str
    dimensions: int


def _loopback_v1(value: str) -> bool:
    try:
        url = urlsplit(value)
        return (
            url.scheme == "http" and url.hostname in {"127.0.0.1", "::1"}
            and url.port is not None and 1 <= url.port <= 65535 and not url.username and not url.password
            and url.path == "/v1" and not url.query and not url.fragment
            and value == f"http://{'[' + url.hostname + ']' if ':' in url.hostname else url.hostname}:{url.port}/v1"
        )
    except (ValueError, TypeError):
        return False


def validate_pilot_route(settings: Mapping[str, str], expected: EmbeddingIdentity, observed: EmbeddingIdentity) -> None:
    """Check a sanitized declaration only. Does not prove runtime/egress/config.

    expected/observed identities require independent owner verification of actual
    model weights and preprocessing before live use. Matching dimensions alone
    is insufficient. No default or ambient provider configuration accepted.
    """
    if type(expected) is not EmbeddingIdentity or type(observed) is not EmbeddingIdentity or expected != observed:
        raise PolicyError("Embedding identity mismatch")
    if (
        not isinstance(expected.model, str) or not expected.model
        or not isinstance(expected.model_digest, str) or not re.fullmatch("[a-f0-9]{64}", expected.model_digest)
        or not isinstance(expected.preprocessing_digest, str) or not re.fullmatch("[a-f0-9]{64}", expected.preprocessing_digest)
        or type(expected.dimensions) is not int or type(observed.dimensions) is not int or expected.dimensions <= 0
    ):
        raise PolicyError("Embedding identity invalid")
    required = {
        "MEM0_LLM_BASE_URL", "MEM0_EMBEDDER_BASE_URL", "MEM0_LLM_MODEL", "MEM0_EMBEDDER_MODEL",
        "MEM0_EMBEDDING_DIMS", "MEM0_PILOT_COLLECTION", "MEM0_TELEMETRY", "MEM0_GRAPH_ADAPTER_ENABLED",
    }
    if not isinstance(settings, Mapping) or set(settings) != required:
        raise PolicyError("Explicit isolated settings required")
    if (
        not _loopback_v1(settings["MEM0_LLM_BASE_URL"])
        or not _loopback_v1(settings["MEM0_EMBEDDER_BASE_URL"])
        or settings["MEM0_LLM_MODEL"] != "nyra-local"
        or settings["MEM0_EMBEDDER_MODEL"] != expected.model
        or settings["MEM0_EMBEDDING_DIMS"] != str(expected.dimensions)
        or settings["MEM0_PILOT_COLLECTION"] != "nyra-synthetic-preferences-v1"
        or settings["MEM0_TELEMETRY"] != "false"
        or settings["MEM0_GRAPH_ADAPTER_ENABLED"] != "false"
    ):
        raise PolicyError("Unsafe pilot declaration")

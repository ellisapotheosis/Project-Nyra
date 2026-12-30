"""Disposable synthetic SQLite authority adapter, not an operational service.

No HTTP, authentication service, Mem0/Qdrant writes or provider calls. The
fixture-only identities, owner consent, event ID and expected revision/epoch
MUST be supplied by an independently trusted server boundary. Never expose
these methods to model/agent payloads. SQLite owns only authorization state
and event fingerprints; vector data is not authoritative and is never stored
or restored here. This adapter is not wired into the legacy API.
"""
from contextlib import contextmanager
from datetime import datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import sqlite3
import stat

from pilot_policy import (
    Authority, Scope, WriterContext, PolicyError, _ALLOWED, _require_writer,
    _valid_authority, _valid_generation, _valid_record, _valid_revision,
    _valid_scope, _same_scope, _utc,
    transition_candidate, forget_preference, revoke_consent, recall,
)

_FILENAME = "nyra-synthetic-authority-v1.sqlite3"
_APPLICATION_ID = 0x4E595241  # NYRA
_EVENT_ID = re.compile(r"fixture-event-[a-z0-9-]{1,40}\Z")
_SCHEMA = """
BEGIN IMMEDIATE;
PRAGMA application_id = 1314476609;
PRAGMA user_version = 1;
CREATE TABLE authorities (
  tenant TEXT NOT NULL, user TEXT NOT NULL, purpose TEXT NOT NULL,
  consent INTEGER NOT NULL CHECK (consent IN (0, 1)),
  active TEXT NOT NULL, tombstones TEXT NOT NULL, generations TEXT NOT NULL,
  PRIMARY KEY (tenant, user, purpose)
);
CREATE TABLE events (
  event_id TEXT PRIMARY KEY NOT NULL, fingerprint TEXT NOT NULL,
  tenant TEXT NOT NULL, user TEXT NOT NULL, purpose TEXT NOT NULL,
  operation TEXT NOT NULL, decision TEXT NOT NULL, committed_at TEXT NOT NULL,
  FOREIGN KEY (tenant, user, purpose) REFERENCES authorities (tenant, user, purpose)
);
COMMIT;
"""


def _scope_tuple(scope):
    return (scope.tenant, scope.user, scope.purpose)


def _serialize(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"))


def _empty(owner, consent):
    return Authority(owner, consent, {}, frozenset(), {key: 0 for key in _ALLOWED})


def _validate_writer(writer, owner):
    # Validate the separately supplied fixture context before accessing the DB,
    # even on a duplicate event or the initial scope bootstrap.
    _require_writer(writer, owner, _empty(owner, True))


def _validate_expected(revision, generation):
    if ((revision is not None and not _valid_revision(revision))
            or not _valid_generation(generation)):
        raise PolicyError("Ledger transition denied")


class FixtureLedger:
    def __init__(self, path: Path, *, create: bool):
        """Caller supplies an existing owner-only disposable directory.

        Never default to a working directory, existing production DB, or a
        symlink. Creation is exclusive; reopening requires our format marker.
        """
        self._db = None
        try:
            path = Path(path)
            if type(create) is not bool or path.name != _FILENAME or path.is_symlink():
                raise PolicyError("Fixture ledger denied")
            parent = path.parent
            if parent.is_symlink() or parent.resolve() != parent.absolute():
                raise PolicyError("Fixture ledger denied")
            parent_stat = parent.stat()
            if (not stat.S_ISDIR(parent_stat.st_mode)
                    or parent_stat.st_uid != os.getuid()
                    or stat.S_IMODE(parent_stat.st_mode) & 0o077):
                raise PolicyError("Fixture ledger denied")
            if create:
                fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
                os.close(fd)
            file_stat = path.lstat()
            if (not stat.S_ISREG(file_stat.st_mode) or file_stat.st_uid != os.getuid()
                    or stat.S_IMODE(file_stat.st_mode) & 0o077 or file_stat.st_nlink != 1):
                raise PolicyError("Fixture ledger denied")
            self._db = sqlite3.connect(path.as_uri() + "?mode=rw", uri=True, isolation_level=None)
            self._db.execute("PRAGMA foreign_keys=ON")
            self._db.execute("PRAGMA trusted_schema=OFF")
            if create:
                self._db.executescript(_SCHEMA)
            if (self._db.execute("PRAGMA application_id").fetchone()[0] != _APPLICATION_ID
                    or self._db.execute("PRAGMA user_version").fetchone()[0] != 1):
                raise PolicyError("Fixture ledger denied")
        except (OSError, sqlite3.Error, TypeError, ValueError, AttributeError):
            self.close()
            raise PolicyError("Fixture ledger denied") from None

    def close(self):
        if self._db is not None:
            self._db.close()
            self._db = None

    @contextmanager
    def _transaction(self):
        if self._db is None:
            raise PolicyError("Fixture ledger unavailable")
        try:
            self._db.execute("BEGIN IMMEDIATE")
            try:
                yield
                self._db.execute("COMMIT")
            except BaseException:
                self._db.execute("ROLLBACK")
                raise
        except (sqlite3.Error, TypeError, ValueError, AttributeError):
            raise PolicyError("Ledger transition denied") from None

    def _load(self, scope):
        if not _valid_scope(scope) or self._db is None:
            raise PolicyError("Fixture authority unavailable")
        row = self._db.execute(
            "SELECT consent,active,tombstones,generations FROM authorities "
            "WHERE tenant=? AND user=? AND purpose=?", _scope_tuple(scope),
        ).fetchone()
        if row is None or row[0] not in (0, 1):
            raise PolicyError("Fixture authority unavailable")
        owner = Scope(scope.tenant, scope.user, scope.purpose, "owner")
        try:
            active = json.loads(row[1])
            tombstones = json.loads(row[2])
            generations = json.loads(row[3])
            if not isinstance(tombstones, list):
                raise PolicyError("Fixture authority unavailable")
            state = Authority(owner, bool(row[0]), active, frozenset(tombstones), generations)
            if not _valid_authority(state):
                raise PolicyError("Fixture authority unavailable")
            return state
        except (TypeError, ValueError):
            raise PolicyError("Fixture authority unavailable") from None

    def _save(self, state):
        if not _valid_authority(state):
            raise PolicyError("Ledger transition denied")
        updated = self._db.execute(
            "UPDATE authorities SET consent=?,active=?,tombstones=?,generations=? "
            "WHERE tenant=? AND user=? AND purpose=?",
            (int(state.consent), _serialize(dict(state.active)),
             _serialize(sorted(state.tombstones)), _serialize(dict(state.generations)),
             *_scope_tuple(state.scope)),
        )
        if updated.rowcount != 1:
            raise PolicyError("Ledger transition denied")

    def initialize_scope(self, writer, owner, *, consent):
        """Explicit trusted synthetic scope bootstrap, never re-enable consent."""
        _validate_writer(writer, owner)
        if consent is not True:
            raise PolicyError("Ledger transition denied")
        state = _empty(owner, True)
        with self._transaction():
            self._db.execute(
                "INSERT INTO authorities VALUES (?,?,?,?,?,?,?)",
                (*_scope_tuple(owner), 1, _serialize({}), _serialize([]),
                 _serialize(dict(state.generations))),
            )

    def review_state(self, writer, owner, key):
        """Capture current revision and generation in trusted owner decision."""
        _validate_writer(writer, owner)
        if not isinstance(key, str) or key not in _ALLOWED:
            raise PolicyError("Ledger transition denied")
        try:
            state = self._load(owner)
            if not state.consent:
                raise PolicyError("Ledger transition denied")
            return state.active.get(key), state.generations[key]
        except sqlite3.Error:
            raise PolicyError("Ledger transition denied") from None

    def _apply(self, writer, owner, event_id, operation, decision, transition, duplicate):
        _validate_writer(writer, owner)
        if not isinstance(event_id, str) or not _EVENT_ID.fullmatch(event_id):
            raise PolicyError("Ledger transition denied")
        fingerprint = sha256(_serialize([_scope_tuple(owner), operation, decision]).encode()).hexdigest()
        with self._transaction():
            state = self._load(owner)
            _require_writer(writer, owner, state)
            prior = self._db.execute(
                "SELECT fingerprint,tenant,user,purpose FROM events WHERE event_id=?", (event_id,),
            ).fetchone()
            if prior is not None:
                if prior != (fingerprint, *_scope_tuple(owner)):
                    raise PolicyError("Ledger transition denied")
                # Exact committed-event replay cannot write or return data, even
                # if the old decision is now stale, expired, or opted out.
                return duplicate
            next_state, result = transition(state)
            if next_state != state:
                self._save(next_state)
            self._db.execute(
                "INSERT INTO events VALUES (?,?,?,?,?,?,?,?)",
            (event_id, fingerprint, *_scope_tuple(owner), operation,
             _serialize(decision), datetime.now(timezone.utc).isoformat()),
            )
            return result

    def commit_candidate(self, writer, owner, event_id, record, *,
                         expected_current_revision, expected_generation, now):
        _validate_writer(writer, owner)
        _validate_expected(expected_current_revision, expected_generation)
        if not _valid_record(record) or record.approved_at is not None or not _same_scope(owner, record):
            raise PolicyError("Ledger transition denied")
        _utc(now)
        return self._apply(
            writer, owner, event_id, "candidate",
            [record.revision, expected_current_revision, expected_generation],
            lambda state: transition_candidate(
                writer, owner, record, state,
                expected_current_revision=expected_current_revision,
                expected_generation=expected_generation, now=now,
            ), None,
        )

    def forget_preference(self, writer, owner, event_id, key, *,
                          expected_current_revision, expected_generation):
        _validate_writer(writer, owner)
        _validate_expected(expected_current_revision, expected_generation)
        if not isinstance(key, str) or key not in _ALLOWED:
            raise PolicyError("Ledger transition denied")
        return self._apply(
            writer, owner, event_id, "forget",
            [key, expected_current_revision, expected_generation],
            lambda state: (forget_preference(
                writer, owner, state, key,
                expected_current_revision=expected_current_revision,
                expected_generation=expected_generation,
            ), True), False,
        )

    def revoke_consent(self, writer, owner, event_id):
        return self._apply(
            writer, owner, event_id, "revoke", [],
            lambda state: (revoke_consent(writer, owner, state), True), False,
        )

    def recall(self, scope, records, *, now):
        """Post-filter stale or cross-scope vector results against live authority."""
        try:
            return recall(scope, records, self._load(scope), now=now)
        except (sqlite3.Error, PolicyError):
            return []

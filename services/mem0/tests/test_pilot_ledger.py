"""Synthetic SQLite restart and transaction tests, no provider or network."""
import sqlite3
import tempfile
import unittest
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from pathlib import Path

from pilot_policy import Scope, WriterContext, PolicyError, propose
from pilot_ledger import FixtureLedger

NOW = datetime(2026, 12, 28, tzinfo=timezone.utc)
OWNER = Scope("fixture-tenant-a", "fixture-user-a", "assistant-preference", "owner")
AGENT = replace(OWNER, role="agent")
WRITER = WriterContext("fixture-existing-policy-writer", OWNER)
OTHER_OWNER = replace(OWNER, tenant="fixture-tenant-b")
OTHER_AGENT = replace(OTHER_OWNER, role="agent")
OTHER_WRITER = WriterContext(WRITER.writer_id, OTHER_OWNER)


class LedgerTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name) / "nyra-synthetic-authority-v1.sqlite3"
        self.ledger = FixtureLedger(self.path, create=True)
        self.addCleanup(self.ledger.close)
        self.ledger.initialize_scope(WRITER, OWNER, consent=True)
        self.dark = propose(AGENT, {"key": "theme", "value": "dark"}, now=NOW)
        self.light = propose(AGENT, {"key": "theme", "value": "light"}, now=NOW + timedelta(seconds=1))

    def commit(self, event="fixture-event-one", record=None, revision=None, generation=0, now=NOW):
        return self.ledger.commit_candidate(
            WRITER, OWNER, event, self.dark if record is None else record,
            expected_current_revision=revision, expected_generation=generation, now=now,
        )

    def restart(self):
        self.ledger.close()
        self.ledger = FixtureLedger(self.path, create=False)
        self.addCleanup(self.ledger.close)

    def test_restart_duplicate_and_expiry(self):
        record = self.commit()
        self.assertEqual(self.ledger.review_state(WRITER, OWNER, "theme"), (record.revision, 1))
        self.restart()
        self.assertEqual(self.ledger.recall(AGENT, [record, record], now=NOW), [record])
        self.assertIsNone(self.commit())
        self.assertEqual(self.ledger.review_state(WRITER, OWNER, "theme"), (record.revision, 1))
        self.assertEqual(self.ledger.recall(AGENT, [record], now=record.expires_at), [])
        with sqlite3.connect(self.path) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM events").fetchone()[0], 1)

    def test_correction_forget_restart_stale_vector_and_pending_replay(self):
        first = self.commit()
        later = NOW + timedelta(seconds=1)
        second = self.commit("fixture-event-two", self.light, first.revision, 1, later)
        self.assertEqual(self.ledger.recall(AGENT, [first, second], now=later), [second])
        self.assertTrue(self.ledger.forget_preference(
            WRITER, OWNER, "fixture-event-delete", "theme",
            expected_current_revision=second.revision, expected_generation=2))
        self.restart()
        self.assertEqual(self.ledger.recall(AGENT, [first, second], now=later), [])
        pending = propose(AGENT, {"key": "theme", "value": "dark"}, now=later)
        with self.assertRaises(PolicyError):
            self.commit("fixture-event-pending", pending, None, 0, later)
        self.assertIsNone(self.commit())  # exact old journal event is a no-op
        self.assertEqual(self.ledger.review_state(WRITER, OWNER, "theme"), (None, 3))
        self.assertFalse(self.ledger.forget_preference(
            WRITER, OWNER, "fixture-event-delete", "theme",
            expected_current_revision=second.revision, expected_generation=2))
        fresh = self.commit("fixture-event-fresh", pending, None, 3, later)
        self.assertEqual(self.ledger.recall(AGENT, [first, second, fresh], now=later), [fresh])

    def test_scope_and_malformed_auth_denied(self):
        record = self.commit()
        self.ledger.initialize_scope(OTHER_WRITER, OTHER_OWNER, consent=True)
        self.assertEqual(self.ledger.recall(OTHER_AGENT, [record], now=NOW), [])
        self.assertEqual(self.ledger.recall(replace(AGENT, user="fixture-user-b"), [record], now=NOW), [])
        self.assertEqual(self.ledger.recall(replace(AGENT, purpose="wrong"), [record], now=NOW), [])
        self.assertEqual(self.ledger.recall(replace(AGENT, role=[]), [record], now=NOW), [])
        for writer, owner in ((OTHER_WRITER, OWNER), (WRITER, OTHER_OWNER),
                              (WRITER, AGENT), (None, OWNER)):
            with self.subTest(writer=writer, owner=owner), self.assertRaises(PolicyError):
                self.ledger.commit_candidate(writer, owner, "fixture-event-bad", self.dark,
                    expected_current_revision=None, expected_generation=0, now=NOW)
        with self.assertRaises(PolicyError):
            self.ledger.review_state(OTHER_WRITER, OWNER, "theme")
        foreign = propose(OTHER_AGENT, {"key": "theme", "value": "dark"}, now=NOW)
        with self.assertRaises(PolicyError):
            self.ledger.commit_candidate(OTHER_WRITER, OTHER_OWNER, "fixture-event-one", foreign,
                expected_current_revision=None, expected_generation=0, now=NOW)

    def test_optout_cannot_restart_or_reinitialize_consent(self):
        record = self.commit()
        self.assertTrue(self.ledger.revoke_consent(WRITER, OWNER, "fixture-event-optout"))
        self.restart()
        self.assertFalse(self.ledger.revoke_consent(WRITER, OWNER, "fixture-event-optout"))
        with self.assertRaises(PolicyError):
            self.ledger.initialize_scope(WRITER, OWNER, consent=True)
        with self.assertRaises(PolicyError):
            self.commit("fixture-event-new")
        self.assertEqual(self.ledger.recall(AGENT, [record], now=NOW), [])

    def test_collision_and_stale_cas_roll_back_without_journal_write(self):
        first = self.commit()
        with self.assertRaises(PolicyError):
            self.commit(record=self.light, now=NOW + timedelta(seconds=1))
        with self.assertRaises(PolicyError):
            self.commit("fixture-event-correction", self.light, first.revision, 0,
                        NOW + timedelta(seconds=1))
        with sqlite3.connect(self.path) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM events").fetchone()[0], 1)
        self.commit("fixture-event-correction", self.light, first.revision, 1,
                    NOW + timedelta(seconds=1))

    def test_independent_connections_compare_and_set(self):
        other = FixtureLedger(self.path, create=False)
        self.addCleanup(other.close)
        expected, generation = other.review_state(WRITER, OWNER, "theme")
        first = self.commit()
        with self.assertRaises(PolicyError):
            other.commit_candidate(WRITER, OWNER, "fixture-event-race", self.light,
                expected_current_revision=expected, expected_generation=generation,
                now=NOW + timedelta(seconds=1))
        self.assertEqual(other.review_state(WRITER, OWNER, "theme"), (first.revision, 1))

    def test_failed_journal_insert_rolls_back_state_atomically(self):
        # Inject a deterministic failure after the authority UPDATE, before the
        # journal insert can commit. This DB is disposable and fixture-only.
        with sqlite3.connect(self.path) as db:
            db.execute("CREATE TRIGGER fixture_failure BEFORE INSERT ON events "
                       "BEGIN SELECT RAISE(ABORT,'fixture rollback'); END")
        with self.assertRaises(PolicyError):
            self.commit()
        self.assertEqual(self.ledger.review_state(WRITER, OWNER, "theme"), (None, 0))
        with sqlite3.connect(self.path) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM events").fetchone()[0], 0)
            db.execute("DROP TRIGGER fixture_failure")
        self.commit()
        self.restart()
        with sqlite3.connect(self.path) as db:
            event = db.execute("SELECT operation,decision,committed_at FROM events").fetchone()
            self.assertEqual(event[0], "candidate")
            self.assertNotIn("dark", event[1])
            self.assertEqual(datetime.fromisoformat(event[2]).tzinfo, timezone.utc)

    def test_invalid_durable_authority_fails_closed(self):
        record = self.commit()
        with sqlite3.connect(self.path) as db:
            db.execute("UPDATE authorities SET generations='{}'")
        self.restart()
        self.assertEqual(self.ledger.recall(AGENT, [record], now=NOW), [])
        with self.assertRaises(PolicyError):
            self.commit("fixture-event-new")

    def test_missing_database_malformed_event_and_invalid_consent(self):
        with self.assertRaises(PolicyError):
            FixtureLedger(self.path, create=True)
        with tempfile.TemporaryDirectory() as directory:
            missing = Path(directory) / self.path.name
            with self.assertRaises(PolicyError):
                FixtureLedger(missing, create=False)
            self.assertFalse(missing.exists())
        for event in ("outside", None, "fixture-event-"):
            with self.assertRaises(PolicyError):
                self.commit(event)
        with self.assertRaises(PolicyError):
            self.ledger.initialize_scope(OTHER_WRITER, OTHER_OWNER, consent=1)
        self.assertEqual(self.ledger.recall(OTHER_AGENT, [], now=NOW), [])

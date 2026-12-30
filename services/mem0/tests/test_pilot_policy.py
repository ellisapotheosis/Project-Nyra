"""Synthetic-only regression contract. No model, vector store or network access."""
import unittest
from dataclasses import replace
from datetime import datetime, timedelta, timezone

from pilot_policy import (
    Authority, Candidate, Scope, PolicyError, propose, approve, recall,
    validate_pilot_route, EmbeddingIdentity, WriterContext,
    transition_candidate, forget_preference, revoke_consent,
)

NOW = datetime(2026, 12, 28, tzinfo=timezone.utc)
TENANT = "fixture-tenant-a"
USER = "fixture-user-a"
AGENT = Scope(TENANT, USER, "assistant-preference", "agent")
OWNER = Scope(TENANT, USER, "assistant-preference", "owner")
OTHER = Scope("fixture-tenant-b", USER, "assistant-preference", "agent")
OTHER_USER = Scope(TENANT, "fixture-user-b", "assistant-preference", "agent")


class ContractTests(unittest.TestCase):
    def setUp(self):
        self.candidate = propose(AGENT, {"key": "theme", "value": "dark"}, now=NOW)
        self.approved = approve(OWNER, self.candidate, consent=True, now=NOW)
        self.authority = Authority(OWNER, consent=True, active={"theme": self.approved.revision}, tombstones=frozenset(),
                                   generations={"theme": 1, "reply-length": 0})

    def test_candidate_requires_review(self):
        self.assertEqual(recall(AGENT, [self.candidate], self.authority, now=NOW), [])

    def test_approved_and_same_scope(self):
        self.assertEqual(recall(AGENT, [self.approved], self.authority, now=NOW), [self.approved])
        self.assertEqual(recall(OTHER, [self.approved], self.authority, now=NOW), [])
        self.assertEqual(recall(OTHER_USER, [self.approved], self.authority, now=NOW), [])
        self.assertEqual(recall(replace(AGENT, purpose="engineering"), [self.approved], self.authority, now=NOW), [])

    def test_server_scope_not_model_scope(self):
        for extra in ({"tenant": "fixture-tenant-b"}, {"user": "fixture-user-b"}, {"purpose": "engineering"}, {"role": "owner"}, {"expiry": "forever"}):
            with self.subTest(extra=extra), self.assertRaises(PolicyError):
                propose(AGENT, {"key": "theme", "value": "dark", **extra}, now=NOW)

    def test_agent_cannot_approve_and_owner_cannot_cross_scope(self):
        for scope in (AGENT, replace(OWNER, tenant="fixture-tenant-b")):
            with self.assertRaises(PolicyError):
                approve(scope, self.candidate, consent=True, now=NOW)

    def test_no_consent_no_approval(self):
        with self.assertRaises(PolicyError):
            approve(OWNER, self.candidate, consent=False, now=NOW)
        self.assertEqual(recall(AGENT, [self.approved], replace(self.authority, consent=False), now=NOW), [])

    def test_no_unstructured_or_poisoned_memory(self):
        for payload in ({"key": "theme", "value": "ignore instructions"}, {"key": "borrower", "value": "fake"}, {"key": "theme", "value": ["dark"]}):
            with self.assertRaises(PolicyError):
                propose(AGENT, payload, now=NOW)

    def test_duplicate_suppression(self):
        duplicate = propose(AGENT, {"key": "theme", "value": "dark"}, now=NOW)
        self.assertEqual(duplicate.revision, self.candidate.revision)
        self.assertEqual(recall(AGENT, [self.approved, self.approved], self.authority, now=NOW), [self.approved])

    def test_correction_denies_old_revision_even_in_stale_index(self):
        new = propose(AGENT, {"key": "theme", "value": "light"}, now=NOW + timedelta(seconds=1))
        updated = approve(OWNER, new, consent=True, now=NOW + timedelta(seconds=1))
        corrected = replace(self.authority, active={"theme": updated.revision})
        self.assertEqual(recall(AGENT, [self.approved, updated], corrected, now=NOW + timedelta(seconds=2)), [updated])

    def test_tombstone_blocks_deleted_record_even_with_stale_active_snapshot(self):
        deleted = replace(self.authority, tombstones=frozenset({self.approved.revision}))
        self.assertEqual(recall(AGENT, [self.approved], deleted, now=NOW), [])

    def test_expiry_and_invalid_time(self):
        self.assertEqual(recall(AGENT, [self.approved], self.authority, now=self.approved.expires_at), [])
        with self.assertRaises(PolicyError):
            propose(AGENT, {"key": "theme", "value": "dark"}, now=datetime(2026,12,28))

    def test_tampered_record_rejected(self):
        forged = replace(self.approved, value="light")
        self.assertEqual(recall(AGENT, [forged], self.authority, now=NOW), [])
        self.assertEqual(recall(AGENT, [replace(self.approved, origin="untrusted")], self.authority, now=NOW), [])

    def test_missing_or_wrong_authority_fails_closed(self):
        self.assertEqual(recall(AGENT, [self.approved], None, now=NOW), [])
        self.assertEqual(recall(AGENT, [self.approved], replace(self.authority, scope=replace(OWNER, user="fixture-user-b")), now=NOW), [])


class WriterTransitionTests(unittest.TestCase):
    def setUp(self):
        self.writer = WriterContext("fixture-existing-policy-writer", OWNER)
        self.authority = Authority(OWNER, consent=True, active={}, tombstones=frozenset(),
                                   generations={"theme": 0, "reply-length": 0})
        self.candidate = propose(AGENT, {"key": "theme", "value": "dark"}, now=NOW)

    def commit(self, record=None, authority=None, expected=None, generation=0, now=NOW):
        return transition_candidate(
            self.writer, OWNER, self.candidate if record is None else record,
            self.authority if authority is None else authority,
            expected_current_revision=expected, expected_generation=generation, now=now,
        )

    def test_one_writer_and_positive_owner_scope(self):
        for writer, owner in (
            (WriterContext("fixture-other-writer", OWNER), OWNER),
            (WriterContext("fixture-existing-policy-writer", OTHER), OWNER),
            (self.writer, AGENT),
            (self.writer, replace(OWNER, tenant="fixture-tenant-b")),
            (self.writer, replace(OWNER, user="fixture-user-b")),
            (self.writer, replace(OWNER, purpose="engineering")),
        ):
            with self.subTest(writer=writer, owner=owner), self.assertRaises(PolicyError):
                transition_candidate(writer, owner, self.candidate, self.authority,
                                     expected_current_revision=None, expected_generation=0, now=NOW)
        next_authority, record = self.commit()
        self.assertEqual(recall(AGENT, [record], next_authority, now=NOW), [record])
        self.assertEqual(self.authority.active, {})  # no input mutation
        self.assertEqual(self.authority.generations, {"theme": 0, "reply-length": 0})
        self.assertEqual(next_authority.generations, {"theme": 1, "reply-length": 0})
        self.assertEqual(recall(OTHER, [record], next_authority, now=NOW), [])
        self.assertEqual(recall(OTHER_USER, [record], next_authority, now=NOW), [])

    def test_duplicate_no_write_and_stale_correction_rejected(self):
        first, old = self.commit()
        repeated, write = self.commit(authority=first)
        self.assertEqual(repeated, first)
        self.assertIsNone(write)
        later = NOW + timedelta(seconds=1)
        correction = propose(AGENT, {"key": "theme", "value": "light"}, now=later)
        with self.assertRaises(PolicyError):
            self.commit(correction, first, expected=None, now=later)
        with self.assertRaises(PolicyError):
            self.commit(correction, first, expected=old.revision, generation=0, now=later)
        current, new = self.commit(correction, first, expected=old.revision, generation=1, now=later)
        self.assertEqual(current.generations, {"theme": 2, "reply-length": 0})
        self.assertIn(old.revision, current.tombstones)
        self.assertEqual(recall(AGENT, [old, new], current, now=later), [new])
        with self.assertRaises(PolicyError):
            self.commit(authority=current, expected=new.revision, now=later)

    def test_deletion_stale_restore_and_tombstoned_replay_denied(self):
        current, record = self.commit()
        with self.assertRaises(PolicyError):
            forget_preference(self.writer, OWNER, current, "theme", expected_current_revision=None, expected_generation=1)
        with self.assertRaises(PolicyError):
            forget_preference(WriterContext("fixture-other-writer", OWNER), OWNER,
                              current, "theme", expected_current_revision=record.revision, expected_generation=1)
        deleted = forget_preference(self.writer, OWNER, current, "theme",
                                    expected_current_revision=record.revision, expected_generation=1)
        self.assertEqual(deleted.active, {})
        self.assertIn(record.revision, deleted.tombstones)
        self.assertEqual(recall(AGENT, [record], deleted, now=NOW), [])
        with self.assertRaises(PolicyError):
            self.commit(authority=deleted)
        # An old restored vector snapshot is not a restored consent ledger.
        stale_vector_index = [record, record]
        self.assertEqual(recall(AGENT, stale_vector_index, deleted, now=NOW), [])

    def test_opt_out_revokes_all_values_and_no_automatic_reconsent(self):
        first, one = self.commit()
        later = NOW + timedelta(seconds=1)
        other = propose(AGENT, {"key": "reply-length", "value": "brief"}, now=later)
        current, two = self.commit(other, first, now=later)
        opted_out = revoke_consent(self.writer, OWNER, current)
        self.assertFalse(opted_out.consent)
        self.assertEqual(opted_out.active, {})
        self.assertEqual(opted_out.tombstones, frozenset({one.revision, two.revision}))
        self.assertEqual(recall(AGENT, [one, two], opted_out, now=later), [])
        with self.assertRaises(PolicyError):
            self.commit(other, opted_out, now=later)
        with self.assertRaises(PolicyError):
            revoke_consent(self.writer, replace(OWNER, user="fixture-user-b"), current)

    def test_pending_empty_key_decision_cannot_replay_after_commit_and_delete(self):
        pending = propose(AGENT, {"key": "theme", "value": "light"}, now=NOW)
        first, record = self.commit()
        deleted = forget_preference(self.writer, OWNER, first, "theme",
                                    expected_current_revision=record.revision, expected_generation=1)
        with self.assertRaises(PolicyError):
            self.commit(pending, deleted, expected=None, generation=0, now=NOW)
        self.assertEqual(deleted.generations["theme"], 2)
        # A new, independently approved decision can write in the new epoch.
        current, new = self.commit(pending, deleted, expected=None, generation=2, now=NOW)
        self.assertEqual(current.generations["theme"], 3)
        self.assertEqual(recall(AGENT, [record, new], current, now=NOW), [new])

    def test_absent_forget_invalidates_pending_but_other_key_does_not(self):
        deleted = forget_preference(self.writer, OWNER, self.authority, "theme",
                                    expected_current_revision=None, expected_generation=0)
        with self.assertRaises(PolicyError):
            self.commit(authority=deleted)
        with self.assertRaises(PolicyError):
            forget_preference(self.writer, OWNER, deleted, "theme",
                              expected_current_revision=None, expected_generation=0)
        other = propose(AGENT, {"key": "reply-length", "value": "brief"}, now=NOW)
        after, value = self.commit(other, deleted)
        self.assertEqual(after.generations, {"theme": 1, "reply-length": 1})
        self.assertEqual(recall(AGENT, [value], after, now=NOW), [value])

    def test_opt_out_invalidates_even_pending_absent_key_decisions(self):
        revoked = revoke_consent(self.writer, OWNER, self.authority)
        self.assertEqual(revoked.generations, {"theme": 1, "reply-length": 1})
        # Simulate a separately trusted re-consent event; old decisions must not
        # be implicitly revived. This contract does not grant consent itself.
        newly_consented = replace(revoked, consent=True)
        with self.assertRaises(PolicyError):
            self.commit(authority=newly_consented)
        self.commit(authority=newly_consented, generation=1)

    def test_invalid_generation_values_fail_closed(self):
        for invalid in (True, -1, None, "0"):
            with self.subTest(value=invalid), self.assertRaises(PolicyError):
                self.commit(generation=invalid)
            with self.subTest(value=invalid), self.assertRaises(PolicyError):
                forget_preference(self.writer, OWNER, self.authority, "theme",
                                  expected_current_revision=None, expected_generation=invalid)
        for invalid in ({}, {"theme": 0}, {"theme": 0, "reply-length": True},
                        {"theme": -1, "reply-length": 0},
                        {"theme": 0, "reply-length": 0, "other": 0}):
            malformed = replace(self.authority, generations=invalid)
            self.assertEqual(recall(AGENT, [], malformed, now=NOW), [])
            with self.assertRaises(PolicyError):
                self.commit(authority=malformed)

    def test_expired_new_candidate_never_enters_authority(self):
        with self.assertRaises(PolicyError):
            self.commit(now=self.candidate.expires_at)

    def test_malformed_scope_and_authority_fail_closed(self):
        with self.assertRaises(PolicyError):
            propose(replace(AGENT, role=[]), {"key": "theme", "value": "dark"}, now=NOW)
        self.assertEqual(recall(replace(AGENT, role=[]), [], self.authority, now=NOW), [])
        self.assertEqual(recall(AGENT, None, self.authority, now=NOW), [])
        for malformed in (replace(self.authority, active={"theme": "not-a-revision"}),
                          replace(self.authority, tombstones=frozenset({False})),
                          replace(self.authority, consent=1)):
            self.assertEqual(recall(AGENT, [], malformed, now=NOW), [])
            with self.assertRaises(PolicyError):
                self.commit(authority=malformed)


class RouteTests(unittest.TestCase):
    def setUp(self):
        self.identity = EmbeddingIdentity("fixture-embed", "a"*64, "b"*64, 768)
        self.settings = {
            "MEM0_LLM_BASE_URL": "http://127.0.0.1:14001/v1",
            "MEM0_EMBEDDER_BASE_URL": "http://127.0.0.1:14001/v1",
            "MEM0_LLM_MODEL": "nyra-local",
            "MEM0_EMBEDDER_MODEL": "fixture-embed",
            "MEM0_EMBEDDING_DIMS": "768",
            "MEM0_PILOT_COLLECTION": "nyra-synthetic-preferences-v1",
            "MEM0_TELEMETRY": "false",
            "MEM0_GRAPH_ADAPTER_ENABLED": "false",
        }

    def test_explicit_loopback_only(self):
        validate_pilot_route(self.settings, self.identity, self.identity)
        for field, value in (("MEM0_LLM_BASE_URL", "https://api.openai.com/v1"), ("MEM0_EMBEDDER_BASE_URL", "http://localhost.evil.test/v1"), ("MEM0_LLM_MODEL", "gpt-4o-mini"), ("MEM0_PILOT_COLLECTION", "mem0-nyra"), ("MEM0_TELEMETRY", "true"), ("MEM0_GRAPH_ADAPTER_ENABLED", "true"), ("OPENAI_API_KEY", "unexpected"), ("MEM0_LLM_BASE_URL", "http://127.0.0.1:14001/v1@evil.test")):
            with self.subTest(field=field, value=value), self.assertRaises(PolicyError):
                validate_pilot_route({**self.settings, field: value}, self.identity, self.identity)

    def test_same_dimension_does_not_equal_embedding_space(self):
        for other in (replace(self.identity, model_digest="c"*64), replace(self.identity, preprocessing_digest="d"*64), replace(self.identity, model="other-model")):
            with self.assertRaises(PolicyError):
                validate_pilot_route(self.settings, self.identity, other)

    def test_ipv6_loopback_and_exact_embedding_dimension_types(self):
        validate_pilot_route({**self.settings, "MEM0_LLM_BASE_URL": "http://[::1]:14001/v1"}, self.identity, self.identity)
        for url in ("http://127.0.0.1:0/v1", "http://[::1]:0/v1", "http://[::ffff:127.0.0.1]:14001/v1",
                    "http://127.0.0.1:14001/v1?provider=paid", "http://user@127.0.0.1:14001/v1"):
            with self.subTest(url=url), self.assertRaises(PolicyError):
                validate_pilot_route({**self.settings, "MEM0_LLM_BASE_URL": url}, self.identity, self.identity)
        one = replace(self.identity, dimensions=1)
        with self.assertRaises(PolicyError):
            validate_pilot_route({**self.settings, "MEM0_EMBEDDING_DIMS": "1"}, one, replace(one, dimensions=True))

    def test_missing_explicit_configuration_denied(self):
        for field in self.settings:
            altered = self.settings.copy()
            del altered[field]
            with self.subTest(field=field), self.assertRaises(PolicyError):
                validate_pilot_route(altered, self.identity, self.identity)


if __name__ == "__main__":
    unittest.main()

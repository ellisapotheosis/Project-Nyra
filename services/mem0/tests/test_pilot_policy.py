"""Synthetic-only regression contract. No model, vector store or network access."""
import unittest
from dataclasses import replace
from datetime import datetime, timedelta, timezone

from pilot_policy import (
    Authority, Candidate, Scope, PolicyError, propose, approve, recall,
    validate_pilot_route, EmbeddingIdentity,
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
        self.authority = Authority(OWNER, consent=True, active={"theme": self.approved.revision}, tombstones=frozenset())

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

    def test_missing_explicit_configuration_denied(self):
        for field in self.settings:
            altered = self.settings.copy()
            del altered[field]
            with self.subTest(field=field), self.assertRaises(PolicyError):
                validate_pilot_route(altered, self.identity, self.identity)


if __name__ == "__main__":
    unittest.main()

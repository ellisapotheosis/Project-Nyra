"""Deterministic legacy cutover policy dry-run; deliberately no network or gateway."""
from dataclasses import replace
import unittest
from unittest.mock import patch
from legacy_route_policy import (
    ROUTES, VerifiedContext, MigrationDenied, select_candidate, validate_candidate_settings,
)


class LegacyPolicyTests(unittest.TestCase):
    def setUp(self):
        self.dev = VerifiedContext("fixture-development", True, True, False, False, False)
        self.memory = VerifiedContext("fixture-mem0", True, True, True, True, True)
        self.settings = {
            "fallbacks": [], "default_fallbacks": [], "context_window_fallbacks": [],
            "content_policy_fallbacks": [], "num_retries": 0, "max_fallbacks": 0,
            "store_model_in_db": False, "provider_credentials": [],
            "external_routes": [], "wildcard_routes": [], "direct_mcp_bypass": False,
            "publish_host": "127.0.0.1", "unrestricted_keys": 0,
        }

    def call(self, ctx, model, path="/v1/chat/completions", **extra):
        data={"model":model}
        if path=="/v1/chat/completions":data["messages"]=[{"role":"user","content":"fixture"}]
        return select_candidate(ctx,path,{**data,**extra})

    def test_local_roles_and_no_fallback_on_loss(self):
        expected={"nyra-general":"nyra-local","nyra-reasoning":"nyra-local",
                  "nyra-coding":"nyra-local","nyra-fast":"local-glimmer"}
        self.assertEqual({r.legacy_alias:r.target for r in ROUTES if r.lane=="local"},expected)
        self.assertEqual({r.legacy_alias for r in ROUTES},set(expected)|{
            "nyra-memory","nyra-embedding","omniroute-free","omniroute-fast",
            "omniroute-coding","openrouter-nemotron","openrouter-minimax"})
        for alias,target in expected.items():
            self.assertEqual(self.call(self.dev, alias),target)
            with self.assertRaises(MigrationDenied):
                self.call(replace(self.dev, local_available=False),alias)

    def test_grant_without_route_and_wrong_route_type_denied(self):
        with patch("legacy_route_policy._BY_ALIAS",{}),self.assertRaises(MigrationDenied):
            self.call(self.dev,"nyra-general")
        with self.assertRaises(MigrationDenied):
            self.call(self.dev,"nyra-general",None)

    def test_embedding_requires_input(self):
        with self.assertRaises(MigrationDenied):
            self.call(self.memory,"nyra-embedding","/v1/embeddings")


    def test_chat_payload_incomplete_or_invalid(self):
        for payload in ({}, {"messages":None},{"messages":[]},{"messages":[{}]},
                        {"messages":[{"role":"tool","content":"fixture"}]},
                        {"messages":[{"role":"user","content":" "}]},
                        {"messages":[{"role":"user","content":"fixture","tool_calls":[]}]},
                        {"messages":[{"role":"user","content":None}]}):
            with self.subTest(payload=payload),self.assertRaises(MigrationDenied):
                select_candidate(self.dev,"/v1/chat/completions",{"model":"nyra-general",**payload})
        for fields in ({"max_tokens":True},{"max_tokens":0},{"stream":"false"},
                       {"temperature":float("nan")},{"temperature":3}):
            with self.subTest(fields=fields),self.assertRaises(MigrationDenied):
                self.call(self.dev,"nyra-general",**fields)
        self.assertEqual(self.call(self.dev,"nyra-general",max_tokens=8,stream=False,temperature=0.2),"nyra-local")

    def test_embedding_payload_invalid(self):
        for value in (None,""," ",[],[None],["fixture",""],True):
            with self.subTest(value=value),self.assertRaises(MigrationDenied):
                self.call(self.memory,"nyra-embedding","/v1/embeddings",input=value)
        with self.assertRaises(MigrationDenied):
            self.call(self.memory,"nyra-embedding","/v1/embeddings",input="fixture",encoding_format=None)
        self.assertEqual(self.call(self.memory,"nyra-embedding","/v1/embeddings",input=["fixture"],encoding_format="float"),"preserved-legacy-embedding")

    def test_cloud_auto_wildcard_paid_and_model_array_denied(self):
        for alias in ("omniroute-free", "omniroute-fast", "omniroute-coding",
                      "openrouter-nemotron", "openrouter-minimax", "gpt-*", "gpt-6",
                      "openai/gpt-4o", "*", ["nyra-general"], "nyra-free-horde"):
            with self.subTest(alias=alias), self.assertRaises(MigrationDenied):
                self.call(self.dev, alias)

    def test_memory_role_private_authority_and_loss(self):
        self.assertEqual(self.call(self.memory, "nyra-memory"), "nyra-local")
        for ctx in (self.dev, replace(self.memory, private=False),
                    replace(self.memory, memory_authority_verified=False),
                    replace(self.memory, local_available=False),
                    replace(self.memory, memory_authority_verified=1),
                    replace(self.memory, service="unverified")):
            with self.assertRaises(MigrationDenied):
                self.call(ctx, "nyra-memory")
        with self.assertRaises(MigrationDenied):
            self.call(self.memory, "nyra-general")

    def test_embedding_exact_identity_and_route_required(self):
        self.assertEqual(self.call(self.memory, "nyra-embedding", "/v1/embeddings", input="fixture"),
                         "preserved-legacy-embedding")
        for ctx in (self.dev, replace(self.memory, same_embedding_identity_verified=False),
                    replace(self.memory, memory_authority_verified=False),
                    replace(self.memory, preserved_legacy_embedding_available=False)):
            with self.assertRaises(MigrationDenied):
                self.call(ctx, "nyra-embedding", "/v1/embeddings", input="fixture")
        for alias in ("nyra-embedding", "nyra-embed-bge-mean-int8-v1"):
            with self.assertRaises(MigrationDenied):
                self.call(self.memory, alias)
        with self.assertRaises(MigrationDenied):
            self.call(self.memory, "nyra-embed-bge-mean-int8-v1", "/v1/embeddings")

    def test_provider_tool_override_and_noninference_path_denied(self):
        for extra in ({"api_key": "fixture"}, {"api_base": "fixture"}, {"provider": "fixture"},
                      {"fallbacks": ["fixture"]}, {"tools": []}, {"extra_body": {}},
                      {"metadata": {}}, {"litellm_params": {}}, {"mcp": []}):
            with self.subTest(extra=extra), self.assertRaises(MigrationDenied):
                self.call(self.dev, "nyra-general", **extra)
        for path in ("/v1/responses", "/v1/realtime", "/key/list", "/mcp-rest/tools/list"):
            with self.assertRaises(MigrationDenied):
                self.call(self.dev, "nyra-general", path)

    def test_literal_fail_closed_settings(self):
        validate_candidate_settings(self.settings)
        for key, value in (
            ("fallbacks", [{"nyra-memory": ["omniroute-fast"]}]),
            ("default_fallbacks", ["paid"]), ("context_window_fallbacks", ["paid"]),
            ("content_policy_fallbacks", ["paid"]), ("num_retries", 2),
            ("max_fallbacks", True), ("store_model_in_db", True),
            ("provider_credentials", ["fixture"]), ("external_routes", ["fixture"]),
            ("wildcard_routes", ["gpt-*"]), ("direct_mcp_bypass", True),
            ("publish_host", "0.0.0.0"), ("publish_host", "::"),
            ("unrestricted_keys", 5),
        ):
            with self.subTest(key=key), self.assertRaises(MigrationDenied):
                validate_candidate_settings({**self.settings, key: value})
        with self.assertRaises(MigrationDenied):
            validate_candidate_settings({**self.settings, "extra": False})


if __name__ == "__main__":
    unittest.main()

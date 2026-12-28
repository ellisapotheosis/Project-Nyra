import copy
import importlib.util
import json
import pathlib
import unittest
import tomllib

ROOT = pathlib.Path(__file__).resolve().parents[1]

def load_toml(name):
    return tomllib.loads((ROOT / name).read_text(encoding="utf-8"))

def load_json(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"))


class PilotContractTests(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location("preflight", ROOT / "preflight.py")
        self.mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.mod)

    def test_current_templates_pass_static_contract(self):
        self.assertEqual(self.mod.check_all(ROOT), ["codex-native", "codex-subscription", "codex-local-reviewer", "opencode-local", "opencode-free", "openclaw-local"])

    def test_codex_no_auth_replacement(self):
        doc = load_toml("codex.subscription.config.toml.example")
        doc["model_providers"]["litellm_subscription"]["env_key"] = "OPENAI_API_KEY"
        with self.assertRaises(ValueError):
            self.mod.check_codex(doc)

    def test_codex_rejects_public_endpoint(self):
        doc = load_toml("codex.subscription.config.toml.example")
        doc["model_providers"]["litellm_subscription"]["base_url"] = "https://other.example/v1"
        with self.assertRaises(ValueError):
            self.mod.check_codex(doc)

    def test_codex_rejects_permission_widening(self):
        doc = load_toml("codex.subscription.config.toml.example")
        doc["sandbox_mode"] = "danger-full-access"
        with self.assertRaises(ValueError):
            self.mod.check_codex(doc)

    def test_numeric_flag_cannot_replace_boolean(self):
        doc = load_toml("codex.subscription.config.toml.example")
        doc["model_providers"]["litellm_subscription"]["requires_openai_auth"] = 1
        with self.assertRaises(ValueError):
            self.mod.check_codex(doc)

    def test_codex_rejects_hidden_mcp(self):
        doc = load_toml("codex.subscription.config.toml.example")
        doc["mcp_servers"] = {"unknown": {"command": "unsafe"}}
        with self.assertRaises(ValueError):
            self.mod.check_codex(doc)

    def test_workers_cannot_swap_keys_or_routes(self):
        doc = load_json("opencode.local.json.example")
        with self.assertRaises(ValueError):
            self.mod.check_opencode(doc, "free")

    def test_workers_cannot_allow_paid_provider(self):
        doc = load_json("opencode.free.json.example")
        doc["policies"].append({"action":"provider.use","resource":"openai","effect":"allow"})
        with self.assertRaises(ValueError):
            self.mod.check_opencode(doc, "free")

    def test_worker_rejects_tools_and_external_provider(self):
        doc = load_json("opencode.local.json.example")
        for mutation in (
            lambda d: d["permissions"].append({"action":"shell","resource":"*","effect":"allow"}),
            lambda d: d["providers"].update({"remote":{"settings":{"baseURL":"https://api.example"}}}),
            lambda d: d["providers"]["nyra"]["models"]["nyra-local"]["capabilities"].update({"tools":True}),
        ):
            altered = copy.deepcopy(doc)
            mutation(altered)
            with self.assertRaises(ValueError):
                self.mod.check_opencode(altered, "local")

    def test_worker_policy_allows_only_nyra_integration_and_denies_pairing(self):
        doc = load_json("opencode.local.json.example")
        expected = {"action": "integration.use", "resource": "nyra", "effect": "allow"}
        self.assertIn(expected, doc["policies"])
        self.assertIn({"action": "experimental.server.pair", "resource": "*", "effect": "deny"}, doc["policies"])
        doc["policies"].remove(expected)
        with self.assertRaises(ValueError):
            self.mod.check_opencode(doc, "local")

    def test_native_codex_baseline_has_no_custom_provider_or_key(self):
        doc = load_toml("codex.native.config.toml.example")
        self.mod.check_native_codex(doc)
        doc["model_provider"] = "litellm_subscription"
        with self.assertRaises(ValueError):
            self.mod.check_native_codex(doc)

    def test_worker_rejects_embedded_secret(self):
        doc = load_json("opencode.local.json.example")
        doc["providers"]["nyra"]["settings"]["apiKey"] = "synthetic-secret"
        with self.assertRaisesRegex(ValueError, "^opencode-local:"):
            self.mod.check_opencode(doc, "local")

    def test_openclaw_rejects_remote_listener_auth_and_fallback(self):
        doc = load_json("openclaw.local.json.example")
        for mutation in (
            lambda d: d["gateway"].update({"bind":"lan"}),
            lambda d: d["gateway"]["auth"].update({"allowTailscale":True}),
            lambda d: d["agents"]["defaults"]["model"].update({"fallbacks":["openai/gpt"]}),
            lambda d: d["gateway"]["terminal"].update({"enabled":True}),
            lambda d: d["plugins"].update({"allow":["litellm", "unknown"]}),
            lambda d: d["tools"]["elevated"].update({"enabled":True}),
        ):
            altered = copy.deepcopy(doc)
            mutation(altered)
            with self.assertRaises(ValueError):
                self.mod.check_openclaw(altered)

    def test_native_local_role_contains_no_provider_override(self):
        doc = load_toml("codex.local-reviewer.toml.example")
        doc["model_provider"] = "external"
        with self.assertRaises(ValueError):
            self.mod.check_native_role(doc)


if __name__ == "__main__":
    unittest.main()

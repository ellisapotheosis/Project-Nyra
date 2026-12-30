"""Synthetic offline tests for the isolated gateway candidate."""

import json
import unittest
from pathlib import Path
import tempfile
from unittest.mock import patch
import os
import stat

from dev_gateway import build_config, parse_env, validate_env, create_new, read_env, main

ROOT = Path(__file__).resolve().parents[1]
SYNTHETIC = {
    "NYRA_DEV_MODE": "local",
    "NYRA_DEV_MASTER_KEY": "sk-" + "a" * 64,
    "NYRA_DEV_SALT_KEY": "b" * 64,
    "NYRA_DEV_DB_PASSWORD": "c" * 64,
    "NYRA_AIO_WORKER_FQDN": "worker-rtx5090.example.ts.net",
    "NYRA_AIO_WORKER_API_BASE": "https://worker-rtx5090.example.ts.net/v1",
    "NYRA_AIO_WORKER_MODEL": "openai/qwen3.8:27b",
    "NYRA_AIO_EDGE_TOKEN": "d" * 64,
    "NYRA_DEV_OR_FREE_MODEL": "",
    "NYRA_DEV_OR_FREE_KEY": "",
    "NYRA_DEV_OR_FREE_ACCOUNT_ATTESTATION": "",
}


class DevGatewayTests(unittest.TestCase):
    def test_default_requires_explicit_backend_model(self):
        template = (ROOT / ".env.dev-gateway.example").read_text()
        self.assertEqual(parse_env(template)["NYRA_AIO_WORKER_MODEL"], "")
        with self.assertRaises(ValueError):
            build_config({**SYNTHETIC, "NYRA_AIO_WORKER_MODEL": ""})
        exact = "openai/Muse-Glimmer-1.5-30B-Abliterated-INT4-Q4_K"
        cfg = build_config({**SYNTHETIC, "NYRA_AIO_WORKER_MODEL": exact,
                            "NYRA_DEV_LOCAL_ALIAS": "local-glimmer"})
        self.assertEqual([m["litellm_params"]["model"] for m in cfg["model_list"]],
                         [exact, exact])

    def test_init_rejects_stale_prefilled_template(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            template = (ROOT / ".env.dev-gateway.example").read_text()
            (root / ".env.dev-gateway.example").write_text(template.replace(
                "NYRA_AIO_WORKER_MODEL=\n", "NYRA_AIO_WORKER_MODEL=openai/qwen3.8:27b\n"))
            with patch("dev_gateway.ROOT", root), patch("dev_gateway.create_new") as write:
                with self.assertRaises(SystemExit):
                    main(["init"])
                write.assert_not_called()

    def test_local_only_default(self):
        config = build_config(SYNTHETIC)
        self.assertEqual([m["model_name"] for m in config["model_list"]], ["nyra-local"])
        self.assertEqual(config["router_settings"]["num_retries"], 0)
        self.assertEqual(config["router_settings"]["fallbacks"], [])
        self.assertFalse(config["general_settings"]["allow_client_side_credentials"])
        self.assertFalse(config["general_settings"]["allow_requests_on_db_unavailable"])
        self.assertFalse(config["general_settings"]["store_prompts_in_spend_logs"])
        self.assertTrue(config["general_settings"]["require_key_mcp_access_defined"])
        self.assertEqual(config["mcp_servers"], {})
        output = json.dumps(config)
        for field in ("NYRA_DEV_MASTER_KEY", "NYRA_DEV_SALT_KEY", "NYRA_DEV_DB_PASSWORD", "NYRA_AIO_EDGE_TOKEN"):
            self.assertNotIn(SYNTHETIC[field], output)

    def test_private_ui_mcp_logging_defaults_for_both_modes(self):
        for mode in ("local", "subscription"):
            with self.subTest(mode=mode):
                cfg = build_config({**SYNTHETIC, "NYRA_DEV_MODE": mode})
                gs = cfg["general_settings"]
                self.assertTrue(gs["enable_chat_ui"])
                self.assertFalse(gs["enable_new_chat_ui"])
                self.assertFalse(gs["enable_public_model_hub"])
                self.assertEqual(cfg["litellm_settings"]["public_model_groups"], [])
                self.assertEqual(gs["user_mcp_management_mode"], "restricted")
                self.assertTrue(gs["require_key_mcp_access_defined"])
                self.assertFalse(gs["enable_mcp_registry"])
                self.assertTrue(gs["disable_requester_ip_address_logging"])
                self.assertFalse(gs["store_prompts_in_spend_logs"])
                self.assertFalse(gs["store_model_in_db"])
                self.assertEqual(cfg["mcp_servers"], {})
                self.assertEqual(cfg["router_settings"]["fallbacks"], [])

    def test_opt_in_glimmer_alias_uses_same_backend(self):
        env = {**SYNTHETIC, "NYRA_AIO_WORKER_MODEL": "openai/muse-glimmer-1.5:30b",
               "NYRA_DEV_LOCAL_ALIAS": "local-glimmer"}
        cfg = build_config(env)
        self.assertEqual([m["model_name"] for m in cfg["model_list"]], ["nyra-local", "local-glimmer"])
        self.assertEqual(cfg["model_list"][0]["litellm_params"], cfg["model_list"][1]["litellm_params"])
        for bad in ({**env, "NYRA_DEV_LOCAL_ALIAS": "*"}, {**env, "NYRA_DEV_MODE":"subscription"},
                    {**SYNTHETIC,"NYRA_DEV_LOCAL_ALIAS":"local-glimmer"}):
            with self.assertRaises(ValueError):
                build_config(bad)
        self.assertEqual(len(build_config(SYNTHETIC)["model_list"]),1)

    def test_subscription_native_catalog(self):
        config = build_config({**SYNTHETIC, "NYRA_DEV_MODE": "subscription"})
        self.assertEqual([m["model_name"] for m in config["model_list"]], [
            "nyra-local", "chatgpt/gpt-*", "chatgpt/codex-*",
        ])
        for m in config["model_list"][1:]:
            self.assertEqual(m["model_name"], m["litellm_params"]["model"])
            self.assertEqual(m["model_info"]["mode"], "responses")
            self.assertNotIn("api_key", m["litellm_params"])

    def test_free_lane_remains_disabled_even_with_attestation(self):
        env = {**SYNTHETIC, "NYRA_DEV_MODE": "subscription-free",
               "NYRA_DEV_OR_FREE_MODEL": "example/example-model:free",
               "NYRA_DEV_OR_FREE_KEY": "sk-or-v1-" + "e" * 64,
               "NYRA_DEV_OR_FREE_ACCOUNT_ATTESTATION": "free-only-no-credit-no-autotopup-no-byok"}
        with self.assertRaises(ValueError):
            build_config(env)
        for mode in ("local", "subscription"):
            with self.subTest(mode=mode), self.assertRaises(ValueError):
                build_config({**env, "NYRA_DEV_MODE": mode})

    def test_compose_does_not_provision_external_provider_key(self):
        compose = (ROOT / "docker-compose.dev-gateway.yml").read_text()
        self.assertNotIn("OPENROUTER_API_KEY:", compose)
        self.assertNotIn("OPENAI_API_KEY:", compose)
        self.assertNotIn("NYRA_DEV_OR_FREE_KEY", compose)

    def test_worker_requires_exact_https_tailnet_endpoint(self):
        for url in ("http://worker-rtx5090.example.ts.net/v1", "https://openrouter.ai/v1",
                    "https://worker-rtx5090.example.ts.net@evil.example/v1",
                    "https://worker-rtx5090.example.ts.net/v1?query=1",
                    "https://worker-rtx5090.example.ts.net:444/v1",
                    "https://worker-rtx5090.example.ts.net/v1/"):
            with self.subTest(url=url), self.assertRaises(ValueError):
                build_config({**SYNTHETIC, "NYRA_AIO_WORKER_API_BASE":url})
        for model in ("openai/gpt-*", "openrouter/auto", "openai/http://example", "openai/qwen.."):
            with self.subTest(model=model), self.assertRaises(ValueError):
                build_config({**SYNTHETIC, "NYRA_AIO_WORKER_MODEL":model})

    def test_bad_mode_placeholder_duplicate_credentials_rejected(self):
        for name,value in (("NYRA_DEV_MODE","production"), ("NYRA_DEV_MASTER_KEY","sk-change-me"),
                           ("NYRA_DEV_DB_PASSWORD","bad:password"), ("NYRA_DEV_SALT_KEY","c"*64),
                           ("NYRA_AIO_EDGE_TOKEN","")):
            with self.subTest(name=name), self.assertRaises(ValueError):
                validate_env({**SYNTHETIC,name:value})
        with self.assertRaises(ValueError):
            validate_env({**SYNTHETIC,"OPENAI_API_KEY":"not-allowed"})

    def test_private_files_refuse_overwrite_symlink_and_world_read(self):
        with tempfile.TemporaryDirectory() as tmp, patch("dev_gateway.ensure_ignored"):
            dest = Path(tmp) / "candidate"
            content = "\n".join(f"{k}={v}" for k, v in SYNTHETIC.items())
            create_new(dest, content, 0o600)
            self.assertEqual(stat.S_IMODE(dest.stat().st_mode), 0o600)
            self.assertEqual(read_env(dest), SYNTHETIC)
            with self.assertRaises(FileExistsError):
                create_new(dest, "not overwritten", 0o600)
            wrong = Path(tmp) / "link"
            wrong.symlink_to(dest)
            with self.assertRaises(OSError):
                read_env(wrong)
            with self.assertRaises(FileExistsError):
                create_new(wrong, "not overwritten", 0o600)
            os.chmod(dest, 0o644)
            with self.assertRaises(ValueError):
                read_env(dest)

    def test_parse_env_no_shell_exec_or_duplicate(self):
        self.assertEqual(parse_env("# synthetic\n" + "\n".join(k+"="+v for k,v in SYNTHETIC.items())), SYNTHETIC)
        for bad in ("x=$(echo bad)", "NYRA_DEV_MODE=local\nNYRA_DEV_MODE=local",
                    "NYRA_DEV_MODE='local'", "export NYRA_DEV_MODE=local"):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                parse_env(bad)

if __name__ == "__main__":
    unittest.main()

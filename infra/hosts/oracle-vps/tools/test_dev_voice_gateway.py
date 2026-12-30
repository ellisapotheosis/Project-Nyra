import json
import unittest
import tempfile
from pathlib import Path
from test_dev_gateway import SYNTHETIC
from dev_gateway import build_config
from dev_voice_gateway import build_voice_config, read_voice_key, speech_key_request, synthetic_scope_allows

class VoiceGatewayTests(unittest.TestCase):
    def test_default_unchanged(self):
        self.assertNotIn("nyra-voice-tts", json.dumps(build_config(SYNTHETIC)))
    def test_optional_voice_only(self):
        cfg=build_voice_config(SYNTHETIC, "v"*64)
        self.assertEqual([m["model_name"] for m in cfg["model_list"]],["nyra-local","nyra-voice-tts"])
        speech=cfg["model_list"][-1]
        self.assertEqual(speech["litellm_params"]["model"],"openai/tts-1")
        self.assertEqual(speech["litellm_params"]["api_base"],"http://kokoro:8880/v1")
        self.assertEqual(speech["model_info"]["mode"],"audio_speech")
        self.assertEqual(cfg["router_settings"]["fallbacks"],[])
        self.assertEqual(cfg["router_settings"]["num_retries"],0)
        self.assertFalse(cfg["general_settings"]["allow_client_side_credentials"])
        self.assertNotIn("v"*64,json.dumps(cfg))
        self.assertEqual(cfg["mcp_servers"],{})
    def test_independent_key_and_local_mode(self):
        for env,key in [(SYNTHETIC,""),(SYNTHETIC,"d"*64),({**SYNTHETIC,"NYRA_DEV_MODE":"subscription"},"v"*64)]:
            with self.assertRaises(ValueError): build_voice_config(env,key)
    def test_backend_key_reuse_rejects_both_prefix_forms(self):
        for field in ("NYRA_DEV_MASTER_KEY", "NYRA_DEV_SALT_KEY",
                      "NYRA_DEV_DB_PASSWORD", "NYRA_AIO_EDGE_TOKEN"):
            raw = SYNTHETIC[field].removeprefix("sk-")
            for candidate in (raw, "sk-" + raw):
                with self.subTest(field=field, prefixed=candidate.startswith("sk-")), self.assertRaises(ValueError):
                    build_voice_config(SYNTHETIC, candidate)

    def test_read_voice_key_accepts_template_comments_and_blank_lines(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / ".env.dev-voice.local"
            template = (Path(__file__).resolve().parents[1] / ".env.dev-voice.example").read_text()
            key = "v" * 64
            path.write_text("\n  # additional private note\n" + template.replace("NYRA_KOKORO_BACKEND_KEY=", "NYRA_KOKORO_BACKEND_KEY=" + key) + "\n  \n")
            path.chmod(0o600)
            self.assertEqual(read_voice_key(path), key)

    def test_read_voice_key_rejects_duplicate_unknown_and_shell_syntax(self):
        key = "v" * 64
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / ".env.dev-voice.local"
            for content in (
                "NYRA_KOKORO_BACKEND_KEY=" + key + "\nNYRA_KOKORO_BACKEND_KEY=" + key,
                "NYRA_KOKORO_BACKEND_KEY=" + key + "\nOTHER=unused",
                "export NYRA_KOKORO_BACKEND_KEY=" + key,
                'NYRA_KOKORO_BACKEND_KEY="' + key + '"',
                "NYRA_KOKORO_BACKEND_KEY=" + key + " # inline comment",
                "# comment only\n",
            ):
                path.write_text(content)
                path.chmod(0o600)
                with self.subTest(case=content.split("=", 1)[0]), self.assertRaises(ValueError):
                    read_voice_key(path)

    def test_key_exact_route(self):
        key=speech_key_request()
        self.assertEqual(key["models"],["nyra-voice-tts"])
        self.assertEqual(key["allowed_routes"],["/v1/audio/speech"])
    def test_synthetic_denials(self):
        body={"model":"nyra-voice-tts","input":"synthetic","voice":"af_heart","response_format":"mp3"}
        self.assertTrue(synthetic_scope_allows("/v1/audio/speech","POST",body))
        for path in ["/v1/chat/completions","/v1/realtime","/v1/mcp","/key/generate"]:
            self.assertFalse(synthetic_scope_allows(path,"POST",body))
        for field,value in [("model","nyra-local"),("model","openai/tts-1"),("api_base","https://example.com"),("api_key","fake"),("fallbacks",["paid"]),("extra_body",{"provider":"paid"}),("voice","custom")]:
            self.assertFalse(synthetic_scope_allows("/v1/audio/speech","POST",{**body,field:value}))

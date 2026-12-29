import unittest
from copy import deepcopy
from unittest.mock import patch,Mock
from test_dev_free_gateway import BASE,FREE
from dev_voice_free_gateway import build_combined_config
from free_guard import UnixHTTPSConnection,make_api,Denied
class CombinedTests(unittest.TestCase):
    def test_preserve_voice_local_and_free(self):
        cfg=build_combined_config(BASE,"k"*64,FREE)
        self.assertEqual([x["model_name"] for x in cfg["model_list"]],["nyra-local","nyra-voice-tts","nyra-free"])
        self.assertEqual(cfg["model_list"][1]["litellm_params"]["api_base"],"http://kokoro:8880/v1")
        self.assertEqual(cfg["model_list"][2]["litellm_params"]["api_base"],"http://free-guard:8080/v1")
        self.assertNotIn("k"*64,str(cfg));self.assertNotIn(FREE["NYRA_DEV_OR_FREE_KEY"],str(cfg))
        self.assertFalse(cfg["general_settings"]["store_model_in_db"])
        self.assertEqual(cfg["router_settings"]["fallbacks"],[])
        self.assertIs(cfg["general_settings"]["artifacts_enabled"], False)
        self.assertIs(cfg["general_settings"]["enable_new_chat_ui"], True)
        self.assertNotIn("plugins", cfg["general_settings"])

    def test_nexus_optional_exact_loopback_plugin_no_secret(self):
        before=build_combined_config(BASE,"k"*64,FREE)
        after=build_combined_config(BASE,"k"*64,FREE,nexus_loopback=True)
        self.assertEqual(after["general_settings"].pop("plugins"),[
            {"name":"nyra-nexus","display_name":"Nyra Nexus","url":"http://127.0.0.1:13016"}
        ])
        self.assertEqual(after,before)

    def test_cannot_reuse_voice_key(self):
        with self.assertRaises(ValueError):build_combined_config(BASE,"v"*64,FREE)
    def test_reject_voice_free_key_reuse_in_both_prefix_forms(self):
        for field in ("NYRA_FREE_GUARD_KEY", "NYRA_DEV_OR_FREE_KEY"):
            raw = FREE[field]
            for key in (raw, raw.removeprefix("sk-")):
                with self.subTest(field=field, prefixed=key.startswith("sk-")), self.assertRaises(ValueError):
                    build_combined_config(BASE,key,FREE)

    def test_socket_connection_no_direct_fallback(self):
        with patch("free_guard.socket.socket") as sock:
            sock.return_value.connect.side_effect=OSError("absent")
            with self.assertRaises(OSError):UnixHTTPSConnection(2).connect()
            sock.return_value.connect.assert_called_once_with("/run/nyra-relay/openrouter.sock")
            sock.return_value.close.assert_called_once()
    def test_upstream_destination_fixed(self):
        api=make_api("synthetic")
        with self.assertRaises(Denied):api("GET","/paid")

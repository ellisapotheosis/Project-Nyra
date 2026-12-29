import json
import unittest
from test_dev_gateway import SYNTHETIC
from dev_gateway import build_config
from dev_voice_gateway import build_voice_config, speech_key_request, synthetic_scope_allows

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

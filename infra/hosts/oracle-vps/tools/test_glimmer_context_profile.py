import copy
import json
import os
import tempfile
import unittest
from pathlib import Path

from glimmer_context_profile import BACKEND, stage_gateway, stage_openclaw, write_staged

def gateway():
    def route(alias):
        return {
            "model_name": alias,
            "litellm_params": {"model": BACKEND, "api_key": "os.environ/NYRA_AIO_EDGE_TOKEN",
                               "api_base": "os.environ/NYRA_AIO_WORKER_API_BASE"},
            "model_info": {"input_cost_per_token": 0, "output_cost_per_token": 0},
        }
    return {"model_list": [route("nyra-local"), route("local-glimmer"),
                           {"model_name": "nyra-free", "litellm_params": {"model": "unchanged"}}],
            "router_settings": {"num_retries": 0, "fallbacks": []},
            "litellm_settings": {"request_timeout": 60}}

def openclaw():
    return {"models": {"providers": {"litellm": {"apiKey": "${NYRA_OPENCLAW_NATIVE_LOCAL_KEY}",
        "api": "openai-completions", "baseUrl": "http://127.0.0.1:14001/v1",
        "models": [{"id": "nyra-local", "contextWindow": 8192, "maxTokens": 1024, "input": ["text"]}]} }},
        "agents": {"defaults": {"model": {"primary": "litellm/nyra-local", "fallbacks": []},
                                 "timeoutSeconds": 90, "maxConcurrent": 1}}}

class ContextProfileTests(unittest.TestCase):
    def test_gateway_only_exact_local_aliases(self):
        original = gateway(); before = copy.deepcopy(original)
        staged = stage_gateway(original, BACKEND, 65536)
        self.assertEqual(original, before)
        self.assertEqual(staged["model_list"][2], before["model_list"][2])
        self.assertEqual(staged["router_settings"], before["router_settings"])
        self.assertEqual(staged["litellm_settings"], before["litellm_settings"])
        for route in staged["model_list"][:2]:
            self.assertEqual(route["model_info"]["max_input_tokens"], 64512)
            self.assertEqual(route["model_info"]["max_output_tokens"], 1024)
            self.assertEqual(route["litellm_params"]["timeout"], 180)
            self.assertEqual(route["litellm_params"]["stream_timeout"], 180)
            self.assertEqual(route["model_info"]["input_cost_per_token"], 0)

    def test_current_dev_renderer_exact_model(self):
        from dev_gateway import build_config
        env = {"NYRA_DEV_MODE":"local", "NYRA_DEV_MASTER_KEY":"sk-"+"a"*64,
               "NYRA_DEV_SALT_KEY":"b"*64, "NYRA_DEV_DB_PASSWORD":"c"*64,
               "NYRA_AIO_WORKER_FQDN":"worker.example.ts.net",
               "NYRA_AIO_WORKER_API_BASE":"https://worker.example.ts.net/v1",
               "NYRA_AIO_WORKER_MODEL":BACKEND, "NYRA_AIO_EDGE_TOKEN":"d"*64,
               "NYRA_DEV_OR_FREE_MODEL":"", "NYRA_DEV_OR_FREE_KEY":"",
               "NYRA_DEV_OR_FREE_ACCOUNT_ATTESTATION":"",
               "NYRA_DEV_LOCAL_ALIAS":"local-glimmer"}
        initial = build_config(env)
        staged = stage_gateway(initial, BACKEND, 65536)
        self.assertEqual([x["model_name"] for x in staged["model_list"]],
                         ["nyra-local", "local-glimmer"])
        self.assertEqual(staged["general_settings"], initial["general_settings"])
        self.assertEqual(staged["mcp_servers"], initial["mcp_servers"])
        self.assertNotIn(env["NYRA_AIO_EDGE_TOKEN"], json.dumps(staged))

    def test_wrong_backend_and_context_denied(self):
        for model, size in (("openai/other",65536),(BACKEND,131072),(BACKEND,8192)):
            with self.assertRaises(ValueError): stage_gateway(gateway(),model,size)

    def test_alias_collision_or_wrong_route_denied(self):
        d=gateway();d["model_list"][1]["litellm_params"]["model"]="openrouter/paid"
        with self.assertRaises(ValueError): stage_gateway(d,BACKEND,65536)
        d=gateway();d["model_list"].append(copy.deepcopy(d["model_list"][0]))
        with self.assertRaises(ValueError): stage_gateway(d,BACKEND,65536)
        d=gateway();d["model_list"][0]["litellm_params"]["api_key"]="raw-secret"
        with self.assertRaises(ValueError): stage_gateway(d,BACKEND,65536)

    def test_gateway_no_fallback_changes_or_unsafe_keys(self):
        d=gateway();d["router_settings"]["fallbacks"]=[{"nyra-local":["nyra-free"]}]
        with self.assertRaises(ValueError): stage_gateway(d,BACKEND,65536)

    def test_openclaw_context_timeout_only(self):
        original=openclaw(); before=copy.deepcopy(original)
        staged=stage_openclaw(original,BACKEND,65536)
        self.assertEqual(original,before)
        p=staged["models"]["providers"]["litellm"]
        self.assertEqual(p["models"][0]["contextWindow"],65536)
        self.assertEqual(p["models"][0]["contextTokens"],64512)
        self.assertEqual(p["models"][0]["maxTokens"],1024)
        self.assertEqual(p["timeoutSeconds"],180)
        self.assertEqual(staged["agents"]["defaults"]["timeoutSeconds"],180)
        self.assertEqual(staged["agents"]["defaults"]["maxConcurrent"],1)
        self.assertEqual(p["apiKey"],before["models"]["providers"]["litellm"]["apiKey"])

    def test_openclaw_rejects_changed_model_boundary(self):
        d=openclaw();d["agents"]["defaults"]["model"]["fallbacks"]=["anything"]
        with self.assertRaises(ValueError): stage_openclaw(d,BACKEND,65536)
        d=openclaw();d["models"]["providers"]["litellm"]["models"][0]["id"]="other"
        with self.assertRaises(ValueError): stage_openclaw(d,BACKEND,65536)

    def test_staged_file_exclusive(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/"staged.json"
            write_staged(p,{"model_list":[]})
            self.assertEqual(p.stat().st_mode & 0o777,0o600)
            self.assertEqual(json.loads(p.read_text()),{"model_list":[]})
            with self.assertRaises(FileExistsError):write_staged(p,{"other":1})
            q=Path(tmp)/"symlink.json";q.symlink_to(p)
            with self.assertRaises(OSError):write_staged(q,{"other":1})

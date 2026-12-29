import sys, types, unittest
from unittest.mock import patch
from free_guard import ALIAS, MESSAGES, MODEL, ATTESTATION, Denied
from dev_free_gateway import build_free_config, key_contract
# Test the policy in isolation, without installing or starting LiteLLM.
fake_logger=types.ModuleType("litellm.integrations.custom_logger"); fake_logger.CustomLogger=object
fake_fastapi=types.ModuleType("fastapi");fake_fastapi.HTTPException=RuntimeError
with patch.dict(sys.modules,{"litellm":types.ModuleType("litellm"),"litellm.integrations":types.ModuleType("litellm.integrations"),"litellm.integrations.custom_logger":fake_logger,"fastapi":fake_fastapi}):
    from free_policy import authorize, KEY_ALIAS
BASE={"NYRA_DEV_MODE":"local","NYRA_DEV_MASTER_KEY":"sk-"+"a"*64,"NYRA_DEV_SALT_KEY":"b"*64,
      "NYRA_DEV_DB_PASSWORD":"c"*64,"NYRA_AIO_EDGE_TOKEN":"d"*64,"NYRA_AIO_WORKER_FQDN":"worker-rtx5090.example.ts.net",
      "NYRA_AIO_WORKER_API_BASE":"https://worker-rtx5090.example.ts.net/v1","NYRA_AIO_WORKER_MODEL":"openai/qwen3.8:27b",
      "NYRA_DEV_OR_FREE_MODEL":"","NYRA_DEV_OR_FREE_KEY":"","NYRA_DEV_OR_FREE_ACCOUNT_ATTESTATION":""}
FREE={"NYRA_DEV_OR_FREE_KEY":"sk-or-v1-"+"x"*64,"NYRA_FREE_GUARD_KEY":"sk-"+"v"*64,
      "NYRA_FREE_ENDPOINT_TAG":"decart/fp4","NYRA_FREE_OWNER_ATTESTATION":ATTESTATION}
class PolicyTests(unittest.TestCase):
    def setUp(self):
        self.key=types.SimpleNamespace(key_alias=KEY_ALIAS,models=[ALIAS])
        self.data={"model":ALIAS,"messages":MESSAGES,"proxy_server_request":{"body":{"model":ALIAS,"messages":MESSAGES}}}
    def test_exact_key_and_route(self):authorize(self.data,self.key,"acompletion")
    def test_wrong_key(self):
        for k in [types.SimpleNamespace(key_alias="other",models=[ALIAS]),types.SimpleNamespace(key_alias=KEY_ALIAS,models=["*"])]:
            with self.assertRaises(Denied):authorize(self.data,k,"acompletion")
    def test_other_routes(self):
        with self.assertRaises(Denied):authorize(self.data,self.key,"aget_responses")
        with self.assertRaises(Denied):authorize({**self.data,"model":"nyra-local"},self.key,"acompletion")
    def test_overrides(self):
        for k in ["provider","extra_body","models","api_base","api_key","plugins","tools","fallbacks","web_search_options"]:
            with self.assertRaises(Denied):authorize({**self.data,k:{}},self.key,"acompletion")
    def test_backend_config_no_key(self):
        cfg=build_free_config(BASE,FREE)
        self.assertEqual([x["model_name"] for x in cfg["model_list"]],["nyra-local",ALIAS])
        self.assertEqual(cfg["model_list"][-1]["litellm_params"]["api_base"],"http://free-guard:8080/v1")
        self.assertNotIn(FREE["NYRA_DEV_OR_FREE_KEY"],str(cfg))
        self.assertEqual(cfg["router_settings"]["fallbacks"],[])
        self.assertFalse(cfg["general_settings"]["allow_client_side_credentials"])
        self.assertEqual(key_contract()["allowed_routes"],["/v1/chat/completions"])
    def test_attestation_required(self):
        with self.assertRaises(ValueError):build_free_config(BASE,{**FREE,"NYRA_FREE_OWNER_ATTESTATION":""})
        with self.assertRaises(ValueError):build_free_config({**BASE,"NYRA_DEV_MODE":"subscription"},FREE)
    def test_baseline_unmodified(self):
        from dev_gateway import build_config
        self.assertNotIn(ALIAS,[x["model_name"] for x in build_config(BASE)["model_list"]])

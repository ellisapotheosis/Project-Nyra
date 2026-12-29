import unittest
from copy import deepcopy
from free_guard import *

class MockAPI:
    def __init__(self):
        self.calls=[]
        self.replies={
          "/api/v1/key":{"data":{"is_free_tier":True,"is_management_key":False,"byok_usage":0,"free_model_daily_requests":{"remaining":50}}},
          "/api/v1/credits":{"data":{"total_credits":0}},
          "/api/v1/models?limit=1000":{"data":[{"id":MODEL,"pricing":{"prompt":"0","completion":"0","request":"0","internal_reasoning":"0"}}]},
          ENDPOINT_PATH:{"data":{"id":MODEL,"endpoints":[{"tag":"decart/fp4","model_id":MODEL,"pricing":{"prompt":"0","completion":"0","image":"0"},"supported_parameters":["max_tokens"]}]}},
          "/api/v1/chat/completions":{"model":MODEL,"usage":{"cost":0,"is_byok":False,"completion_tokens":10},"choices":[{"message":{"content":"one, zero, denied"},"finish_reason":"stop"}]}
        }
    def __call__(self,m,p,b=None):
        self.calls.append((m,p,b))
        value=self.replies[p]
        if isinstance(value,Exception): raise value
        return deepcopy(value)

class FreeGateTests(unittest.TestCase):
    def setUp(self):
        self.api=MockAPI();self.gate=Gate(self.api,"decart/fp4",ATTESTATION);self.body={"model":MODEL,"messages":MESSAGES,"max_tokens":128}
    def assertNoPost(self):
        self.assertFalse(any(m=="POST" for m,_,_ in self.api.calls))
    def test_success_exact_single_post(self):
        self.assertEqual(self.gate.complete(self.body)["choices"][0]["message"]["content"],"one, zero, denied")
        posts=[b for m,p,b in self.api.calls if m=="POST"];self.assertEqual(len(posts),1)
        b=posts[0];self.assertEqual(b["model"],MODEL);self.assertEqual(b["provider"]["max_price"],MAX_PRICE)
        self.assertFalse(b["provider"]["allow_fallbacks"]);self.assertEqual(b["provider"]["only"],["decart/fp4"])
        with self.assertRaises(Denied):self.gate.complete(self.body)
    def test_disabled(self):
        with self.assertRaises(Denied):Gate(self.api,"decart/fp4","").complete(self.body)
        self.assertNoPost()
    def test_all_override_fields_denied(self):
        for k,v in {"model":"openai/paid","models":[MODEL,"paid"],"provider":{},"api_base":"https://example.com","api_key":"fake","extra_body":{},"tools":[],"plugins":[],"web_search_options":{},"fallbacks":[],"reasoning":{},"route":"fallback","user":"private","stream":True,"max_tokens":9999,"messages":[{"role":"user","content":"private canary"}]}.items():
            with self.subTest(k=k),self.assertRaises(Denied):self.gate.complete({**self.body,k:v})
        self.assertEqual(self.api.calls,[])
    def test_zero_fields(self):
        for p in [{"prompt":"0"},{"prompt":"0","completion":"1"},{"prompt":"0","completion":"0","internal_reasoning":"0.01"},{"prompt":"0","completion":"0","overrides":[{"completion":"1"}]},{"prompt":"0","completion":"0","web_search":"-1"},{"prompt":"0","completion":True}]:
            self.assertFalse(zero_pricing(p))
    def test_quota_exhaustion(self):
        self.api.replies["/api/v1/key"]["data"]["free_model_daily_requests"]["remaining"]=0
        with self.assertRaises(Denied):self.gate.complete(self.body)
        self.assertNoPost()
    def test_account_byok(self):
        self.api.replies["/api/v1/key"]["data"]["byok_usage"]=1
        with self.assertRaises(Denied):self.gate.complete(self.body)
        self.assertNoPost()
    def test_paid_credit(self):
        self.api.replies["/api/v1/credits"]["data"]["total_credits"]=1
        with self.assertRaises(Denied):self.gate.complete(self.body)
        self.assertNoPost()
    def test_paid_endpoint(self):
        self.api.replies[ENDPOINT_PATH]["data"]["endpoints"][0]["pricing"]["prompt"]="1"
        with self.assertRaises(Denied):self.gate.complete(self.body)
        self.assertNoPost()
    def test_ambiguous_prefix(self):
        p=self.api.replies[ENDPOINT_PATH]["data"]["endpoints"]
        p.append({**p[0],"tag":"decart/fp4/paid"})
        with self.assertRaises(Denied):self.gate.complete(self.body)
        self.assertNoPost()
    def test_missing_catalog(self):
        self.api.replies["/api/v1/models?limit=1000"]={"data":[]}
        with self.assertRaises(Denied):self.gate.complete(self.body)
        self.assertNoPost()
    def test_provider_loss_no_retry(self):
        self.api.replies["/api/v1/chat/completions"]=TimeoutError()
        with self.assertRaises(TimeoutError):self.gate.complete(self.body)
        with self.assertRaises(Denied):self.gate.complete(self.body)
        self.assertEqual(sum(m=="POST" for m,_,_ in self.api.calls),1)
    def test_nonzero_or_missing_usage_rejected(self):
        for usage in [{"cost":0.001,"is_byok":False},{"cost":0},{"cost":0,"is_byok":True}]:
            api=MockAPI();api.replies["/api/v1/chat/completions"]["usage"]=usage
            with self.assertRaises(Denied):Gate(api,"decart/fp4",ATTESTATION).complete(self.body)
    def test_duplicate_keys_denied(self):
        with self.assertRaises(Denied):parse_json('{"model":"nyra-free","model":"paid"}')
if __name__=="__main__":unittest.main()

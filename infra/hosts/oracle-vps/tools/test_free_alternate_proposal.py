import copy
import threading
import unittest
from free_guard import ATTESTATION, Denied, MESSAGES
from free_alternate_proposal import CANDIDATES, CATALOG_PATH, POST_PATH, Trial, select_candidate

class Fake:
    def __init__(self, candidate):
        self.calls = []
        self.replies = {
            "/api/v1/key": {"data": {"is_free_tier": True, "is_management_key": False,
                        "byok_usage": 0, "free_model_daily_requests": {"remaining": 2}}},
            "/api/v1/credits": {"data": {"total_credits": 0, "total_usage": 0}},
            CATALOG_PATH: {"data": [{"id": candidate.model, "pricing": {"prompt": "0", "completion": "0", "request": "0"}}]},
            candidate.endpoint_path: {"data": {"id": candidate.model, "endpoints": [{
                "tag": candidate.tag, "model_id": candidate.model,
                "pricing": {"prompt": "0", "completion": "0", "overrides": []},
                "supported_parameters": ["max_tokens"]}]}},
            POST_PATH: {"model": candidate.model, "usage": {"cost": 0, "is_byok": False, "total_tokens": 19},
                        "choices": [{"message": {"role": "assistant", "content": "one, zero, denied"}, "finish_reason": "stop"}]}
        }

    def __call__(self, method, path, payload=None):
        self.calls.append((method, path, payload))
        result = self.replies[path]
        if isinstance(result, Exception):
            raise result
        return copy.deepcopy(result)

class AlternateTests(unittest.TestCase):
    def setUp(self):
        self.c = CANDIDATES[1]
        self.api = Fake(self.c)
        self.body = {"model": self.c.model, "messages": MESSAGES, "max_tokens": 64}

    def trial(self, **kw):
        return Trial(self.api, self.c, kw.pop("attestation", ATTESTATION), **{"external_owner_lease": True, **kw})

    def no_post(self):
        self.assertFalse(any(method == "POST" for method, _, _ in self.api.calls))

    def test_each_owner_exact_candidate(self):
        for c in CANDIDATES:
            with self.subTest(candidate=c.model):
                api = Fake(c)
                t = Trial(api, select_candidate(c.model, c.tag), ATTESTATION, external_owner_lease=True)
                result = t.complete({**self.body, "model": c.model})
                self.assertEqual(result["model"], c.model)
                self.assertEqual(len(api.calls), 5)
                method, path, payload = api.calls[-1]
                self.assertEqual((method, path), ("POST", POST_PATH))
                self.assertEqual(payload["provider"]["only"], [c.tag])
                self.assertEqual(payload["provider"]["order"], [c.tag])
                self.assertFalse(payload["provider"]["allow_fallbacks"])
                self.assertTrue(payload["provider"]["require_parameters"])
                self.assertTrue(all(v == 0 for v in payload["provider"]["max_price"].values()))
                self.assertNotIn("tools", payload)
                self.assertNotIn("plugins", payload)
                with self.assertRaises(Denied):
                    t.complete({**self.body, "model": c.model})

    def test_unknown_mismatch_paid_and_case_selection(self):
        for model, tag in [(self.c.model.removesuffix(":free"), self.c.tag),
                           (self.c.model, CANDIDATES[2].tag), (self.c.model.upper(), self.c.tag),
                           ("openrouter/auto", self.c.tag), (self.c.model, self.c.tag+"/paid")]:
            with self.assertRaises(Denied):
                select_candidate(model,tag)

    def test_disabled_without_owner_lease_or_attestation(self):
        for args in ({"external_owner_lease":False},{"external_owner_lease":1},{"attestation":""}):
            with self.assertRaises(Denied):
                self.trial(**args).complete(self.body)
        self.assertEqual(self.api.calls, [])

    def test_client_override_and_private_input_denied(self):
        t=self.trial()
        for k,v in {"model":CANDIDATES[0].model, "models":[self.c.model], "provider":{}, "api_base":"https://example.com",
                    "api_key":"fake", "extra_body":{}, "extra_headers":{}, "tools":[], "plugins":[],
                    "web_search_options":{}, "reasoning":{}, "user":"private", "metadata":{}, "stream":True,
                    "max_tokens":513, "messages":[{"role":"user","content":"private canary"}]}.items():
            with self.subTest(field=k), self.assertRaises(Denied):
                t.complete({**self.body,k:v})
        self.assertEqual(self.api.calls, [])

    def test_account_quota_and_malformed(self):
        for key,value in [("is_free_tier",False),("is_management_key",True),("byok_usage",1),
                          ("free_model_daily_requests",{"remaining":0}),("free_model_daily_requests",{"remaining":True}),
                          ("free_model_daily_requests",None)]:
            self.api=Fake(self.c)
            self.api.replies["/api/v1/key"]["data"][key]=value
            with self.assertRaises(Denied): self.trial().complete(self.body)
            self.no_post()

    def test_credits_negative_balance_missing_and_purchased(self):
        for row in [{"total_credits":0,"total_usage":1},{"total_credits":1,"total_usage":0},
                    {"total_credits":0},{"total_credits":0,"total_usage":-1},{"total_credits":"NaN","total_usage":0}]:
            self.api=Fake(self.c)
            self.api.replies["/api/v1/credits"]["data"]=row
            with self.assertRaises(Denied): self.trial().complete(self.body)
            self.no_post()

    def test_catalog_absent_duplicate_case_or_paid(self):
        for mode in ("absent","duplicate","case","paid","invalid"):
            self.api=Fake(self.c)
            rows=self.api.replies[CATALOG_PATH]["data"]
            if mode=="absent":rows.clear()
            elif mode=="duplicate":rows.append(copy.deepcopy(rows[0]))
            elif mode=="case":rows.append({**rows[0],"id":self.c.model.upper()})
            elif mode=="paid":rows[0]["pricing"]["internal_reasoning"]="0.01"
            else:rows.append(None)
            with self.assertRaises(Denied): self.trial().complete(self.body)
            self.no_post()

    def test_endpoint_ambiguity_and_paid(self):
        for mode in ("absent","case","prefix","paid","model","parameters","override","malformed"):
            self.api=Fake(self.c)
            rows=self.api.replies[self.c.endpoint_path]["data"]["endpoints"]
            if mode=="absent":rows.clear()
            elif mode=="case":rows[0]["tag"]=self.c.tag.upper()
            elif mode=="prefix":rows.append({**rows[0],"tag":self.c.tag+"/paid"})
            elif mode=="paid":rows[0]["pricing"]["image"]="1"
            elif mode=="model":rows[0]["model_id"]=CANDIDATES[0].model
            elif mode=="parameters":rows[0]["supported_parameters"]="max_tokens"
            elif mode=="override":rows[0]["pricing"]["overrides"]=[{"prompt":"1"}]
            else:rows.append(None)
            with self.assertRaises(Denied): self.trial().complete(self.body)
            self.no_post()

    def test_metadata_failure_consumes_without_post(self):
        self.api.replies["/api/v1/credits"]=TimeoutError()
        t=self.trial()
        with self.assertRaises(TimeoutError):t.complete(self.body)
        n=len(self.api.calls)
        with self.assertRaises(Denied):t.complete(self.body)
        self.assertEqual(len(self.api.calls),n)
        self.no_post()

    def test_quota_refusal_or_provider_loss_single_attempt(self):
        for exc in (TimeoutError(),Denied("HTTP 429"),Denied("HTTP 403")):
            self.api=Fake(self.c)
            self.api.replies[POST_PATH]=exc
            t=self.trial()
            with self.assertRaises(type(exc)):t.complete(self.body)
            with self.assertRaises(Denied):t.complete(self.body)
            self.assertEqual(sum(m=="POST" for m,_,_ in self.api.calls),1)

    def test_response_wrong_model_cost_byok_or_tool_denied(self):
        for field,value in [("model",CANDIDATES[0].model),("usage",{"cost":1,"is_byok":False}),
                            ("usage",{"cost":0}),("usage",{"cost":0,"is_byok":True}),
                            ("choices",[{"message":{"role":"assistant","content":"x","tool_calls":[{}]},"finish_reason":"stop"}])]:
            self.api=Fake(self.c)
            self.api.replies[POST_PATH][field]=value
            with self.assertRaises(Denied):self.trial().complete(self.body)

    def test_concurrent_single_post(self):
        t=self.trial()
        barrier=threading.Barrier(2)
        results=[]
        def invoke():
            barrier.wait()
            try:t.complete(self.body);results.append("ALLOW")
            except Denied:results.append("DENY")
        threads=[threading.Thread(target=invoke) for _ in range(2)]
        for thread in threads:thread.start()
        for thread in threads:thread.join()
        self.assertCountEqual(results,["ALLOW","DENY"])
        self.assertEqual(sum(m=="POST" for m,_,_ in self.api.calls),1)

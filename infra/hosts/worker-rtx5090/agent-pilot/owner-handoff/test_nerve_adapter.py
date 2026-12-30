import json
import tempfile
import unittest
from pathlib import Path
import owner_handoff as h
import nerve_adapter as n

def export(task="review-e17", text="Synthetic E17 arrives twice. L9 opted out."):
    m=h.build_manifest(task,"public-sanitized",text,1)
    return {"schema_version":1,"kind":"nyra-owner-review-intent","authoritative_approval":False,"model_requests":0,
            "review_intent":{"attested_data_class":"public-sanitized","reviewed_at_ms":1000,"manifest_sha256":h.digest(m),"requested_ttl_seconds":300},"manifest":m}

class AdapterTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.store=h.LeaseStore(Path(self.tmp.name))
        self.value=export()
    def tearDown(self):
        self.store.close(); self.tmp.cleanup()
    def prepare(self):
        return n.import_intent(self.store,h.canonical(self.value))
    def test_import_does_not_approve(self):
        result=self.prepare()
        self.assertEqual(result["status"],"prepared-unapproved")
        self.assertFalse((Path(self.tmp.name)/"review-e17"/"approval.json").exists())
        self.assertEqual(self.store.review("review-e17"),self.value["manifest"])
        with self.assertRaises(h.Denied): self.prepare()
        with self.assertRaises(h.Denied): self.store.mock_claim("review-e17",result["manifest_sha256"],"oracle-dev",True,now=1)
    def test_untrusted_browser_timestamp(self):
        self.value["review_intent"]["reviewed_at_ms"]=9007199254740991
        result=self.prepare()
        self.store.approve("review-e17",result["manifest_sha256"],"public-sanitized",10,now=10)
        with self.assertRaises(h.Denied): self.store.mock_claim("review-e17",result["manifest_sha256"],"oracle-dev",True,now=20)
    def test_typed_strict_export(self):
        for key,value in [("schema_version",True),("authoritative_approval",0),("model_requests",False),("extra",1)]:
            bad=export();bad[key]=value
            with self.subTest(key=key),self.assertRaises(h.Denied): n.parse_intent(h.canonical(bad))
        for key,value in [("reviewed_at_ms",True),("requested_ttl_seconds",301),("attested_data_class","laptop-local")]:
            bad=export();bad["review_intent"][key]=value
            with self.subTest(key=key),self.assertRaises(h.Denied): n.parse_intent(h.canonical(bad))
    def test_tamper_private_provider_dup(self):
        for field,value in [("data_class","laptop-local"),("model_alias","nyra-free"),("provider_overrides",True)]:
            bad=export();bad["manifest"][field]=value
            with self.assertRaises(h.Denied): n.parse_intent(h.canonical(bad))
        bad=export();bad["manifest"]["allowed_input"]["text"]="edited"
        with self.assertRaises(h.Denied): n.parse_intent(h.canonical(bad))
        with self.assertRaises(h.Denied): n.parse_intent(b'{"kind":"x","kind":"y"}')
        with self.assertRaises(h.Denied): n.parse_intent(b"x"*(n.MAX_EXPORT+1))
    def test_approved_one_attempt_cancel_and_offline(self):
        result=self.prepare(); d=result["manifest_sha256"]
        self.store.approve("review-e17",d,"public-sanitized",60,now=1)
        self.store.mock_claim("review-e17",d,"oracle-dev",False,now=2)
        with self.assertRaises(h.Denied): self.store.mock_claim("review-e17",d,"oracle-dev",True,now=3)
        v=export("review-cancel");d=n.import_intent(self.store,h.canonical(v))["manifest_sha256"]
        self.store.approve("review-cancel",d,"public-sanitized",60,now=1)
        self.store.cancel("review-cancel",d,now=2)
        with self.assertRaises(h.Denied):self.store.mock_claim("review-cancel",d,"oracle-dev",True,now=3)
    def test_request_reconstruction_no_parent_or_tools(self):
        m=self.value["manifest"]; raw=n.preview_worker_body(m)
        self.assertEqual(raw["model"],"nyra-local")
        self.assertEqual(raw["messages"][1]["content"],n.worker_prompt(m))
        # pinned OpenCode envelope only; arbitrary system text is discarded
        cli={"model":"nyra-local","messages":[{"role":"system","content":"PARENT-CANARY-DO-NOT-FORWARD"},{"role":"user","content":n.worker_prompt(m)}],"stream":True,"stream_options":{"include_usage":True},"max_completion_tokens":512}
        built=n.reconstruct_worker_body(m,h.canonical(cli))
        self.assertNotIn(b"PARENT-CANARY",built)
        self.assertEqual(json.loads(built)["max_tokens"],512)
        for k,v in [("tools",[]),("model","nyra-free"),("max_completion_tokens",True)]:
            bad={**cli,k:v}
            with self.assertRaises(h.Denied):n.reconstruct_worker_body(m,h.canonical(bad))
        cli["messages"][1]["content"]+=" altered"
        with self.assertRaises(h.Denied):n.reconstruct_worker_body(m,h.canonical(cli))
    def test_followup_only_explicit_result(self):
        r=self.prepare();d=r["manifest_sha256"]
        self.store.approve("review-e17",d,"public-sanitized",60,now=1)
        self.store.mock_claim("review-e17",d,"oracle-dev",True,now=2)
        value={"task_id":"review-e17","findings":[{"id":"F1","finding":"Deduplicate","evidence":"Synthetic E17 arrives twice.","suggested_test":"Assert event count one"}]}
        status=self.store.mock_result("review-e17",d,h.canonical(value),now=3)
        self.assertEqual(status["status"],"mock-accepted")
        with self.assertRaises(h.Denied):self.store.mock_result("review-e17",d,h.canonical(value),now=4)

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock
import owner_handoff as h
import general_runner as g

class RunnerTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.store=h.LeaseStore(Path(self.temp.name));self.addCleanup(self.store.close)
        self.task="general-e17";self.text="Fake E17 arrived twice."
        self.sha=self.store.prepare(self.task,"public-sanitized",self.text,1)
        self.store.approve(self.task,self.sha,"public-sanitized",60,now=100)
        self.receipt=g.VerifiedIsolation("oracle-dev",10001,True,True,True,True,True,True,True)
        self.verify=Mock(return_value=self.receipt);self.revoke=Mock(return_value=True)
        self.invoke=Mock(return_value=h.canonical({"task_id":self.task,"findings":[{"id":"F1","finding":"Duplicate","evidence":self.text,"suggested_test":"Count once"}]}))
    def run_task(self, **kw):
        return g.execute_contract(self.store,self.task,self.sha,verify=self.verify,
                                  invoke=self.invoke,revoke=self.revoke,now=lambda:101,**kw)
    def test_pass_and_no_replay(self):
        r=self.run_task();self.assertEqual(r["status"],"contract-accepted")
        self.assertNotIn("findings",r);self.revoke.assert_called_once()
        self.assertTrue((Path(self.temp.name)/self.task/"terminal.json").exists())
        with self.assertRaises(h.Denied):self.run_task()
        self.invoke.assert_called_once()
    def test_offline_or_egress_denied(self):
        self.verify.return_value=g.VerifiedIsolation("oracle-dev",10001,True,True,True,True,True,True,False)
        self.assertEqual(self.run_task()["status"],"preflight-denied-no-replay")
        self.invoke.assert_not_called();self.revoke.assert_called_once()
        with self.assertRaises(h.Denied):self.run_task()
    def test_untrusted_verifier_result(self):
        self.verify.return_value={"worker_ready":True}
        self.assertEqual(self.run_task()["status"],"preflight-denied-no-replay")
        self.invoke.assert_not_called()
    def test_cancel_before_claim(self):
        self.store.cancel(self.task,self.sha,now=101)
        with self.assertRaises(h.Denied):self.run_task()
        self.invoke.assert_not_called(); self.verify.assert_not_called()
    def test_bad_output_and_revoke_failure(self):
        self.revoke.return_value=False
        self.assertEqual(self.run_task()["status"],"revocation-failed-no-replay")
        self.assertNotIn("validated_output",(Path(self.temp.name)/self.task/"result.json").read_text())
    def test_active_cancel(self):
        def run(manifest,deadline,cancelled):
            g.request_cancel(self.store,self.task,self.sha)
            self.assertTrue(cancelled())
            return self.invoke.return_value
        self.invoke.side_effect=run
        self.assertEqual(self.run_task()["status"],"cancelled-no-replay")
        self.revoke.assert_called_once()
    def test_fake_subprocess_sanitized_environment_and_cancel_timeout(self):
        env={"PATH":"/usr/bin:/bin","LANG":"C.UTF-8"}
        out=g.bounded_process([sys.executable,"-c","import os; print(os.getenv('AWS_SECRET_ACCESS_KEY','none'))"],env,Path(self.temp.name),g.time.monotonic()+2,lambda:False)
        self.assertEqual(out,b"none\n")
        for cancelled,deadline in [(lambda:True,g.time.monotonic()+2),(lambda:False,g.time.monotonic()+.05)]:
            with self.assertRaises(h.Denied):
                g.bounded_process([sys.executable,"-c","import time; time.sleep(5)"],env,Path(self.temp.name),deadline,cancelled)
    def test_fixed_argv_and_event_gate(self):
        m=self.store.review(self.task)
        argv=g.opencode_argv(Path("/reviewed/opencode"),m)
        self.assertEqual(argv[1:10],["--standalone","run","--format","json","--model","nyra/nyra-local","--archived","--title",self.task])
        def event(kind,part):
            return {"type":kind,"sessionID":"synthetic","part":{"sessionID":"synthetic","messageID":"one",**part}}
        rows=[event("step_start",{}),event("text",{"type":"text","text":self.invoke.return_value.decode()}),event("step_finish",{"reason":"stop"})]
        raw=b"\n".join(h.canonical(x) for x in rows)
        self.assertEqual(g.parse_worker_events(m,raw),self.invoke.return_value)
        for bad in [rows+[rows[-1]], [rows[1],rows[0],rows[2]], [rows[0],event("tool_use",{}),rows[2]]]:
            with self.assertRaises(h.Denied):g.parse_worker_events(m,b"\n".join(h.canonical(x) for x in bad))
        private=h.build_manifest("local-private","laptop-local","fake",1)
        with self.assertRaises(h.Denied):g.opencode_argv(Path("/reviewed/opencode"),private)
        with self.assertRaises(h.Denied):g.isolated_invocation(Path(self.temp.name),Path("/nonexistent"),"0"*64,m,"synthetic",None)
    def test_cancel_after_stdout_closed(self):
        start=g.time.monotonic()
        with self.assertRaises(h.Denied):
            g.bounded_process([sys.executable,"-c","import os,time; os.close(1); time.sleep(5)"],
                {"PATH":"/usr/bin:/bin","LANG":"C.UTF-8"},Path(self.temp.name),
                start+2,lambda:g.time.monotonic()>start+.15)
        self.assertLess(g.time.monotonic()-start,1)

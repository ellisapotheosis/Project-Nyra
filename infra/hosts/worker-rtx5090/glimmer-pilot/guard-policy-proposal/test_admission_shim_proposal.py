"""Synthetic mocked transport; no model, network, service startup or credentials."""
import json
import os
import pathlib
import socket
import tempfile
import threading
import unittest
from admission_shim_proposal import Store,Gate,Denied,MODEL,AGE_NS,DRAIN_NS,OVERALL_NS
EDGE=b"e"*40
BACKEND=b"b"*40
AUTH=b"Bearer "+EDGE
GEN="a"*32
BODY=json.dumps({"model":MODEL,"messages":[{"role":"user","content":"synthetic fixture"}],"max_tokens":64,"stream":False}).encode()
class Clock:
    def __init__(self):self.now=1_000_000_000
    def __call__(self):return self.now
    def advance(self,n):self.now+=n
class MockTransport:
    def __init__(self,actions=(),on_start=None):
        self.actions=list(actions);self.on_start=on_start;self.starts=0;self.closed=False;self.reads=0;self.body=None
    def start(self,body):
        self.starts+=1;self.body=body
        if self.on_start:self.on_start()
    def headers(self):return 200
    def read(self):
        self.reads+=1
        if not self.actions:return b''
        value=self.actions.pop(0)
        if callable(value):return value()
        if isinstance(value,BaseException):raise value
        return value
    def close(self):self.closed=True
class AdmissionTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.clock=Clock()
        self.store=Store.initialize(pathlib.Path(self.tmp.name)/"state",GEN,self.clock)
        self.store.publish("PAUSED",0)
    def arm(self):self.store.publish("ALLOW",4,owner_rearm=True)
    def gate(self,transport):
        def factory(key):
            self.assertEqual(key,BACKEND)
            return transport
        return Gate(self.store,EDGE,BACKEND,factory)
    def denied(self,gate,status=503,auth=AUTH,body=BODY):
        with self.assertRaises(Denied) as cm:gate.execute(auth,body)
        self.assertEqual(cm.exception.status,status)
    def test_missing_stale_wrong_generation_and_invalid_state(self):
        t=MockTransport();g=self.gate(t)
        self.denied(g)
        self.arm();self.clock.advance(AGE_NS+1);self.denied(g)
        self.store.publish("ALLOW",4,owner_rearm=True)
        f=self.store.d/"owner-state.json";obj=json.loads(f.read_text());obj["generation"]="c"*32
        f.write_text(json.dumps(obj));self.denied(g)
        f.write_text('{"mode":"ALLOW"}');self.denied(g)
        f.unlink();self.denied(g)
        self.assertEqual(t.starts,0)
    def test_owner_rearm_and_terminal_stop(self):
        with self.assertRaises(Denied):self.store.publish("ALLOW",4)
        with self.assertRaises(Denied):self.store.publish("ALLOW",3,owner_rearm=True)
        self.arm();self.store.publish("ALLOW",4)
        self.store.publish("PAUSED",0)
        with self.assertRaises(Denied):self.store.publish("ALLOW",4)
        self.store.publish("ALLOW",4,owner_rearm=True)
        self.store.publish("STOP",0)
        with self.assertRaises(Denied):self.store.publish("ALLOW",4,owner_rearm=True)
        self.denied(self.gate(MockTransport()))
    def test_auth_model_provider_and_nonstream_scope(self):
        self.arm();t=MockTransport();g=self.gate(t)
        self.denied(g,401,auth=b"Bearer wrong")
        obj=json.loads(BODY)
        self.denied(g,404,body=json.dumps({**obj,"model":"nyra-free"}).encode())
        for extra in ({"provider":"openrouter"},{"stream":True},{"max_tokens":True},{"tools":[]},{"chat_template_kwargs":{"reasoning_effort":"high"}}):
            self.denied(g,400,body=json.dumps({**obj,**extra}).encode())
        self.assertEqual(t.starts,0)
    def test_single_lease_race_across_two_gate_instances(self):
        self.arm();entered=threading.Event();release=threading.Event()
        def blocking_read():
            entered.set()
            self.assertTrue(release.wait(2))
            return b'{}'
        first=MockTransport([blocking_read]);second=MockTransport([b'{}'])
        results=[]
        def run():
            try:results.append(self.gate(first).execute(AUTH,BODY))
            except BaseException as exc:results.append(exc)
        thread=threading.Thread(target=run);thread.start()
        try:
            self.assertTrue(entered.wait(2))
            self.denied(self.gate(second))
            self.assertEqual(second.starts,0)
        finally:release.set();thread.join(3)
        self.assertEqual(results,[(200,b'{}')])
        self.assertEqual(first.starts,1);self.assertTrue(first.closed)
    def test_owner_transition_cannot_race_dispatch(self):
        self.arm()
        def while_send():
            # owner publication cannot cross the read-state/connect-send lock.
            with self.assertRaises(Denied):self.store.publish("PAUSED",0)
        t=MockTransport([b'{}'],on_start=while_send)
        self.assertEqual(self.gate(t).execute(AUTH,BODY),(200,b'{}'))
        self.store.publish("PAUSED",0)
        self.denied(self.gate(MockTransport()))
    def test_active_pause_drains_within_bound_and_denies_new(self):
        self.arm()
        def pause():
            self.store.publish("PAUSED",0);self.clock.advance(1_000_000_000)
            return b'{}'
        t=MockTransport([pause]);g=self.gate(t)
        self.assertEqual(g.execute(AUTH,BODY),(200,b'{}'))
        self.assertTrue(t.closed);self.denied(g);self.assertEqual(t.starts,1)
    def test_active_pause_deadline_never_extended_by_rearm(self):
        self.arm()
        def pause():
            self.store.publish("PAUSED",0);return b'{'
        def rearm_late():
            self.clock.advance(DRAIN_NS+1)
            self.store.publish("ALLOW",4,owner_rearm=True)
            return b'}'
        t=MockTransport([pause,rearm_late]);self.denied(self.gate(t))
        self.assertEqual(t.starts,1);self.assertTrue(t.closed)
    def test_stop_during_active_read_aborts_and_releases(self):
        self.arm()
        def stop():
            self.store.publish("STOP",0);return b'{}'
        t=MockTransport([stop]);self.denied(self.gate(t))
        self.assertTrue(t.closed);self.assertEqual(t.starts,1)
        self.denied(self.gate(MockTransport()))
    def test_stale_state_during_active_read_aborts(self):
        self.arm()
        def stale():
            self.clock.advance(AGE_NS+1);return b'{}'
        t=MockTransport([stale]);self.denied(self.gate(t))
        self.assertTrue(t.closed)
    def test_timeout_and_worker_disappearance_no_retry(self):
        self.arm()
        t=MockTransport([socket.timeout("fixture")]);self.denied(self.gate(t),504)
        self.assertEqual(t.starts,1);self.assertTrue(t.closed)
        def offline():raise ConnectionRefusedError("fixture")
        t2=MockTransport(on_start=offline);self.denied(self.gate(t2))
        self.assertEqual(t2.starts,1);self.assertTrue(t2.closed)
        self.assertEqual(self.gate(MockTransport([b'{}'])).execute(AUTH,BODY),(200,b'{}'))
    def test_state_or_lock_symlink_and_permissions_denied(self):
        self.arm();t=MockTransport();g=self.gate(t)
        f=self.store.d/"owner-state.json";f.chmod(0o644)
        self.denied(g);f.chmod(0o600)
        other=self.store.d/"untrusted-state";f.rename(other);f.symlink_to(other)
        self.denied(g);f.unlink();other.rename(f)
        lock=self.store.d/"lease.lock";other=self.store.d/"untrusted-lock";lock.rename(other);lock.symlink_to(other)
        self.denied(g)
        self.assertEqual(t.starts,0)
    def test_connect_timeout_and_error_body_redaction(self):
        self.arm()
        def connect_timeout():raise socket.timeout("fixture connect timeout")
        t=MockTransport(on_start=connect_timeout)
        self.denied(self.gate(t),504)
        self.assertTrue(t.closed);self.assertEqual(t.starts,1)
        class ErrorTransport(MockTransport):
            def headers(self):return 401
        error=ErrorTransport([b"sensitive synthetic backend error"])
        status,body=self.gate(error).execute(AUTH,BODY)
        self.assertEqual(status,401)
        self.assertNotIn(b"sensitive",body)
        self.assertTrue(error.closed)
    def test_overall_deadline_even_frequently_refreshed(self):
        self.arm()
        def slow():
            self.clock.advance(10_000_000_000);self.store.publish("ALLOW",4);return b'x'
        t=MockTransport([slow]*6)
        self.denied(self.gate(t),504)
        self.assertEqual(t.starts,1);self.assertTrue(t.closed)
if __name__=="__main__":unittest.main()

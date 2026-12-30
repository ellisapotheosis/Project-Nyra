import concurrent.futures
import copy
from pathlib import Path
import tempfile
import unittest
import owner_handoff as h

TASK='review-e17-new'
TEXT='Synthetic E17 is duplicated. Synthetic L9 opted out. Tenant B must be denied.'

def response(task=TASK):
    return {'task_id':task,'findings':[{'id':'F1','finding':'Handle duplicate event once.',
        'evidence':'Synthetic E17 is duplicated.','suggested_test':'Check count equals one.'}]}

class LeaseTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name).resolve()/'private-ledger';self.root.mkdir(mode=0o700)
        self.store=h.LeaseStore(self.root);self.addCleanup(self.store.close)
    def prepare(self,task=TASK,data_class='public-sanitized'):
        return self.store.prepare(task,data_class,TEXT,1)
    def approve(self,task=TASK,data_class='public-sanitized'):
        digest=self.prepare(task,data_class)
        self.store.approve(task,digest,data_class,300,now=1000)
        return digest
    def claim(self,digest,task=TASK,site='oracle-dev',ready=True,now=1001):
        return self.store.mock_claim(task,digest,site,ready,now=now)
    def test_manifest_immutable_scope_and_hash(self):
        m=h.build_manifest(TASK,'public-sanitized',TEXT,1)
        self.assertEqual(m['owner'],'codex');self.assertEqual(m['model_alias'],'nyra-local')
        self.assertEqual(m['allowed_tools'],[]);self.assertFalse(m['nested_agents'])
        self.assertEqual(m['attempt_limit'],1)
        self.assertEqual(h.digest(m),h.digest(dict(reversed(list(m.items())))))
        for key,val in [('model_alias','paid'),('owner','model'),('allowed_tools',['shell']),
                        ('nested_agents',True),('attempt_limit',2),('timeout_seconds',500),
                        ('data_class','laptop-local'),('provider','other'),('paths',['/home']),
                        ('execution_site','other'),('result_visibility','public')]:
            bad=copy.deepcopy(m);bad[key]=val
            with self.subTest(key=key),self.assertRaises(h.Denied):h.validate_manifest(bad)
        with self.assertRaises(h.Denied):h.build_manifest('../evil','public-sanitized',TEXT,1)
        with self.assertRaises(h.Denied):h.build_manifest(TASK,'public-sanitized','x'*(h.MAX_INPUT+1),1)
        with self.assertRaises(h.Denied):h.decode(b'{"x":1,"x":2}')
    def test_unapproved_hash_classification_and_tamper_rejected(self):
        digest=self.prepare()
        with self.assertRaises(h.Denied):self.claim(digest)
        with self.assertRaises(h.Denied):self.store.approve(TASK,'0'*64,'public-sanitized',300,now=1000)
        with self.assertRaises(h.Denied):self.store.approve(TASK,digest,'laptop-local',300,now=1000)
        self.store.approve(TASK,digest,'public-sanitized',300,now=1000)
        path=self.root/TASK/'manifest.json';path.chmod(0o600)
        modified=h.build_manifest(TASK,'public-sanitized',TEXT+' Altered.',1);path.write_bytes(h.canonical(modified))
        with self.assertRaises(h.Denied):self.claim(digest)
        self.assertFalse((self.root/TASK/'terminal.json').exists())
    def test_expiry_and_timestamp_rollback_denied(self):
        digest=self.approve()
        for now in (999,1300):
            with self.assertRaises(h.Denied):self.claim(digest,now=now)
        self.assertFalse((self.root/TASK/'terminal.json').exists())
    def test_cancel_and_offline_are_terminal(self):
        digest=self.approve();self.store.cancel(TASK,digest,now=1001)
        with self.assertRaises(h.Denied):self.claim(digest)
        d=self.approve('offline-task');self.assertEqual(self.claim(d,'offline-task',ready=False)['status'],'offline-no-execution')
        with self.assertRaises(h.Denied):self.claim(d,'offline-task')
    def test_claim_one_use_and_concurrent_conflict(self):
        digest=self.approve()
        def one(_):
            try:return self.claim(digest)['status']
            except h.Denied:return 'denied'
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            self.assertCountEqual(list(pool.map(one,range(2))),['mock-consumed','denied'])
        with self.assertRaises(h.Denied):self.claim(digest)
        with self.assertRaises(h.Denied):self.store.prepare(TASK,'public-sanitized',TEXT,1)
        with self.assertRaises(h.Denied):self.store.cancel(TASK,digest,now=1002)
    def test_private_site_and_no_cloud_parent(self):
        digest=self.approve('local-only-task','laptop-local');m=self.store.review('local-only-task')
        self.assertEqual(m['owner'],'owner-local');self.assertEqual(m['model_alias'],'nyra-private')
        self.assertEqual(m['result_visibility'],'owner-local-only')
        with self.assertRaises(h.Denied):self.claim(digest,'local-only-task',site='oracle-dev')
        self.assertEqual(self.claim(digest,'local-only-task',site='laptop-local')['status'],'mock-consumed')
        r=self.store.mock_result('local-only-task',digest,h.canonical(response('local-only-task')),now=1002)
        self.assertEqual(r['status'],'mock-accepted');self.assertNotIn('findings',r)
    def test_result_validates_literal_evidence_and_schema(self):
        m=h.build_manifest(TASK,'public-sanitized',TEXT,1)
        self.assertEqual(h.validate_output(m,h.canonical(response()))['findings'][0]['evidence'],'Synthetic E17 is duplicated.')
        for bad in ({**response(),'tool_calls':[]},response('wrong-task'),
                    {'task_id':TASK,'findings':[{'id':'F1','finding':'x','evidence':'invented','suggested_test':'x'}]},
                    {'task_id':TASK,'findings':response()['findings']*2}):
            with self.assertRaises(h.Denied):h.validate_output(m,h.canonical(bad))
    def test_result_one_attempt_invalid_output_not_retained(self):
        digest=self.approve();self.claim(digest)
        failed=self.store.mock_result(TASK,digest,b'{"task_id":"secret-canary"}',now=1002)
        self.assertEqual(failed['status'],'mock-rejected-no-replay')
        self.assertNotIn('secret-canary',(self.root/TASK/'result.json').read_text())
        with self.assertRaises(h.Denied):self.store.mock_result(TASK,digest,h.canonical(response()),now=1003)
        with self.assertRaises(h.Denied):self.claim(digest)
    def test_result_requires_claim_and_timeout(self):
        digest=self.approve()
        with self.assertRaises(h.Denied):self.store.mock_result(TASK,digest,h.canonical(response()),now=1001)
        self.claim(digest)
        r=self.store.mock_result(TASK,digest,h.canonical(response()),now=1122)
        self.assertEqual(r['status'],'mock-rejected-no-replay')
    def test_symlink_and_group_readable_root_denied(self):
        link=Path(self.temp.name)/'link';link.symlink_to(self.root,target_is_directory=True)
        with self.assertRaises(h.Denied):h.LeaseStore(link)
        unsafe=Path(self.temp.name)/'unsafe';unsafe.mkdir(mode=0o755)
        with self.assertRaises(h.Denied):h.LeaseStore(unsafe)
        self.prepare();path=self.root/TASK/'manifest.json';path.unlink();path.symlink_to('/dev/null')
        with self.assertRaises(h.Denied):self.store.review(TASK)

if __name__=='__main__':unittest.main()

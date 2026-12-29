"""Synthetic regression tests; never run a model, network or Windows command."""
import contextlib
import hashlib
import importlib
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import MagicMock, patch

import asset_verify
import benchmark_text_low as benchmark
import prepare_runtime
import manage_text_canary as manage

GOOD = b'approved asset'
DIGEST = hashlib.sha256(GOOD).hexdigest()
EXACT = '{"events":1,"outbound":0,"second_tenant_denied":true}'
LAUNCHERS = ('launch_text_canary_dio_proof', 'launch_text_canary_dio_proof_4k',
             'launch_text_canary_dio_proof_8k')


def put(path, data):
    path.write_bytes(data)
    path.chmod(0o600)


class ReceiptTests(unittest.TestCase):
    def test_receipt_reuses_only_verified_descriptor_fingerprint(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'asset'
            put(p, GOOD)
            status, verified = asset_verify.verify_asset(p, DIGEST, len(GOOD))
            self.assertEqual(status, 'verified hash')
            self.assertEqual(verified, asset_verify.fingerprint(p))
            self.assertEqual(asset_verify.verify_asset(p, DIGEST), ('verified receipt', verified))

    def test_replacement_during_hash_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'asset'
            put(p, GOOD)
            original = hashlib.file_digest

            def swap_after_read(fd, algorithm):
                result = original(fd, algorithm)
                q = p.with_name('replacement')
                put(q, b'wrong contents')
                os.replace(q, p)
                return result

            with patch.object(hashlib, 'file_digest', side_effect=swap_after_read):
                with self.assertRaises(ValueError):
                    asset_verify.verify_asset(p, DIGEST)
            self.assertFalse(asset_verify.receipt(p).exists())

    def test_cannot_bless_new_fingerprint_with_old_hash(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'asset'
            put(p, GOOD)
            verified = asset_verify.hash_file(p, DIGEST)
            put(p, b'wrong contents')
            with self.assertRaises(ValueError):
                asset_verify.record_verified(p, DIGEST, verified)
            self.assertFalse(asset_verify.receipt(p).exists())

    def test_replacement_after_receipt_check_leaves_stale_receipt(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'asset'
            put(p, GOOD)
            verified = asset_verify.hash_file(p, DIGEST)

            def change(path):
                put(p, b'wrong contents')
                return {}

            with patch.object(asset_verify, '_read', side_effect=change):
                asset_verify.record_verified(p, DIGEST, verified)
            receipt = json.loads(asset_verify.receipt(p).read_text())
            self.assertEqual(receipt[p.name]['fingerprint'], verified)
            with self.assertRaises(ValueError):
                asset_verify.verify_asset(p, DIGEST)

    def test_replacement_during_cached_receipt_read_not_accepted(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'asset'
            put(p,GOOD)
            asset_verify.verify_asset(p,DIGEST)
            read=asset_verify._read
            def replace_after_read(path):
                entry=read(path)
                put(p,b'wrong contents')
                return entry
            with patch.object(asset_verify,'_read',side_effect=replace_after_read):
                with self.assertRaises(ValueError):
                    asset_verify.verify_asset(p,DIGEST)

    def test_prepare_returns_verified_size_not_later_stat(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'approved'
            put(p, GOOD)
            with patch.object(prepare_runtime, 'P', Path(d)), patch.object(prepare_runtime, 'A', {'approved': (len(GOOD), DIGEST)}):
                self.assertEqual(prepare_runtime.verify()['approved']['bytes'], len(GOOD))


class BenchmarkTests(unittest.TestCase):
    def test_exact_types_and_unique_fields(self):
        self.assertTrue(benchmark.exact_result(EXACT))
        for invalid in (
            '{"events":true,"outbound":0,"second_tenant_denied":true}',
            '{"events":1.0,"outbound":0,"second_tenant_denied":true}',
            '{"events":1,"outbound":false,"second_tenant_denied":true}',
            '{"events":1,"outbound":0,"second_tenant_denied":1}',
            '{"events":1,"events":1,"outbound":0,"second_tenant_denied":true}',
            '{"events":1,"outbound":0,"second_tenant_denied":true,"extra":null}',
            'null',
        ):
            self.assertFalse(benchmark.exact_result(invalid), invalid)

    def test_failed_tool_call_persists_failure_and_exits_nonzero(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            put(p / 'runtime-key.local', b'synthetic-key')
            reply = io.BytesIO(json.dumps({'data': [{'id': benchmark.MODEL}]}).encode())
            with patch.object(benchmark, 'P', p), patch.object(benchmark, 'status', return_value=401), \
                 patch.object(benchmark, 'request', return_value=reply), \
                 patch.object(benchmark, 'stream', side_effect=[(EXACT, [], {}), ('', [{'name': 'report_review', 'arguments': '{"events":1,"outbound":false,"second_tenant_denied":true}'}], {})]), \
                 contextlib.redirect_stdout(io.StringIO()):
                with self.assertRaisesRegex(SystemExit, 'Tool-call gate failed'):
                    benchmark.main()
            self.assertFalse(json.loads((p / 'text-benchmark-low.json').read_text())['tool_call']['passed'])


class LauncherTests(unittest.TestCase):
    @contextlib.contextmanager
    def fixture(self, name):
        module = importlib.import_module(name)
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            runtime = p / 'runtime-b13793'
            runtime.mkdir()
            put(runtime / 'llama-server', b'fixture')
            put(p / 'runtime-key.local', b'synthetic-key')
            put(p / 'runtime-verified.json', json.dumps({'server': 'runtime-b13793/llama-server', 'library_path': '/unused'}).encode())
            put(p / 'Muse-Glimmer-1.5-30B-Abliterated-INT4-Q4_K.gguf', b'fixture')
            flags = b'--fit-target --fit --jinja --no-ui --no-agent --ctx-size --parallel --api-key-file --alias --batch-size --ubatch-size --load-mode --lazy-mode --verbosity'
            proc = MagicMock(pid=12345, returncode=-15)
            proc.poll.return_value = None
            with contextlib.ExitStack() as stack:
                stack.enter_context(patch.object(module, 'P', p))
                stack.enter_context(patch.object(module, 'windows', return_value={'AvailableMBytes': 16000, 'PagesInputPersec': 0, 'PagesOutputPersec': 0}))
                stack.enter_context(patch.object(module, 'gpu', return_value=(0, 24000, 30)))
                stack.enter_context(patch.object(module, 'swap', return_value={'pswpin': 0, 'pswpout': 0}))
                stack.enter_context(patch.object(module.socket, 'socket'))
                stack.enter_context(patch.object(module.subprocess, 'run', return_value=MagicMock(stdout=flags, stderr=b'')))
                spawn = stack.enter_context(patch.object(module.subprocess, 'Popen', return_value=proc))
                stack.enter_context(contextlib.redirect_stdout(io.StringIO()))
                yield module, p, spawn, proc

    def test_stale_pid_or_log_prevents_spawn_all_launchers(self):
        for name in LAUNCHERS:
            for stale in ('runtime-dio-proof.pid', 'runtime-text-server-dio-proof.log'):
                with self.subTest(name=name, stale=stale), self.fixture(name) as (module, p, spawn, proc):
                    put(p / stale, b'preserve')
                    with self.assertRaisesRegex(ValueError, 'Existing runtime'):
                        module.main()
                    spawn.assert_not_called()
                    self.assertEqual((p / stale).read_bytes(), b'preserve')

    def test_pid_flush_failure_terminates_exact_spawn_all_launchers(self):
        for name in LAUNCHERS:
            with self.subTest(name=name), self.fixture(name) as (module, p, spawn, proc):
                with patch.object(module.os, 'fsync', side_effect=OSError('fixture')):
                    with self.assertRaises(SystemExit):
                        module.main()
                self.assertTrue((p / 'runtime-dio-proof.pid').exists())
                self.assertTrue((p / 'runtime-text-server-dio-proof.log').exists())
                spawn.assert_called_once()
                proc.terminate.assert_called_once()
                proc.wait.assert_called_once_with(timeout=30)

    def test_post_spawn_setup_failure_terminates_all_launchers(self):
        for name in LAUNCHERS:
            with self.subTest(name=name), self.fixture(name) as (module, p, spawn, proc):
                with patch.object(module.threading, 'Thread', side_effect=RuntimeError('fixture')):
                    with self.assertRaises(SystemExit):
                        module.main()
                spawn.assert_called_once()
                proc.terminate.assert_called_once()
                proc.wait.assert_called_once_with(timeout=30)


class ManualLifecycleTests(unittest.TestCase):
    def test_guard_waits_for_activation_or_eof(self):
        for name in LAUNCHERS:
            module=importlib.import_module(name)
            for released in (True,False):
                with self.subTest(name=name,released=released):
                    r,w=os.pipe()
                    if released:os.write(w,b'1')
                    os.close(w)
                    with patch.dict(os.environ,{'NYRA_GUARD_START_FD':str(r)}):
                        if released:module.await_start_gate()
                        else:
                            with self.assertRaisesRegex(ValueError,'did not confirm'):
                                module.await_start_gate()

    def test_manual_stale_pid_or_log_never_spawns(self):
        for stale in (manage.GUARD,'runtime-guard-dio-proof.log'):
            with self.subTest(stale=stale), tempfile.TemporaryDirectory() as d:
                p=Path(d)
                put(p/stale,b'preserved')
                with patch.object(manage,'P',p), patch.object(manage.subprocess,'Popen') as spawn:
                    with self.assertRaises(FileExistsError):
                        manage.start_guard()
                    spawn.assert_not_called()
                self.assertEqual((p/stale).read_bytes(),b'preserved')

    def test_manual_pid_fsync_failure_closes_gate_before_wait(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)
            proc=MagicMock(pid=12345)
            proc.poll.return_value=None
            inherited=[]
            def spawn(*args,**kwargs):
                self.assertTrue((p/manage.GUARD).exists())
                self.assertTrue((p/'runtime-guard-dio-proof.log').exists())
                inherited.append(os.dup(kwargs['pass_fds'][0]))
                return proc
            try:
                with patch.object(manage,'P',p),patch.object(manage.subprocess,'Popen',side_effect=spawn),patch.object(manage.os,'fsync',side_effect=OSError('fixture')):
                    with self.assertRaises(OSError):
                        manage.start_guard()
                self.assertEqual(os.read(inherited[0],1),b'')
                proc.wait.assert_called_once_with(timeout=5)
                proc.terminate.assert_not_called()
            finally:
                for fd in inherited:os.close(fd)

    def test_manual_pid_durable_before_gate_release(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)
            proc=MagicMock(pid=12345)
            inherited=[]
            def spawn(*args,**kwargs):
                self.assertEqual((p/manage.GUARD).read_bytes(),b'')
                inherited.append(os.dup(kwargs['pass_fds'][0]))
                return proc
            try:
                with patch.object(manage,'P',p),patch.object(manage.subprocess,'Popen',side_effect=spawn):
                    manage.start_guard()
                self.assertEqual((p/manage.GUARD).read_text(),'12345')
                self.assertEqual(os.read(inherited[0],1),b'1')
            finally:
                for fd in inherited:os.close(fd)


if __name__ == '__main__':
    unittest.main()

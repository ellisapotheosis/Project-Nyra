import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import gpu_jobs as jobs

class QueueTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.db = Path(self.tmp.name) / 'jobs.sqlite3'
        self.queue = jobs.Queue(self.db)

    def test_deduplicates_pending_idempotency_key(self):
        first = self.queue.submit('nyra-standard-v1', 'mesh', 'nyra-mesh-v1')
        self.assertEqual(first, self.queue.submit('nyra-standard-v1', 'mesh', 'nyra-mesh-v1'))
        with self.assertRaises(ValueError):
            self.queue.submit('nyra-standard-v1', 'rig', 'nyra-mesh-v1')

    def test_rejects_arbitrary_commands_and_paths(self):
        for asset, stage in [('../../private', 'mesh'), ('nyra', 'curl secret'), ('nyra', 'shell')]:
            with self.subTest(asset=asset, stage=stage):
                with self.assertRaises(ValueError):
                    self.queue.submit(asset, stage, 'key')

    def test_preflight_blocks_if_free_gpu_cannot_fit_budget(self):
        job = self.queue.submit('nyra', 'mesh', 'mesh-1')
        with self.assertRaises(ValueError):
            self.queue.claim(job, free_mib=1000)
        self.assertEqual(self.queue.list()[0]['status'], 'pending')

    def test_concurrent_claims_only_one_succeeds(self):
        first = self.queue.submit('nyra', 'rig', 'rig-1')
        second = self.queue.submit('nyra', 'motion', 'motion-1')
        def claim(job):
            try:
                return jobs.Queue(self.db).claim(job, free_mib=24000)
            except ValueError:
                return None
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(claim, [first, second]))
        self.assertEqual(sum(result is not None for result in results), 1)
        self.assertEqual(sum(row['status']=='active' for row in self.queue.list()), 1)

    def test_claim_token_and_no_auto_reclaim(self):
        a = self.queue.submit('nyra', 'mesh', 'mesh-1')
        b = self.queue.submit('nyra', 'rig', 'rig-1')
        lease = self.queue.claim(a, free_mib=24000)
        with self.assertRaises(ValueError):
            self.queue.finish(a, 'wrong-token', 'complete')
        with self.assertRaises(ValueError):
            jobs.Queue(self.db).claim(b, free_mib=24000)
        self.queue.finish(a, lease, 'complete')
        self.assertIsNotNone(self.queue.claim(b, free_mib=24000))
        self.assertNotIn('lease', self.queue.list()[0])

    def test_recovery_requires_explicit_confirmation(self):
        a = self.queue.submit('nyra', 'mesh', 'mesh-1')
        self.queue.claim(a, free_mib=24000)
        with self.assertRaises(ValueError):
            self.queue.recover(a, confirmed=False)
        self.queue.recover(a, confirmed=True)
        self.assertEqual(self.queue.list()[0]['status'], 'interrupted')

    def test_gpu_parser_requires_single_supported_gpu(self):
        row = jobs.parse_gpu('NVIDIA GeForce RTX 5090 Laptop GPU, 24576, 23000, 599.0\n')
        self.assertEqual(row['free_mib'], 23000)
        for bad in ('NVIDIA GeForce RTX 4090, 24576, 23000, 599', 'NVIDIA GeForce RTX 5090, 32768, 30000, 599', 'NVIDIA GeForce RTX 5090 Laptop GPU, 32768, 30000, 599', '', 'NVIDIA, 24576, N/A, 599', 'NVIDIA, 24576, 26000, 599', 'NVIDIA, 24576, 20000, 599\nNVIDIA, 24576, 20000,599'):
            with self.assertRaises(ValueError):
                jobs.parse_gpu(bad)

if __name__ == '__main__':
    unittest.main()

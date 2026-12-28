import os
import tempfile
import unittest
from pathlib import Path
from private_preflight import check, parse_env

SYNTHETIC = 'NYRA_PRIVATE_MASTER_KEY=sk-' + 'x'*64 + '\nNYRA_PRIVATE_MODEL=openai/fixture:local\n'

class PreflightTests(unittest.TestCase):
    def test_safe_shape_only(self):
        self.assertEqual(set(parse_env(SYNTHETIC, 'openai/fixture:local')), {'NYRA_PRIVATE_MASTER_KEY','NYRA_PRIVATE_MODEL'})
    def test_deny_provider_override_cloud_or_extra_secret(self):
        for model in ('openrouter/fixture:free','openai/fixture:cloud','openai/fixture-cloud','openai/*','openai/../fixture','openai/https://fixture','openai/fixture:other'):
            with self.subTest(model=model), self.assertRaises(ValueError):
                parse_env(SYNTHETIC.replace('openai/fixture:local',model),'openai/fixture:local')
        with self.assertRaises(ValueError): parse_env(SYNTHETIC+'OPENAI_API_KEY=synthetic\n','openai/fixture:local')
    def test_deny_duplicates_weak_key_and_injection(self):
        for raw in (SYNTHETIC + 'NYRA_PRIVATE_MODEL=openai/fixture:local\n', SYNTHETIC.replace('sk-'+'x'*64,'short'), SYNTHETIC.replace('openai/fixture:local','$(echo bad)'), SYNTHETIC.replace('openai/fixture:local','openai/fixture:local # comment')):
            with self.assertRaises(ValueError): parse_env(raw, 'openai/fixture:local')
    @unittest.skipIf(os.name != 'posix', 'POSIX owner-only gate')
    def test_protected_regular_file_only(self):
        with tempfile.TemporaryDirectory() as d:
            file=Path(d)/'env';file.write_text(SYNTHETIC);file.chmod(0o600)
            self.assertIsNone(check(file,'openai/fixture:local'))
            link=Path(d)/'link';link.symlink_to(file)
            with self.assertRaises(OSError): check(link,'openai/fixture:local')
            file.chmod(0o644)
            with self.assertRaises(ValueError): check(file,'openai/fixture:local')

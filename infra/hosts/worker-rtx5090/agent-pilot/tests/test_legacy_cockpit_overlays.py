"""Offline guard against launching historical duplicate cockpit/switcher overlays."""
from hashlib import sha256
from pathlib import Path
import unittest

HOST = Path(__file__).resolve().parents[2]
EXPECTED = {
    "docker-compose.nerve-local.yml": "8afffc265fd98eedcc8ce379aba44b798f456236940566a086f260dff2ad4b23",
    "docker-compose.nerve.yml": "b9f32f1cafc6bea8ea8e7212581b55b470ceb2bb97921f134fd837dbbc2dbcc6",
    "docker-compose.model-switcher.yml": "160b667f099c1caffdc5bfb63f362cdd326d6a6ef405baa3b34940af35c20bba",
}

class LegacyCockpitGuardTest(unittest.TestCase):
    def test_historical_originals_unchanged(self):
        for name,digest in EXPECTED.items():
            with self.subTest(name=name):
                self.assertEqual(sha256((HOST/(name+".historical.txt")).read_bytes()).hexdigest(),digest)

    def test_legacy_paths_deny_start_and_expose_nothing(self):
        for name in EXPECTED:
            with self.subTest(name=name):
                text=(HOST/name).read_text()
                # Required interpolation errors before normal Compose startup.
                self.assertIn("${NYRA_LEGACY_COCKPIT_DISABLED_IMAGE:?",text)
                self.assertIn('profiles: ["legacy-cockpit-disabled"]',text)
                self.assertIn('entrypoint: ["/nyra-historical-overlay-disabled-never-run"]',text)
                self.assertIn("network_mode: none",text)
                self.assertIn('pull_policy: never',text)
                self.assertIn('restart: "no"',text)
                self.assertIn("read_only: true",text)
                for forbidden in ("ports:", "volumes:", "environment:", "depends_on:", "privileged:", "LITELLM_MASTER_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY"):
                    self.assertNotIn(forbidden,text)

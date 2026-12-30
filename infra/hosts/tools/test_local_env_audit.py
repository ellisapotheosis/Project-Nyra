import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).with_name("local_env_audit.py")
SECRET = "synthetic-unique-value-918273"

class Audit(unittest.TestCase):
    def setUp(self):
        self.t = tempfile.TemporaryDirectory()
        self.root = Path(self.t.name)
        self.host = self.root / "infra/hosts/oracle-vps"
        self.host.mkdir(parents=True)
        subprocess.run(["git", "init", "-q", str(self.root)], check=True)
        (self.root / ".gitignore").write_text(".env\n.env.*\n!*.example\n")
        self.target = self.host / ".env.dev-voice.local"
        self.source = self.root / "source.local"
        self.write("NYRA_KOKORO_BACKEND_KEY=" + SECRET + "\n")

    def tearDown(self):
        self.t.cleanup()

    def write(self, content, mode=0o600):
        self.source.write_text(content)
        self.source.chmod(mode)

    def call(self, *extra):
        r = subprocess.run([sys.executable, str(SCRIPT), "--repo-root", str(self.root),
                            "--role", "dev-voice", *extra], capture_output=True, text=True)
        self.assertNotIn(SECRET, r.stdout + r.stderr)
        return r

    def apply(self):
        return self.call("--apply", "--source", str(self.source))

    def test_audit_and_exclusive_copy(self):
        self.assertIn("absent", self.call().stdout)
        self.assertFalse(self.target.exists())
        self.assertEqual(self.apply().returncode, 0)
        self.assertEqual(self.target.stat().st_mode & 0o777, 0o600)
        self.assertEqual(self.target.read_bytes(), self.source.read_bytes())
        self.assertIn("NYRA_KOKORO_BACKEND_KEY", self.call().stdout)
        self.assertNotEqual(self.apply().returncode, 0)

    def test_bad_source_and_target(self):
        self.source.chmod(0o644)
        self.assertNotEqual(self.apply().returncode, 0)
        self.source.chmod(0o600)
        self.target.symlink_to(self.source)
        self.assertNotEqual(self.apply().returncode, 0)
        self.assertNotEqual(self.call().returncode, 0)
        self.target.unlink()
        real = self.root / "real"
        self.source.rename(real)
        self.source.symlink_to(real)
        self.assertNotEqual(self.apply().returncode, 0)

    def test_tracked_and_not_ignored(self):
        self.target.write_text("NYRA_KOKORO_BACKEND_KEY=" + SECRET)
        self.target.chmod(0o600)
        subprocess.run(["git", "-C", str(self.root), "add", "-f", str(self.target)], check=True)
        self.assertNotEqual(self.call().returncode, 0)
        subprocess.run(["git", "-C", str(self.root), "rm", "--cached", "-f", str(self.target)], check=True, stdout=subprocess.DEVNULL)
        self.target.unlink()
        (self.root / ".gitignore").write_text("nothing\n")
        self.assertNotEqual(self.apply().returncode, 0)

    def test_malformed_duplicate_unknown_missing_placeholders(self):
        for content in ("", "BAD_KEY=" + SECRET, "invalid-line", "NYRA_KOKORO_BACKEND_KEY=change_me",
                        "NYRA_KOKORO_BACKEND_KEY=" + SECRET + "\nNYRA_KOKORO_BACKEND_KEY=x",
                        "NYRA_KOKORO_BACKEND_KEY=$(touch foo)", "NYRA_KOKORO_BACKEND_KEY=\"abc\""):
            with self.subTest(content=content.split("=")[0]):
                self.write(content)
                self.assertNotEqual(self.apply().returncode, 0)
                self.assertFalse(self.target.exists())

    def test_worker_role_isolated(self):
        host = self.root / "infra/hosts/worker-rtx5090"
        host.mkdir()
        self.write("NYRA_PRIVATE_MASTER_KEY=" + SECRET + "\nNYRA_PRIVATE_MODEL=verified-local-model\nNYRA_DEV_MASTER_KEY=unpermitted")
        r = subprocess.run([sys.executable, str(SCRIPT), "--repo-root", str(self.root), "--role", "worker-private-pilot",
                            "--apply", "--source", str(self.source)], capture_output=True)
        self.assertNotEqual(r.returncode, 0)
        self.assertNotIn(SECRET.encode(), r.stdout+r.stderr)
        self.assertFalse((host/".env.private-pilot.local").exists())

if __name__ == "__main__":
    unittest.main()

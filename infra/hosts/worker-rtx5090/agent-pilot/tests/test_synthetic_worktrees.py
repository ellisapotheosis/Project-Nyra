"""Trusted deterministic baseline, NOT an agent/scheduler or an OS sandbox.

No production repo, providers, agent CLI, network, or real host data is used.
Separate Git trees prove path isolation only; real subprocess identities and
egress must be separately qualified on the actual host.
"""
from pathlib import Path
import os
import shutil
import subprocess
import tempfile
import unittest


GIT = shutil.which("git")


@unittest.skipUnless(GIT, "Git required for the synthetic worktree fixture")
class SyntheticWorktreeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="nyra-fixture-")
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.home = self.root / "home"
        self.home.mkdir(mode=0o700)
        self.source = self.root / "source"
        self.source.mkdir()
        self.crm = self.root / "worker-crm"
        self.web = self.root / "worker-web"
        self.env = {
            "PATH": os.defpath,
            "HOME": str(self.home),
            # Disable system/global Git config in this NEW synthetic repository;
            # not the real repository's hooks or Codex permissions.
            "GIT_CONFIG_NOSYSTEM": "1",
            "GIT_CONFIG_GLOBAL": str(self.home / "empty-config"),
            "GIT_TERMINAL_PROMPT": "0",
            "LANG": "C",
        }
        self.git(self.source, "init", "-q", "-b", "integration", "--template=")
        self.git(self.source, "config", "user.name", "Synthetic fixture")
        self.git(self.source, "config", "user.email", "fixture@example.invalid")
        (self.source / "crm.txt").write_text("duplicate=true\noutbound=1\n")
        (self.source / "web.txt").write_text("minimum_width=800\nreduced_motion=false\n")
        self.git(self.source, "add", "crm.txt", "web.txt")
        self.git(self.source, "commit", "-qm", "synthetic baseline")
        self.git(self.source, "worktree", "add", "-qb", "fixture-a", str(self.crm))
        self.git(self.source, "worktree", "add", "-qb", "fixture-b", str(self.web))

    def git(self, cwd, *args):
        result = subprocess.run(
            [GIT, *args], cwd=cwd, env=self.env, check=True,
            text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            timeout=10,
        )
        return result.stdout.strip()

    def test_independent_patches_integrate_only_at_parent(self):
        paths = {self.source.resolve(), self.crm.resolve(), self.web.resolve()}
        self.assertEqual(len(paths), 3)
        self.assertEqual(self.git(self.crm, "branch", "--show-current"), "fixture-a")
        self.assertEqual(self.git(self.web, "branch", "--show-current"), "fixture-b")
        (self.crm / "crm.txt").write_text("duplicate=false\noutbound=0\n")
        (self.web / "web.txt").write_text("minimum_width=320\nreduced_motion=true\n")
        self.assertEqual(self.git(self.crm, "diff", "--name-only"), "crm.txt")
        self.assertEqual(self.git(self.web, "diff", "--name-only"), "web.txt")
        self.assertIn("duplicate=true", (self.source / "crm.txt").read_text())
        self.assertIn("minimum_width=800", (self.source / "web.txt").read_text())
        # Fixed deterministic fixtures succeed. Parent alone integrates.
        self.git(self.crm, "commit", "-qam", "crm fixture A")
        self.git(self.web, "commit", "-qam", "web fixture B")
        self.git(self.source, "cherry-pick", "fixture-a")
        self.git(self.source, "cherry-pick", "fixture-b")
        self.assertEqual((self.source / "crm.txt").read_text(), "duplicate=false\noutbound=0\n")
        self.assertEqual((self.source / "web.txt").read_text(), "minimum_width=320\nreduced_motion=true\n")
        self.assertEqual(self.git(self.source, "status", "--porcelain"), "")

    def test_failed_or_cancelled_fixture_does_not_integrate(self):
        # A candidate can retain a failed diff without applying it to integration.
        (self.crm / "crm.txt").write_text("invalid candidate\n")
        failed_diff = self.git(self.crm, "diff", "--", "crm.txt")
        self.assertIn("invalid candidate", failed_diff)
        # B is intentionally never executed (cancelled before starting).
        self.assertEqual(self.git(self.web, "status", "--porcelain"), "")
        self.assertEqual(self.git(self.source, "status", "--porcelain"), "")
        self.assertEqual(self.git(self.source, "rev-list", "--count", "HEAD"), "1")
        self.assertIn("duplicate=true", (self.source / "crm.txt").read_text())


if __name__ == "__main__":
    unittest.main()

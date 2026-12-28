import copy
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import handoff


class HandoffTests(unittest.TestCase):
    def test_fixed_fixture_manifest(self):
        task = handoff.manifest("crm-e17-test")
        self.assertEqual(task["owner"], "codex")
        self.assertEqual(task["model_alias"], "nyra-local")
        self.assertEqual(task["attempt_limit"], 1)
        self.assertEqual(task["allowed_tools"], [])
        self.assertEqual(task["data_class"], "synthetic")
        self.assertEqual(task["allowed_input"], ["embedded_crm_fixture"])
        self.assertEqual(task["acceptance"], {"events": 1, "outbound": 0, "second_tenant_denied": True})

    def test_no_arbitrary_task_id_or_transcript(self):
        for bad in ("", "abc real borrower", "../private", "a"*65, "a\n"):
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    handoff.manifest(bad)

    def test_reference_fixture_really_checks_duplicate_opt_out_and_tenant(self):
        self.assertEqual(handoff.reference_acceptance(), {
            "events": 1, "outbound": 0, "second_tenant_denied": True,
        })
        self.assertNotEqual(handoff.seeded_acceptance(), handoff.reference_acceptance())

    def test_finding_validator_accepts_only_exact_schema_and_expected_evidence(self):
        verdict = handoff.example_response("crm-e17-test")
        self.assertEqual(handoff.validate_response("crm-e17-test", verdict)["finding_count"], 3)
        for key in ("event-count", "opt-out", "tenant-isolation"):
            with self.subTest(key=key):
                bad = copy.deepcopy(verdict)
                bad["findings"] = [f for f in bad["findings"] if f["id"] != key]
                with self.assertRaises(ValueError):
                    handoff.validate_response("crm-e17-test", bad)
        bad = copy.deepcopy(verdict)
        bad["extra"] = "CANARY_SECRET"
        with self.assertRaises(ValueError):
            handoff.validate_response("crm-e17-test", bad)

    def test_findings_are_not_executed_or_forwarded(self):
        verdict = handoff.example_response("crm-e17-test")
        verdict["findings"][0]["evidence"] = "CANARY_SECRET"
        with self.assertRaises(ValueError) as error:
            handoff.validate_response("crm-e17-test", verdict)
        self.assertNotIn("CANARY_SECRET", str(error.exception))

    def test_prepare_creates_private_empty_workdir_and_no_secrets(self):
        with tempfile.TemporaryDirectory(dir="/dev/shm" if Path("/dev/shm").is_dir() else None) as temp:
            root = Path(temp) / "pilot"
            handoff.prepare(root, "crm-e17-test")
            self.assertEqual(root.stat().st_mode & 0o777, 0o700)
            self.assertEqual([p.name for p in (root / "workspace").iterdir()], ["opencode.json"])
            prompt = (root / "prompt.txt").read_text()
            self.assertIn("E17", prompt)
            self.assertIn("L9", prompt)
            self.assertNotIn("NYRA_LOCAL_WORKER_KEY", prompt)
            self.assertEqual(json.loads((root / "manifest.json").read_text()), handoff.manifest("crm-e17-test"))
            with self.assertRaises(FileExistsError):
                handoff.prepare(root, "crm-e17-test")

    def test_prepare_refuses_workspace_under_repo(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / ".git").mkdir()
            with self.assertRaises(ValueError):
                handoff.prepare(root / "pilot", "crm-e17-test")


if __name__ == "__main__":
    unittest.main()

import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import handoff
import worker_runner


class RunnerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir="/dev/shm" if Path("/dev/shm").is_dir() else None)
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / "pilot"
        self.task = "crm-e17-test"
        handoff.prepare(self.root, self.task)
        self.binary = Path(self.temp.name) / "opencode"
        self.binary.write_text("#!/bin/sh\nexit 0\n")
        self.binary.chmod(0o700)
        self.digest = hashlib.sha256(self.binary.read_bytes()).hexdigest()

    def test_prepare_command_and_environment_exclude_inherited_tokens(self):
        with patch.dict("os.environ", {"OPENAI_API_KEY":"CANARY_SECRET",
                "HTTP_PROXY":"http://other.example", "NYRA_LOCAL_WORKER_KEY":"local-key"}):
            command, env = worker_runner.invocation(self.root, self.task, self.binary, self.digest)
        self.assertEqual(command[:3], [str(self.binary), "--standalone", "run"])
        self.assertEqual(command[3:-1], ["--format", "json", "--model", "nyra/nyra-local", "--archived", "--title", self.task])
        self.assertEqual(command[-1], handoff.prompt(self.task))
        self.assertEqual(env["NYRA_LOCAL_WORKER_KEY"], "local-key")
        self.assertNotIn("OPENAI_API_KEY", env)
        self.assertNotIn("HTTP_PROXY", env)
        self.assertNotIn("CANARY_SECRET", json.dumps(command))
        self.assertNotIn("local-key", json.dumps(command))
        self.assertEqual(env["HOME"], str(self.root/"home"))

    def test_pinned_ndjson_one_step(self):
        events = self.root/"events.ndjson"
        def event(kind, **extra):
            return {"type": kind, "sessionID": "synthetic", "part": {
                "sessionID": "synthetic", "messageID": "m", **extra}}
        rows = [event("step_start"), event("text", type="text",
            text=json.dumps(handoff.example_response(self.task))),
            event("step_finish", reason="stop")]
        events.write_text("\n".join(map(json.dumps, rows)))
        events.chmod(0o600)
        self.assertEqual(worker_runner._event_response(events), handoff.example_response(self.task))
        for extra in [event("retry"), event("tool_use"), event("step_start"),
                {"type":"text","sessionID":"other","part":{"sessionID":"other","messageID":"m","type":"text","text":"test"}}]:
            events.write_text("\n".join(map(json.dumps, rows+[extra])))
            with self.assertRaises(ValueError):
                worker_runner._event_response(events)

    def test_wrong_binary_hash_blocks_before_launch(self):
        with patch.dict("os.environ", {"NYRA_LOCAL_WORKER_KEY":"local-key"}):
            with self.assertRaises(ValueError):
                worker_runner.invocation(self.root, self.task, self.binary, "f"*64)

    def test_config_or_prompt_change_blocks_before_launch(self):
        with patch.dict("os.environ", {"NYRA_LOCAL_WORKER_KEY":"local-key"}):
            (self.root/"prompt.txt").write_text("private data")
            with self.assertRaises(ValueError):
                worker_runner.invocation(self.root, self.task, self.binary, self.digest)

    def test_nonempty_workspace_blocks_before_launch(self):
        with patch.dict("os.environ", {"NYRA_LOCAL_WORKER_KEY":"local-key"}):
            (self.root/"workspace"/"transcript.txt").write_text("CANARY")
            with self.assertRaises(ValueError):
                worker_runner.invocation(self.root, self.task, self.binary, self.digest)

    def test_missing_isolation_approval_never_calls_process(self):
        with patch("worker_runner.subprocess.Popen") as launch:
            with self.assertRaises(ValueError):
                worker_runner.run(self.root, self.task, self.binary, self.digest,
                                  None, False)
            launch.assert_not_called()


if __name__ == "__main__":
    unittest.main()

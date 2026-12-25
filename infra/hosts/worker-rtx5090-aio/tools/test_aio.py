import contextlib
import io
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from threading import Thread
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from aio_preflight import main, private_config, snapshot
from benchmark_local import measure_text, measure_tool


class AioTests(unittest.TestCase):
    def test_missing_core_fails_and_never_substitutes(self):
        with tempfile.TemporaryDirectory() as t, contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(main(["check-core", "--root", t]), 2)
            self.assertIn("missing", out.getvalue())

    def test_present_core_and_missing_npu_are_separate(self):
        with tempfile.TemporaryDirectory() as t, contextlib.redirect_stdout(io.StringIO()):
            for role in ("worker", "oracle-vps"):
                (Path(t) / f"docker-compose.{role}.yml").touch()
            self.assertEqual(main(["check-core", "--root", t]), 0)
            self.assertEqual(main(["check-npu", "--root", t]), 2)

    def test_snapshot_handles_no_gpu_or_driver(self):
        def missing(*args, **kwargs):
            raise FileNotFoundError
        self.assertIsNone(snapshot(missing)["gpu_rows"])

    def test_config_has_one_alias_no_cloud_and_no_retries(self):
        cfg = private_config("qwen3.8:27b", 11434)
        self.assertEqual(len(cfg["model_list"]), 1)
        self.assertEqual(cfg["model_list"][0]["model_name"], "nyra-private")
        self.assertEqual(cfg["model_list"][0]["litellm_params"]["api_base"], "http://127.0.0.1:11434/v1")
        self.assertEqual(cfg["litellm_settings"]["num_retries"], 0)
        self.assertNotIn("fallbacks", cfg["litellm_settings"])

    def test_config_rejects_model_uri_and_wildcards(self):
        for name in ("https://notlocal.example/model", "*", "../outside", "foreign\nmodel"):
            with self.subTest(name=name), self.assertRaises(ValueError):
                private_config(name, 11434)

    def test_make_refuses_legacy_commands_before_docker(self):
        local = Path(__file__).resolve().parents[1]
        for target in ("up", "down"):
            result = subprocess.run(["make", "-C", str(local), target, "AIO_ALLOW_HISTORICAL=0"],
                                    capture_output=True, text=True, timeout=5, env=os.environ.copy())
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("Historical or broad operation disabled", result.stderr)

    def test_benchmark_on_loopback_mock(self):
        # No model inference, outbound calls, or provider credentials.
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                import json
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                self.send_response(200)
                self.end_headers()
                if body["stream"]:
                    self.wfile.write(b'data: {"choices":[{"delta":{"content":"workshop"}}]}\n\n'
                                     b'data: {"choices":[],"usage":{"completion_tokens":2}}\n\n'
                                     b'data: [DONE]\n\n')
                else:
                    payload = {"choices": [{"message": {"tool_calls": [{"function": {
                        "name": "record_color", "arguments": '{"color":"blue"}',
                    }}]}}]}
                    self.wfile.write(json.dumps(payload).encode())
        with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                samples = measure_text("test", server.server_port, 1, None)
                self.assertEqual(samples["output_tokens"], 2)
                self.assertTrue(measure_tool("test", server.server_port, None))
            finally:
                server.shutdown()
                thread.join(2)


if __name__ == "__main__":
    unittest.main()

"""Synthetic guard contract; no provider or production database access."""
import http.client
import json
import pathlib
import subprocess
import sys
import threading
import unittest
from legacy_denial_guard import ALIVE, BODY, Handler, Server


class DenialTests(unittest.TestCase):
    def setUp(self):
        self.server = Server(("127.0.0.1", 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=5)

    def request(self, method, path, body=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=3)
        try:
            conn.request(method, path, body=body, headers={"Authorization": "Bearer synthetic-invalid"})
            response = conn.getresponse()
            return response.status, response.read(), response.getheader("Cache-Control")
        finally:
            conn.close()

    def test_only_liveness_available(self):
        status, body, cache = self.request("GET", "/health/liveliness")
        self.assertEqual((status, body, cache), (200, ALIVE, "no-store"))
        self.assertFalse(json.loads(body)["inference_available"])
        self.assertEqual(self.request("HEAD", "/health/liveliness"), (200, b"", "no-store"))
        self.assertEqual(self.request("GET", "/health/liveliness?x=1")[0], 503)

    def test_no_model_or_tool_route_and_no_echo(self):
        marker = b'{"model":"gpt-*","fallbacks":["paid"],"api_base":"https://example.invalid","input":"SYNTHETIC_CANARY"}'
        for method, path in (
            ("GET", "/v1/models"), ("POST", "/v1/chat/completions"),
            ("POST", "/v1/embeddings"), ("POST", "/v1/responses"),
            ("POST", "/backend-api/codex"), ("POST", "/mcp"),
            ("POST", "/key/generate"), ("GET", "/health"), ("GET", "/ui"),
            ("DELETE", "/model/delete"), ("CONNECT", "example.invalid:443"),
        ):
            with self.subTest(method=method, path=path):
                status, body, cache = self.request(method, path, marker)
                self.assertEqual((status, body, cache), (503, BODY, "no-store"))
                self.assertNotIn(b"SYNTHETIC_CANARY", body)


@unittest.skipUnless(sys.platform.startswith("linux"), "Linux libseccomp required")
class EgressTests(unittest.TestCase):
    def test_filter_in_child(self):
        code = """import errno,socket
from legacy_denial_guard import install_egress_filter, must_deny
s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
install_egress_filter()
must_deny(lambda: socket.socket(socket.AF_INET, socket.SOCK_STREAM))
must_deny(lambda: socket.socket(socket.AF_INET6, socket.SOCK_STREAM))
must_deny(lambda: socket.socket(socket.AF_INET, socket.SOCK_DGRAM))
must_deny(lambda: s.connect(('127.0.0.1', 1)))
s.close()
"""
        p = subprocess.run([sys.executable, "-c", code], cwd=pathlib.Path(__file__).parent, capture_output=True, timeout=10)
        self.assertEqual(p.returncode, 0, p.stderr.decode(errors="replace"))


if __name__ == "__main__":
    unittest.main()

"""Optional HTTP contract smoke with a checksum-verified standalone Caddy."""
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
from threading import Thread
import time
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from compose_split import HOSTS

OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))
TOKEN = "synthetic-edge-000000000000000000000000000000000"


@unittest.skipUnless(os.getenv("NYRA_AIO_CADDY_BIN"), "No standalone Caddy; gateway runtime fixture disabled.")
class InferenceEdgeTest(unittest.TestCase):
    def test_only_authenticated_inference_passes_and_token_is_not_forwarded(self):
        seen = []

        class Backend(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                self.rfile.read(int(self.headers.get("Content-Length", "0")))
                self.do_GET()

            def do_GET(self):
                seen.append((self.command, self.path, self.headers.get("Authorization")))
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps({"fixture": True}).encode())

        with tempfile.TemporaryDirectory() as tmp, ThreadingHTTPServer(("127.0.0.1", 0), Backend) as backend:
            thread = Thread(target=backend.serve_forever, daemon=True)
            thread.start()
            with socket.socket() as sock:
                sock.bind(("127.0.0.1", 0))
                edge_port = sock.getsockname()[1]
            text = (HOSTS / "worker-rtx5090" / "Caddyfile.aio").read_text()
            config = Path(tmp) / "Caddyfile"
            config.write_text(text.replace("http://:8080", f"http://127.0.0.1:{edge_port}")
                              .replace("ollama:11434", f"127.0.0.1:{backend.server_port}"))
            env = {k: os.environ[k] for k in ("PATH", "SystemRoot") if k in os.environ}
            env.update(HOME=tmp, XDG_DATA_HOME=tmp, XDG_CONFIG_HOME=tmp, NYRA_AIO_EDGE_TOKEN=TOKEN)
            proc = subprocess.Popen([os.environ["NYRA_AIO_CADDY_BIN"], "run", "--config", str(config)],
                                    env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            try:
                def status(path, method, token=None):
                    hdr = {"Authorization": "Bearer " + token} if token is not None else {}
                    req = urllib.request.Request(f"http://127.0.0.1:{edge_port}{path}",
                                                 method=method, headers=hdr,
                                                 data=b"{}" if method == "POST" else None)
                    try:
                        with OPENER.open(req, timeout=2) as reply:
                            return reply.status
                    except urllib.error.HTTPError as exc:
                        exc.close()
                        return exc.code

                until = time.monotonic() + 7
                while True:
                    try:
                        self.assertEqual(status("/healthz", "GET"), 404)
                        break
                    except urllib.error.URLError:
                        if time.monotonic() > until or proc.poll() is not None:
                            self.fail("Local fixture gateway did not start.")
                        time.sleep(0.05)
                self.assertEqual(status("/v1/chat/completions", "POST"), 404)
                self.assertEqual(status("/v1/chat/completions", "POST", "wrong"), 404)
                self.assertEqual(status("/api/pull", "POST", TOKEN), 404)
                self.assertEqual(status("/api/delete", "POST", TOKEN), 404)
                self.assertEqual(status("/v1/chat/completions", "GET", TOKEN), 404)
                self.assertEqual(status("/v1/chat/completions", "POST", TOKEN), 200)
                self.assertEqual(status("/v1/models", "GET", TOKEN), 200)
                self.assertEqual(seen, [("POST", "/v1/chat/completions", None), ("GET", "/v1/models", None)])
            finally:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait(timeout=3)
                backend.shutdown()
                thread.join(3)


if __name__ == "__main__":
    unittest.main()

"""Offline contract tests for the vLLM edge; optional actual Caddy fixtures."""
import os
import re
import unittest
from pathlib import Path

HOST = Path(__file__).resolve().parents[2] / "worker-rtx5090"


class StaticContract(unittest.TestCase):
    def test_fixed_candidates(self):
        old = (HOST / "Caddyfile.vllm-pilot").read_text()
        new = (HOST / "Caddyfile.glimmer-pilot").read_text()
        self.assertEqual(new, old.replace("host.docker.internal:8000", "host.docker.internal:21436"))
        for cfg, target in ((old, "host.docker.internal:8000"), (new, "host.docker.internal:21436")):
            self.assertEqual(re.findall(r"reverse_proxy (\S+)", cfg), [target, target])
            self.assertEqual(cfg.count('header Authorization "Bearer {$NYRA_AIO_EDGE_TOKEN}"'), 2)
            self.assertEqual(cfg.count("header_up -Authorization"), 2)
            self.assertIn("max_size 2MB", cfg)
            self.assertIn("respond 404", cfg)
            self.assertNotIn("ollama:", cfg)

    def test_isolated_edge(self):
        compose = (HOST / "docker-compose.vllm-edge-pilot.yml").read_text()
        self.assertIn('127.0.0.1:21435:8080', compose)
        self.assertIn('pull_policy: never', compose)
        self.assertNotIn("depends_on:", compose)
        self.assertNotIn("nvidia", compose)
        self.assertIn("profiles: [vllm-edge-pilot]", compose)
        self.assertIn("create_host_path: false", compose)
        self.assertNotIn("ollama:", compose)
        override = (HOST / "docker-compose.glimmer-edge-pilot.override.yml").read_text()
        self.assertIn("Caddyfile.glimmer-pilot", override)
        self.assertNotIn("ports:", override)

import json
import http.client
import socket
import subprocess
import tempfile
import time
from threading import Thread
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import urllib.request
import urllib.error

TOKEN = "synthetic-edge-000000000000000000000000000000"
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))

@unittest.skipUnless(os.getenv("NYRA_AIO_CADDY_BIN"), "No checksum-reviewed Caddy executable")
class RuntimeContract(unittest.TestCase):
    def test_both_fixed_targets(self):
        for name, target in (("Caddyfile.vllm-pilot", "host.docker.internal:8000"),
                             ("Caddyfile.glimmer-pilot", "host.docker.internal:21436")):
            with self.subTest(name=name):
                self.check_edge(name, target)

    def check_edge(self, name, target):
        seen = []
        class Backend(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass
            def do_POST(self):
                self.rfile.read(int(self.headers.get("Content-Length", "0")))
                self.do_GET()
            def do_GET(self):
                seen.append((self.command, self.path, {k.lower() for k in self.headers.keys()}))
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps({"fixture": True}).encode())
        with tempfile.TemporaryDirectory() as tmp, ThreadingHTTPServer(("127.0.0.1", 0), Backend) as backend:
            thread = Thread(target=backend.serve_forever, daemon=True)
            thread.start()
            with socket.socket() as sock:
                sock.bind(("127.0.0.1", 0))
                edge_port = sock.getsockname()[1]
            cfg = (HOST / name).read_text().replace("http://:8080", f"http://127.0.0.1:{edge_port}").replace(target, f"127.0.0.1:{backend.server_port}")
            path = Path(tmp) / "Caddyfile"
            path.write_text(cfg)
            env = {k: os.environ[k] for k in ("PATH", "SystemRoot") if k in os.environ}
            env.update(HOME=tmp, XDG_CONFIG_HOME=tmp, XDG_DATA_HOME=tmp, NYRA_AIO_EDGE_TOKEN=TOKEN)
            proc = subprocess.Popen([os.environ["NYRA_AIO_CADDY_BIN"], "run", "--config", str(path)],
                                    env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            def status(path, method="GET", token=None, body=None):
                headers = {"X-LiteLLM-Api-Key":"synthetic", "Cookie":"synthetic", "ChatGPT-Account-Id":"synthetic"}
                if token is not None:
                    headers["Authorization"] = "Bearer " + token
                req = urllib.request.Request(f"http://127.0.0.1:{edge_port}{path}", method=method, headers=headers,
                                             data=(body if body is not None else b"{}") if method == "POST" else None)
                try:
                    with OPENER.open(req, timeout=6) as reply:
                        return reply.status
                except urllib.error.HTTPError as exc:
                    exc.close()
                    return exc.code
            try:
                until = time.monotonic() + 7
                while True:
                    try:
                        self.assertEqual(status("/healthz"), 404)
                        break
                    except urllib.error.URLError:
                        if proc.poll() is not None or time.monotonic() > until:
                            self.fail("Caddy mock edge did not start")
                        time.sleep(0.05)
                for route, method, token in (("/v1/models","GET",None), ("/v1/models","GET","wrong"), ("/v1/models","POST",TOKEN),
                                              ("/v1/chat/completions","GET",TOKEN), ("/v1/responses","POST",TOKEN),
                                              ("/v1/models/","GET",TOKEN), ("/api/pull","POST",TOKEN)):
                    self.assertEqual(status(route, method, token), 404)
                self.assertEqual(status("/v1/models", token=TOKEN), 200)
                self.assertEqual(status("/v1/chat/completions", "POST", TOKEN), 200)
                # Send only oversized Content-Length headers; the edge should
                # reject before a body or upstream request is even necessary.
                conn = http.client.HTTPConnection("127.0.0.1", edge_port, timeout=6)
                try:
                    conn.putrequest("POST", "/v1/chat/completions")
                    conn.putheader("Authorization", "Bearer " + TOKEN)
                    conn.putheader("Content-Length", "2100000")
                    conn.endheaders()
                    self.assertEqual(conn.getresponse().status, 413)
                finally:
                    conn.close()
                self.assertEqual([(x[0],x[1]) for x in seen], [("GET","/v1/models"), ("POST","/v1/chat/completions")])
                for item in seen:
                    self.assertTrue({"authorization","cookie","x-litellm-api-key","chatgpt-account-id"}.isdisjoint(item[2]))
                backend.shutdown()
                backend.server_close()
                thread.join(3)
                self.assertIn(status("/v1/models",token=TOKEN), (502,503,504))
            finally:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait(timeout=3)
                if thread.is_alive():
                    backend.shutdown()
                    thread.join(3)

if __name__ == "__main__":
    unittest.main()

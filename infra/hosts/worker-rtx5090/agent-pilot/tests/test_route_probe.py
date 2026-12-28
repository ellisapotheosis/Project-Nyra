import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import route_probe


class MockGateway:
    """Synthetic local-only gateway, not LiteLLM or an account usage meter."""
    def __init__(self, status=200):
        self.calls = []
        self.status = status

    def __call__(self, method, path, key, payload):
        self.calls.append((method, path, key, payload))
        if key != "local-synthetic-key":
            return 401, {}
        if path == "/v1/models":
            return 200, {"data": [{"id": "nyra-local"}]}
        if self.status != 200:
            return self.status, {}
        return 200, {"model": "nyra-local", "choices": [{"finish_reason": "stop",
            "message": {"content": "NYRA-PROBE-crm-e17-test"}}]}


class RouteProbeTests(unittest.TestCase):
    def test_auth_catalog_known_answer_and_no_identity_forwarding(self):
        gateway = MockGateway()
        report = route_probe.probe("crm-e17-test", "local-synthetic-key", gateway)
        self.assertEqual(report["status"], "accepted")
        self.assertEqual(report["local_completion_attempts"], 1)
        self.assertEqual(report["paid_attempts_by_probe"], 0)
        self.assertFalse(report["backend_identity_verified"])
        self.assertEqual([c[0:2] for c in gateway.calls],
                         [("GET", "/v1/models"), ("GET", "/v1/models"), ("POST", "/v1/chat/completions")])
        self.assertEqual(gateway.calls[-1][3], route_probe.payload("crm-e17-test"))
        self.assertNotIn("local-synthetic-key", json.dumps(report))

    def test_paid_alias_and_override_or_tools_are_rejected_before_transport(self):
        p = route_probe.payload("crm-e17-test")
        for extra in [
            {"model": "nyra-free"},
            {"model":"openai/paid"},
            {"model":"openrouter/free"},
            {"api_base":"https://other.example"},
            {"api_key":"fake"},
            {"fallbacks":["paid"]},
            {"provider":{"allow_fallbacks":True}},
            {"tools":[{"type":"web_search"}]},
            {"tool_choice":"auto"},
            {"metadata":{"secret":"canary"}},
            {"messages":[{"role":"user","content":"private-canary"}]},
        ]:
            with self.subTest(extra=tuple(extra)):
                changed={**p, **extra}
                with self.assertRaises(ValueError):
                    route_probe.validate_payload("crm-e17-test", changed)

    def test_backend_loss_quota_timeout_do_not_retry_or_fallback(self):
        for status in (408, 429, 503):
            with self.subTest(status=status):
                gateway = MockGateway(status=status)
                report = route_probe.probe("crm-e17-test", "local-synthetic-key", gateway)
                self.assertEqual(report["status"], "completion_rejected")
                self.assertEqual(report["local_completion_attempts"], 1)
                self.assertEqual(len(gateway.calls), 3)

    def test_bad_key_accepted_is_fail_closed(self):
        class OpenGateway(MockGateway):
            def __call__(self, method, path, key, payload):
                self.calls.append((method,path,key,payload))
                return 200, {"data":[{"id":"nyra-local"}]}
        gateway = OpenGateway()
        report = route_probe.probe("crm-e17-test", "local-synthetic-key", gateway)
        self.assertEqual(report["status"], "invalid_key_not_denied")
        self.assertEqual(report["local_completion_attempts"], 0)
        self.assertEqual(len(gateway.calls), 1)

    def test_mixed_catalog_is_fail_closed_for_worker(self):
        class MixedGateway(MockGateway):
            def __call__(self, method,path,key,payload):
                status, body = super().__call__(method,path,key,payload)
                if status == 200 and path == "/v1/models":
                    body["data"].append({"id":"paid"})
                return status, body
        gateway = MixedGateway()
        report = route_probe.probe("crm-e17-test", "local-synthetic-key", gateway)
        self.assertEqual(report["status"], "catalog_scope_mismatch")
        self.assertEqual(report["local_completion_attempts"], 0)


if __name__ == "__main__":
    unittest.main()

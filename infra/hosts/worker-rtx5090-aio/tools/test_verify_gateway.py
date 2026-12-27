import contextlib
import io
import unittest
from unittest.mock import patch

from verify_gateway import run_checks, main


class GatewayChecks(unittest.TestCase):
    def fixture(self, extra_alias=False, unauthenticated=False, bad_completion=False):
        calls = []

        def request(path, token=None, payload=None):
            calls.append((path, bool(token), payload))
            if path == "/health/liveliness":
                return 200, None
            if path == "/v1/models":
                if token is None and not unauthenticated:
                    return 401, None
                entries = [{"id": "nyra-local"}]
                if extra_alias:
                    entries.append({"id": "unexpected"})
                return 200, {"data": entries}
            if path == "/v1/chat/completions":
                return 200, {"choices": [] if bad_completion else [{"message": {"content": "synthetic"}}]}
            self.fail("unexpected endpoint")

        return request, calls

    def test_default_has_no_inference(self):
        request, calls = self.fixture()
        self.assertTrue(run_checks(request, "fixture-only")["single_local_alias"])
        self.assertEqual([path for path, _, _ in calls], ["/health/liveliness", "/v1/models", "/v1/models"])
        self.assertEqual([key for _, key, _ in calls], [True, False, True])

    def test_missing_auth_or_extra_alias_stops_inference(self):
        for request, calls in [self.fixture(unauthenticated=True), self.fixture(extra_alias=True)]:
            result = run_checks(request, "fixture-only", completion=True)
            self.assertFalse(all(result.values()))
            self.assertFalse(any(payload for _, _, payload in calls))

    def test_explicit_completion_is_bounded(self):
        request, calls = self.fixture()
        self.assertTrue(run_checks(request, "fixture-only", completion=True)["synthetic_completion"])
        payload = calls[-1][2]
        self.assertEqual(payload["model"], "nyra-local")
        self.assertEqual(payload["max_tokens"], 24)
        self.assertEqual(set(payload), {"model", "messages", "max_tokens", "stream"})

    def test_transport_failure_does_not_display_server_error_or_key(self):
        with patch("verify_gateway.local_request", side_effect=OSError("fixture-private-error")), \
             patch.dict("verify_gateway.os.environ", {"NYRA_AIO_GATEWAY_PROBE_KEY": "fixture-not-a-secret"}):
            with contextlib.redirect_stdout(io.StringIO()) as output:
                self.assertEqual(main(["--execute"]), 1)
        self.assertTrue(output.getvalue().strip())
        self.assertNotIn("fixture", output.getvalue())

    def test_no_execute_means_no_requests(self):
        with patch("verify_gateway.local_request") as request, contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(main([]), 0)
            request.assert_not_called()

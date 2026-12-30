import unittest
from mcp_pilot_probe import verify, ProbeDenied, ProbeFailure, TOOL_NAME, FIXTURE_RESULT

class FakeGateway:
    def __init__(self, leak_list=False, leak_call=False, broken=False):
        self.leak_list, self.leak_call, self.broken = leak_list, leak_call, broken
        self.calls = []
    def check_key(self, key):
        if key not in ('allow', 'deny'):
            raise ProbeFailure('invalid key')
    def list_tools(self, key):
        if self.broken:
            raise ProbeFailure('transport unavailable')
        return [TOOL_NAME] if key == 'allow' or self.leak_list else []
    def call_tool(self, key):
        self.calls.append(key)
        if key == 'allow' or self.leak_call:
            return FIXTURE_RESULT
        raise ProbeDenied('explicit deny')

class MCPProbeTests(unittest.TestCase):
    def test_allow_exact_read_and_distinct_denial(self):
        g = FakeGateway()
        self.assertEqual(verify(g, 'allow', 'deny'), {'allowed_list': True, 'allowed_read': True, 'denied_list': True, 'denied_call': True})
        self.assertEqual(g.calls, ['allow', 'deny'])
    def test_same_key_or_list_leak_fails_before_call(self):
        for g, keys in [(FakeGateway(), ('allow','allow')), (FakeGateway(leak_list=True), ('allow','deny'))]:
            with self.assertRaises(ProbeFailure):
                verify(g, *keys)
            self.assertEqual(g.calls, [])
    def test_call_leak_or_transport_failure_is_not_a_pass(self):
        for g in (FakeGateway(leak_call=True), FakeGateway(broken=True)):
            with self.assertRaises(ProbeFailure):
                verify(g, 'allow','deny')

class HTTPProbeTests(unittest.TestCase):
    def test_http_transport_checks_valid_distinct_keys_and_denies_call(self):
        import json
        from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
        from threading import Thread
        from unittest.mock import patch
        from mcp_pilot_probe import LocalGateway
        seen = []
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args): pass
            def reply(self, code, body):
                self.send_response(code)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps(body).encode())
            def do_GET(self):
                key = self.headers.get('Authorization')
                if key not in ('Bearer allow','Bearer deny'):
                    return self.reply(401, {})
                if self.path == '/v1/models':
                    return self.reply(200, {'data':[{'id':'nyra-local'}]})
                if self.path == '/mcp-rest/tools/list':
                    tools = [{'name':'fixture_status','mcp_info':{'server_name':'nyra_pilot'}}] if key == 'Bearer allow' else []
                    return self.reply(200, {'tools':tools, 'error':None})
                self.reply(404, {})
            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                seen.append(body)
                if self.headers.get('Authorization') == 'Bearer allow':
                    return self.reply(200, {'content':[{'type':'text','text':'nyra-fixture-ok'}]})
                self.reply(403, {'detail':{'error':'access_denied'}})
        with ThreadingHTTPServer(('127.0.0.1',0), Handler) as server:
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                with patch('mcp_pilot_probe.BASE',f'http://127.0.0.1:{server.server_port}'):
                    self.assertTrue(all(verify(LocalGateway(),'allow','deny').values()))
                    with self.assertRaises(ProbeFailure): verify(LocalGateway(),'allow','invalid')
                self.assertEqual(seen, [{'server_id':'nyra_pilot','name':'fixture_status','arguments':{}}]*2)
            finally:
                server.shutdown(); thread.join(3)


class PinnedLegacyDenyTests(unittest.TestCase):
    def test_exact_legacy_denial_requires_explicit_single_server_403(self):
        from unittest.mock import patch
        from mcp_pilot_probe import LocalGateway
        g = LocalGateway()
        body = {'tools': [], 'error': 'unexpected_error', 'message': "An unexpected error occurred: {'error': 'access_denied', 'message': 'The key is not allowed to access any MCP servers.'}"}
        with patch.object(g, 'request', side_effect=[body, ProbeDenied('explicit key policy denial')]) as request:
            with self.assertRaises(ProbeDenied):
                g.list_tools('deny')
            self.assertEqual([c.args[0] for c in request.call_args_list],
                             ['/mcp-rest/tools/list', '/mcp-rest/tools/list?server_id=nyra_pilot'])
        for second in ({'tools': [], 'error': None}, ProbeFailure('transport unavailable')):
            with patch.object(g, 'request', side_effect=[body, second]):
                with self.assertRaises(ProbeFailure) as err:
                    g.list_tools('deny')
                self.assertNotIsInstance(err.exception, ProbeDenied)

    def test_generic_or_leaked_aggregate_error_is_never_denial(self):
        from unittest.mock import patch
        from mcp_pilot_probe import LocalGateway
        g = LocalGateway()
        for body in ({'tools': [], 'error': 'unexpected_error', 'message': 'connection refused'},
                     {'tools': [{'name': 'secret'}], 'error': 'unexpected_error',
                      'message': "An unexpected error occurred: {'error': 'access_denied', 'message': 'The key is not allowed to access any MCP servers.'}"}):
            with patch.object(g, 'request', return_value=body):
                with self.assertRaises(ProbeFailure) as err:
                    g.list_tools('deny')
                self.assertNotIsInstance(err.exception, ProbeDenied)

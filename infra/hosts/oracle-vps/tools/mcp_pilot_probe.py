"""Read-only MCP acceptance for the separately approved synthetic DEV gateway.

The default is offline. No secret values, response bodies, or private URLs are logged.
The live check is only for two fresh non-admin keys restricted to the synthetic pilot.
"""
import argparse
import hmac
import json
import os
import re
import urllib.error
import urllib.request

BASE = 'http://127.0.0.1:14001'
SERVER = 'nyra_pilot'
TOOL_NAME = 'fixture_status'
FIXTURE_RESULT = 'nyra-fixture-ok'

class ProbeFailure(RuntimeError):
    pass

class ProbeDenied(ProbeFailure):
    pass


def verify(client, allowed, denied):
    if not allowed or not denied or hmac.compare_digest(allowed, denied):
        raise ProbeFailure('Two distinct non-admin keys required')
    client.check_key(allowed)
    client.check_key(denied)
    # Verify both listings before any call. Never operate if another tool is visible.
    if client.list_tools(allowed) != [TOOL_NAME]:
        raise ProbeFailure('Allowed key lacks exact synthetic tool catalog')
    try:
        invisible = client.list_tools(denied) == []
    except ProbeDenied:
        invisible = True
    if not invisible:
        raise ProbeFailure('Denied key can discover tools')
    if client.call_tool(allowed) != FIXTURE_RESULT:
        raise ProbeFailure('Unexpected synthetic result')
    try:
        client.call_tool(denied)
    except ProbeDenied:
        return dict(allowed_list=True, allowed_read=True, denied_list=True, denied_call=True)
    raise ProbeFailure('Denied key was not explicitly rejected')


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise ProbeFailure('Redirect rejected')


class LocalGateway:
    def __init__(self):
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())

    def request(self, path, key, data=None):
        if path not in ('/v1/models', '/mcp-rest/tools/list', '/mcp-rest/tools/list?server_id=nyra_pilot', '/mcp-rest/tools/call'):
            raise ProbeFailure('Unexpected route')
        req = urllib.request.Request(BASE + path, data=None if data is None else json.dumps(data).encode(),
                                     headers={'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'})
        try:
            with self.opener.open(req, timeout=10) as response:
                if response.status != 200:
                    raise ProbeFailure('Unexpected HTTP status')
                raw = response.read(65537)
                if len(raw) > 65536:
                    raise ProbeFailure('Response exceeds safe limit')
                value = json.loads(raw)
                if not isinstance(value, dict):
                    raise ProbeFailure('Unexpected response shape')
                return value
        except urllib.error.HTTPError as exc:
            try:
                if exc.code == 403:
                    raw = exc.read(8192)
                    value = json.loads(raw)
                    detail = value.get('detail') if isinstance(value, dict) else None
                    if isinstance(detail, dict) and detail.get('error') == 'access_denied':
                        raise ProbeDenied('Explicit key policy denial') from None
                raise ProbeFailure('Unexpected HTTP rejection') from None
            except (ValueError, TypeError):
                raise ProbeFailure('Invalid HTTP rejection') from None
            finally:
                exc.close()
        except (OSError, ValueError):
            raise ProbeFailure('Gateway transport or protocol failure') from None

    def check_key(self, key):
        body = self.request('/v1/models', key)
        if not isinstance(body.get('data'), list) or [m.get('id') for m in body['data'] if isinstance(m, dict)] != ['nyra-local']:
            raise ProbeFailure('Key must be valid and limited to nyra-local')

    def list_tools(self, key):
        body = self.request('/mcp-rest/tools/list', key)
        # v1.115.1 aggregate intentionally wraps a no-server 403 in HTTP
        # 200. Require exact source-defined denial and independently confirm
        # single-server HTTP 403 access_denied. Generic errors remain failures.
        legacy = "An unexpected error occurred: {'error': 'access_denied', 'message': 'The key is not allowed to access any MCP servers.'}"
        if body.get('tools') == [] and body.get('error') == 'unexpected_error' and body.get('message') == legacy:
            self.request('/mcp-rest/tools/list?server_id=nyra_pilot', key)
            raise ProbeFailure('Legacy list denial was not confirmed by explicit single-server 403')
        if body.get('error') is not None or not isinstance(body.get('tools'), list):
            raise ProbeFailure('Tool catalog not fully available')
        out = []
        for tool in body['tools']:
            if not isinstance(tool, dict) or not isinstance(tool.get('mcp_info'), dict):
                raise ProbeFailure('Unexpected tool metadata')
            info = tool['mcp_info']
            if SERVER not in (info.get('server_name'), info.get('alias'), info.get('server_id')):
                raise ProbeFailure('Unexpected upstream server')
            name = tool.get('name')
            if name not in (TOOL_NAME, SERVER + '-' + TOOL_NAME):
                raise ProbeFailure('Unexpected upstream tool')
            out.append(TOOL_NAME)
        return out

    def call_tool(self, key):
        value = self.request('/mcp-rest/tools/call', key, {'server_id': SERVER, 'name': TOOL_NAME, 'arguments': {}})
        if value.get('isError') is True:
            raise ProbeFailure('Tool failed without verified policy denial')
        content = value.get('content')
        if not isinstance(content, list) or len(content) != 1 or not isinstance(content[0], dict) or content[0].get('type') != 'text':
            raise ProbeFailure('Unexpected tool response')
        return content[0].get('text')


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--execute', action='store_true', help='Execute only after private DEV gateway + synthetic server/key setup is approved')
    args = p.parse_args()
    if not args.execute:
        print('Dry run: validate two scoped local-only keys, list tools, read fixture once, verify denied key cannot list or call. No network.')
        return 0
    allowed = os.environ.get('NYRA_MCP_ALLOWED_KEY', '')
    denied = os.environ.get('NYRA_MCP_DENIED_KEY', '')
    if any(not re.fullmatch(r'sk-[A-Za-z0-9_-]{16,128}', k) for k in (allowed, denied)):
        p.exit(1, 'Fresh pilot keys required via protected environment.\n')
    try:
        print(json.dumps(verify(LocalGateway(), allowed, denied), sort_keys=True))
    except (ProbeFailure, KeyError, TypeError):
        p.exit(1, 'MCP pilot acceptance failed; no response details displayed.\n')
    return 0

if __name__ == '__main__':
    raise SystemExit(main())

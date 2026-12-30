"""One read-only authenticated MCP fixture; not installed or enabled by default.

Run only in the approved disposable DEV boundary. The CLI binds local loopback.
No CRM, files, external network, model calls, logs or environment access by tools.
"""
import hmac
import os
import re

try:
    from mcp.server.mcpserver import MCPServer  # SDK 2.x
except ImportError:
    from mcp.server.fastmcp import FastMCP  # SDK 1.x
    MCPServer = None
from mcp.types import ToolAnnotations
from starlette.responses import Response

UPSTREAM_TOKEN_ENV = 'NYRA_MCP_FIXTURE_TOKEN'


def create_app(token):
    if not re.fullmatch(r'[A-Za-z0-9_-]{32,128}', token):
        raise ValueError('Invalid dedicated upstream synthetic token')
    wrapper = (MCPServer('nyra_pilot', log_level='ERROR') if MCPServer is not None else
               FastMCP('nyra_pilot', stateless_http=True, json_response=True, log_level='ERROR'))

    @wrapper.tool(annotations=ToolAnnotations(readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False), structured_output=False)
    def fixture_status() -> str:
        """Read a fixed, fabricated fixture marker. Nothing is queried or changed."""
        return 'nyra-fixture-ok'

    app = (wrapper.streamable_http_app(stateless_http=True, json_response=True)
           if MCPServer is not None else wrapper.streamable_http_app())
    expected = ('Bearer ' + token).encode('ascii')

    async def authenticated(scope, receive, send):
        if scope['type'] == 'http':
            auth = [v for k, v in scope.get('headers', []) if k.lower() == b'authorization']
            if scope.get('path') != '/mcp' or len(auth) != 1 or not hmac.compare_digest(auth[0], expected):
                await Response(status_code=401)(scope, receive, send)
                return
        await app(scope, receive, send)
    return authenticated


if __name__ == '__main__':
    import uvicorn
    try:
        app = create_app(os.environ.get(UPSTREAM_TOKEN_ENV, ''))
    except ValueError:
        raise SystemExit('Dedicated fixture token required in protected environment.') from None
    uvicorn.run(app, host='127.0.0.1', port=13017, access_log=False, log_level='error')

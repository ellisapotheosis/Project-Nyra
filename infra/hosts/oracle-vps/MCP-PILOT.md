# Synthetic read-only MCP qualification (inactive)

The DEV gateway still starts with `mcp_servers: {}` and `require_key_mcp_access_defined:
true`. No public tool/skill publishing. This repository adds two independently
executable test components, not an automatically deployed MCP backend:

- `tools/mcp_pilot_fixture.py` uses the MCP SDK and provides exactly one fabricated
  marker, `fixture_status`; bearer auth, no data or filesystem/tool access. The
  CLI binds 13017 on loopback only. A Docker gateway's loopback is not its host's
  loopback; do not expose a public proxy to fix this. After approval, run it in a
  dedicated isolated identity/private network with no host mounts or egress, and
  qualify the actual gateway-to-fixture path with an independent upstream token.
- `tools/mcp_pilot_probe.py` uses only loopback 14001 and the pinned release's
  documented `/mcp-rest/tools/list` and `/mcp-rest/tools/call` APIs. Default dry
  run makes no request. Confirm each fresh member key is limited to `nyra-local`
  and never use the admin key. It requires the allowed key to see exactly the one
  tool and return the fabricated marker, and the other valid key to see none and
  receive explicit access denial. Transport failures do not count as denial.

Run offline tests (the fixture tests need review of the existing installed
MCP SDK; checked with MCP 1.29.0, no dependency changes):

```bash
(cd infra/hosts/oracle-vps/tools && PYTHONDONTWRITEBYTECODE=1 python3 -m unittest -v test_mcp_pilot_fixture test_mcp_pilot_probe)
python3 infra/hosts/oracle-vps/tools/mcp_pilot_probe.py
```

**Live gate:** first qualify DEV local route and the private network boundary.
In the admin UI or separately reviewed config (not on the live baseline),
register server `nyra_pilot` with the exact privately reachable streamable HTTP
`/mcp` endpoint, upstream bearer authentication with a freshly generated fixture
only token, `allow_all_keys=false`, and only `fixture_status` allowed. Do not
publish/discover other tools. Set team/key server and tool allowlists explicitly
and verify pinned schemas. Give one non-admin key this single grant and another
non-admin key no MCP grants; both may list only `nyra-local`. No other registered
servers or tools. Use appropriate route grants for list and call for both keys
so denial is attributable to object permissions. Inject distinct keys privately
into `NYRA_MCP_ALLOWED_KEY` and `NYRA_MCP_DENIED_KEY`, then run
`python3 infra/hosts/oracle-vps/tools/mcp_pilot_probe.py --execute` from an owner
loopback tunnel. Verify actual fixture call count, upstream credential isolation,
and explicit denial. Also test direct `/mcp` transport listing/calling with a
reviewed SDK client at the same synthetic grants; REST probe alone does not prove
all protocol paths. No raw request bodies, secrets or identifying metadata in
logs. Revoke both keys/remove only this registration and stop only the fixture
when done. Keep baseline untouched.

Official [MCP permission rules](https://docs.litellm.ai/docs/mcp_control),
[configuration and endpoint matrix](https://docs.litellm.ai/docs/mcp_config_reference),
[pinned REST implementation](https://github.com/BerriAI/litellm/blob/v1.115.1/litellm/proxy/mcp_server/rest_endpoints.py).

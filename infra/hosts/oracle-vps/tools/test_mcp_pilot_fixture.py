import unittest
from unittest.mock import patch
from starlette.testclient import TestClient
from mcp_pilot_fixture import create_app, UPSTREAM_TOKEN_ENV

class FixtureTests(unittest.TestCase):
    def test_auth_and_exact_read_only_tool(self):
        token = 'synthetic-' + 'a' * 40
        headers = {'Authorization': 'Bearer ' + token, 'Accept': 'application/json, text/event-stream', 'Content-Type': 'application/json'}
        payload = {'jsonrpc':'2.0','id':1,'method':'tools/list','params':{}}
        with TestClient(create_app(token), base_url="http://127.0.0.1:13017") as client:
            self.assertEqual(client.post('/mcp', json=payload).status_code, 401)
            self.assertEqual(client.post('/mcp', json=payload, headers={**headers, 'Authorization':'Bearer invalid'}).status_code, 401)
            response = client.post('/mcp', json=payload, headers=headers)
            self.assertEqual(response.status_code, 200)
            tools = response.json()['result']['tools']
            self.assertEqual([x['name'] for x in tools], ['fixture_status'])
            self.assertTrue(tools[0]['annotations']['readOnlyHint'])
            result = client.post('/mcp', headers=headers, json={'jsonrpc':'2.0','id':2,'method':'tools/call','params':{'name':'fixture_status','arguments':{}}})
            self.assertEqual(result.json()['result']['content'][0]['text'], 'nyra-fixture-ok')
            deny = client.post('/mcp', headers=headers, json={'jsonrpc':'2.0','id':3,'method':'tools/call','params':{'name':'write','arguments':{}}})
            self.assertTrue('error' in deny.json() or deny.json()['result']['isError'])
    def test_missing_or_short_secret_refused(self):
        for token in ('', 'short'):
            with self.assertRaises(ValueError): create_app(token)

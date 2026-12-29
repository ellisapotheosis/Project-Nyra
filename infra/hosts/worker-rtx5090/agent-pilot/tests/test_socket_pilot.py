import copy
import http.client
import io
import json
import pathlib
import sys
import unittest
from unittest import mock
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
import handoff
import socket_pilot as gate

TASK="crm-e17-test"
def fixture():
    return {"model":"nyra-local","messages":[{"role":"system","content":"vendor synthetic harness"},{"role":"user","content":handoff.prompt(TASK)}],
        "stream":True,"stream_options":{"include_usage":True},"max_completion_tokens":1024}
def encode(value):return json.dumps(value).encode()

class GateTests(unittest.TestCase):
    def test_exact_observed_cli_shape_reconstructed(self):
        body=json.loads(gate.body_policy(encode(fixture()),TASK))
        self.assertEqual(body["model"],"nyra-local")
        self.assertEqual(body["max_tokens"],1024)
        self.assertEqual(body["chat_template_kwargs"],{"reasoning_effort":"low"})
        self.assertNotIn("max_completion_tokens",body)
    def test_override_or_tool_fields_denied(self):
        for k,v in [("model","openrouter/paid"),("models",["nyra-local","paid"]),("api_base","http://other"),("tools",[]),("provider",{}),("extra_body",{}),("plugins",[]),("max_completion_tokens",4096),("stream",False)]:
            with self.subTest(k=k):
                body=fixture();body[k]=v
                with self.assertRaises(ValueError):gate.body_policy(encode(body),TASK)
    def test_arbitrary_input_extra_message_or_nested_content_denied(self):
        for messages in [[{"role":"user","content":"private text"}],
             fixture()["messages"]+[{"role":"assistant","content":"extra"}],
             [{"role":"system","content":"ok"},{"role":"user","content":[{"type":"text","text":handoff.prompt(TASK)}]}]]:
            body=fixture();body["messages"]=messages
            with self.assertRaises(ValueError):gate.body_policy(encode(body),TASK)
    def test_duplicate_field_denied(self):
        raw=encode(fixture()).rstrip(b"}")+b',"model":"paid"}'
        with self.assertRaises(ValueError):gate.body_policy(raw,TASK)
    def test_one_attempt_and_no_credential_forwarding_override(self):
        handler=mock.Mock()
        handler.server=mock.Mock(task=TASK,key="synthetic-key",attempted=False)
        stream=mock.Mock(status=200);stream.getheader.return_value="text/event-stream"
        stream.read.return_value=b"data: {}\n\ndata: [DONE]\n\n"
        conn=mock.Mock();conn.getresponse.return_value=stream
        with mock.patch.object(gate,"bounded_request",return_value=(encode(fixture()),"Bearer synthetic-key")),mock.patch.object(http.client,"HTTPConnection",return_value=conn) as connect:
            gate.GateHandler.do_POST(handler)
            gate.GateHandler.do_POST(handler)
            connect.assert_called_once_with("127.0.0.1",14001,timeout=90)
            conn.request.assert_called_once()
            body=json.loads(conn.request.call_args.kwargs["body"])
            self.assertEqual(body["model"],"nyra-local")
            self.assertEqual(conn.request.call_args.kwargs["headers"]["Authorization"],"Bearer synthetic-key")
            self.assertEqual(handler.reply.call_args.args[0],409)
    def test_wrong_auth_and_invalid_model_never_connect(self):
        handler=mock.Mock();handler.server=mock.Mock(task=TASK,key="synthetic-key",attempted=False)
        with mock.patch.object(http.client,"HTTPConnection") as connect:
            with mock.patch.object(gate,"bounded_request",return_value=(encode(fixture()),"Bearer other")):
                gate.GateHandler.do_POST(handler)
            self.assertEqual(handler.reply.call_args.args[0],401)
            body=fixture();body["model"]="paid"
            with mock.patch.object(gate,"bounded_request",return_value=(encode(body),"Bearer synthetic-key")):
                gate.GateHandler.do_POST(handler)
            connect.assert_not_called()
            self.assertEqual(handler.reply.call_args.args[0],403)
    def test_failed_upstream_is_never_replayed(self):
        handler=mock.Mock();handler.server=mock.Mock(task=TASK,key="synthetic-key",attempted=False)
        with mock.patch.object(gate,"bounded_request",return_value=(encode(fixture()),"Bearer synthetic-key")),mock.patch.object(http.client,"HTTPConnection",side_effect=OSError) as connect:
            gate.GateHandler.do_POST(handler);self.assertEqual(handler.reply.call_args.args[0],502)
            gate.GateHandler.do_POST(handler);self.assertEqual(handler.reply.call_args.args[0],409)
            connect.assert_called_once()
if __name__=="__main__": unittest.main()

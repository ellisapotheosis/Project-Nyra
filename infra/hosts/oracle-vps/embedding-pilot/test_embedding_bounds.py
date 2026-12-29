"""Synthetic near-bound normalization and whole-read deadline, no model load."""
import io,json,http.client,http.server,socket,threading,time,unittest
from email.message import Message
from unittest.mock import MagicMock,patch
import embedding_private_relay as r
import embedding_uds_backend as b
from embedding_server import MAX_BODY,Server as WorkerServer
import numpy as np
class Bounds(unittest.TestCase):
    def test_near_limit_accepted_by_internal_backend(self):
        x={"model":r.MODEL,"input":["\t"*1526+"a"]*4}
        raw=json.dumps(x,separators=(",",":"),ensure_ascii=False).encode()
        self.assertLessEqual(len(raw),r.MAX_BODY)
        wire=json.dumps(r.request_body(r.decode(raw)),separators=(",",":"),ensure_ascii=False).encode()
        self.assertGreater(len(wire),MAX_BODY)
        handler=b.Handler.__new__(b.Handler);handler.headers=Message()
        handler.headers["Content-Length"]=str(len(wire));handler.headers["Content-Type"]="application/json"
        handler.authorized=MagicMock(return_value=True);handler.path="/v1/embeddings";handler.rfile=io.BytesIO(wire)
        handler.server=MagicMock();handler.server.embed.return_value=(np.zeros((4,768)),4)
        handler.send_json=MagicMock()
        handler.do_POST();self.assertEqual(handler.send_json.call_args.args[0],200)
        handler.server.embed.assert_called_once()
    def test_relay_total_read_deadline_arms_and_cleans(self):
        server=r.Server.__new__(r.Server);client=MagicMock();timer=MagicMock()
        def make_timer(seconds,callback):
            self.assertEqual(seconds,5);timer.start.side_effect=callback;return timer
        with patch.object(threading,"Timer",side_effect=make_timer),patch.object(http.server.HTTPServer,"process_request") as handle:
            server.process_request(client,("127.0.0.1",1))
        client.shutdown.assert_called_once_with(socket.SHUT_RD)
        handle.assert_called_once_with(client,("127.0.0.1",1))
        timer.cancel.assert_called_once();timer.join.assert_called_once()
    def test_stalled_header_cannot_hold_serial_ingress(self):
        class Fixture(http.server.BaseHTTPRequestHandler):
            def log_message(self,*args):pass
            def do_GET(self):
                self.send_response(200);self.send_header("Content-Length","0");self.end_headers()
        for server_type in (WorkerServer,r.Server):
            with self.subTest(server=server_type.__module__):
                server=server_type(("127.0.0.1",0),Fixture);server.read_deadline=.2
                thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
                slow=socket.create_connection(server.server_address,timeout=1)
                try:
                    slow.sendall(b"GET / HTTP/1.1\r\nX-Stalled: ")
                    time.sleep(.05)
                    conn=http.client.HTTPConnection("127.0.0.1",server.server_port,timeout=1.5)
                    try:
                        conn.request("GET","/");self.assertEqual(conn.getresponse().status,200)
                    finally:conn.close()
                finally:
                    slow.close();server.shutdown();server.server_close();thread.join(2)
if __name__=="__main__":unittest.main()

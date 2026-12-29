import unittest
import socket
import http.server
import threading
from unittest.mock import MagicMock,patch
from embedding_relay import fixed_path,upstream,UnixConnection,MAX_RESPONSE,Server
class RelayContract(unittest.TestCase):
    def test_narrow_fixed_paths(self):
        for prefix in ("","/embedding"):
            self.assertEqual(fixed_path("GET",prefix+"/v1/models"),"/v1/models")
            self.assertEqual(fixed_path("POST",prefix+"/v1/embeddings"),"/v1/embeddings")
        for method,path in (("GET","/v1/embeddings"),("POST","/v1/models"),("POST","/v1/chat/completions"),("POST","/embedding/v1/embeddings?q=paid"),("POST","/embedding//v1/embeddings")):
            with self.assertRaises(ValueError):fixed_path(method,path)
    def test_fixed_upstream_only_injects_backend_key(self):
        conn=MagicMock()
        resp=conn.getresponse.return_value
        resp.status=200;resp.read.return_value=b"{}"
        with patch("embedding_relay.UnixConnection",return_value=conn):
            self.assertEqual(upstream("POST","/v1/embeddings",b"{}",b"synthetic-backend"),(200,b"{}"))
        conn.request.assert_called_once_with("POST","/v1/embeddings",body=b"{}",headers={"Authorization":"Bearer synthetic-backend","Host":"localhost","Connection":"close","Content-Type":"application/json"})
        conn.close.assert_called_once()
    def test_oversize_backend_denied(self):
        conn=MagicMock();resp=conn.getresponse.return_value;resp.status=200;resp.read.return_value=b"x"*(MAX_RESPONSE+1)
        with patch("embedding_relay.UnixConnection",return_value=conn),self.assertRaises(OSError):upstream("GET","/v1/models",None,b"synthetic-key")
        conn.close.assert_called_once()
    def test_whole_request_read_deadline_arms_and_cleans(self):
        server=Server.__new__(Server);client=MagicMock();timer=MagicMock()
        def make_timer(seconds,callback):
            self.assertEqual(seconds,5);timer.start.side_effect=callback;return timer
        with patch.object(threading,"Timer",side_effect=make_timer),patch.object(http.server.HTTPServer,"process_request") as handle:
            server.process_request(client,("127.0.0.1",1))
        client.shutdown.assert_called_once_with(socket.SHUT_RD)
        handle.assert_called_once_with(client,("127.0.0.1",1))
        timer.cancel.assert_called_once();timer.join.assert_called_once()
if __name__=="__main__":unittest.main()

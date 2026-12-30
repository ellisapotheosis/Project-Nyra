import unittest,socket,ssl,threading
from unittest.mock import patch
from fixed_connect_omni import *
def hello_sni(host):
    c=ssl.create_default_context();ins=ssl.MemoryBIO();out=ssl.MemoryBIO();o=c.wrap_bio(ins,out,server_hostname=host)
    try:o.do_handshake()
    except ssl.SSLWantReadError:pass
    return out.read()
class Tests(unittest.TestCase):
    def test_connect_authority(self):
        for host in ("oai.aihorde.net","openrouter.ai"):
            exact_connect(f"CONNECT {host}:443 HTTP/1.1\r\nHost: {host}:443\r\n\r\n".encode(),host)
        for line in ["CONNECT example.com:443 HTTP/1.1","CONNECT oai.aihorde.net:80 HTTP/1.1","GET / HTTP/1.1","CONNECT oai.aihorde.net.evil:443 HTTP/1.1"]:
            with self.assertRaises(Denied):exact_connect((line+"\r\n\r\n").encode(),"oai.aihorde.net")
    def test_default_tls_port_and_empty_body(self):
        host = "oai.aihorde.net"
        exact_connect(f"CONNECT {host}:443 HTTP/1.1\r\nHost: {host}\r\nContent-Length: 0\r\n\r\n".encode(), host)
        for header in ("Content-Length: 1", "Transfer-Encoding: chunked", "Proxy-Authorization: x", "Host: evil.invalid", "Host: oai.aihorde.net:80"):
            with self.assertRaises(Denied):
                exact_connect(f"CONNECT {host}:443 HTTP/1.1\r\n{header}\r\n\r\n".encode(), host)
    def test_real_tls_clienthello(self):
        self.assertEqual(parse_sni(hello_sni("oai.aihorde.net")),"oai.aihorde.net")
        self.assertEqual(parse_sni(hello_sni("openrouter.ai")),"openrouter.ai")
        with self.assertRaises(Denied):parse_sni(b"bad")
    def test_non_global_resolution_denied(self):
        with patch("socket.getaddrinfo",return_value=[(socket.AF_INET,socket.SOCK_STREAM,6,"",("127.0.0.1",443))]),self.assertRaises(Denied):resolve_public("openrouter.ai")
    def test_mock_unarmed_no_upstream(self):
        a,b=socket.socketpair();stats={"valid_connect":0,"valid_sni":0,"upstream_attempts":0,"upstream_opened":0,"denied_or_failed":0}
        with patch("socket.create_connection") as connect:
            t=threading.Thread(target=handle,args=(a,"oai.aihorde.net",False,stats,os.getuid()));t.start()
            b.sendall(b"CONNECT oai.aihorde.net:443 HTTP/1.1\r\nHost: oai.aihorde.net:443\r\n\r\n")
            self.assertIn(b"200",b.recv(256));b.sendall(hello_sni("oai.aihorde.net"));t.join(2);b.close()
            connect.assert_not_called();self.assertEqual(stats["valid_sni"],1);self.assertEqual(stats["upstream_attempts"],0)
    def test_wrong_sni_no_upstream(self):
        a,b=socket.socketpair();stats={"valid_connect":0,"valid_sni":0,"upstream_attempts":0,"upstream_opened":0,"denied_or_failed":0}
        with patch("socket.create_connection") as connect:
            t=threading.Thread(target=handle,args=(a,"oai.aihorde.net",True,stats,os.getuid()));t.start()
            b.sendall(b"CONNECT oai.aihorde.net:443 HTTP/1.1\r\nHost: oai.aihorde.net:443\r\n\r\n")
            b.recv(256);b.sendall(hello_sni("example.invalid"));t.join(2);b.close()
            connect.assert_not_called();self.assertEqual(stats["valid_sni"],0)

#!/usr/bin/env python3
"""Temporary deny-only legacy endpoint. No routes, credentials, or data stores."""
import ctypes
import errno
import json
import socket
from http.server import BaseHTTPRequestHandler, HTTPServer

BODY = json.dumps({"error": {"message": "Legacy inference is quarantined; use the approved private development gateway.", "type": "service_unavailable", "code": "legacy_quarantined"}}, separators=(",", ":")).encode()
ALIVE = b'{"status":"alive","mode":"denial-only","inference_available":false}'

def install_egress_filter():
    lib = ctypes.CDLL("libseccomp.so.2", use_errno=True)
    lib.seccomp_init.argtypes = [ctypes.c_uint32]
    lib.seccomp_init.restype = ctypes.c_void_p
    lib.seccomp_syscall_resolve_name.argtypes = [ctypes.c_char_p]
    lib.seccomp_syscall_resolve_name.restype = ctypes.c_int
    lib.seccomp_rule_add.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.c_int, ctypes.c_uint]
    lib.seccomp_rule_add.restype = ctypes.c_int
    lib.seccomp_load.argtypes = [ctypes.c_void_p]
    lib.seccomp_load.restype = ctypes.c_int
    lib.seccomp_release.argtypes = [ctypes.c_void_p]
    ctx = lib.seccomp_init(0x7FFF0000)
    if not ctx:
        raise RuntimeError("seccomp_init failed")
    try:
        for name in (b"socket", b"socketpair", b"connect", b"io_uring_setup", b"execve", b"execveat"):
            nr = lib.seccomp_syscall_resolve_name(name)
            if nr < 0 or lib.seccomp_rule_add(ctx, 0x00050000 | errno.EPERM, nr, 0) != 0:
                raise RuntimeError("seccomp rule failed")
        if lib.seccomp_load(ctx) != 0:
            raise RuntimeError("seccomp_load failed")
    finally:
        lib.seccomp_release(ctx)

def must_deny(action):
    try:
        action()
    except OSError as e:
        if e.errno == errno.EPERM:
            return
        raise RuntimeError("unexpected egress test result") from e
    raise RuntimeError("egress gate failed")

class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.0"
    def log_message(self, *args):
        pass
    def _reply(self):
        alive = self.command in ("GET", "HEAD") and self.path == "/health/liveliness"
        body = ALIVE if alive else BODY
        self.send_response(200 if alive else 503)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True
        if self.command != "HEAD":
            self.wfile.write(body)
    do_GET = do_HEAD = do_POST = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = do_CONNECT = do_TRACE = _reply
    def send_error(self, *args, **kwargs):
        self._reply()

class Server(HTTPServer):
    allow_reuse_address = True
    def get_request(self):
        client, addr = super().get_request()
        client.settimeout(3.0)
        return client, addr
    def handle_error(self, *args):
        pass

if __name__ == "__main__":
    server = Server(("0.0.0.0", 4000), Handler)
    probes = [(socket.socket(socket.AF_INET, socket.SOCK_STREAM), ("127.0.0.1", 1))]
    try:
        probes.append((socket.socket(socket.AF_INET6, socket.SOCK_STREAM), ("::1", 1, 0, 0)))
    except OSError as e:
        if e.errno not in (errno.EAFNOSUPPORT, errno.EPROTONOSUPPORT): raise
    install_egress_filter()
    must_deny(lambda: socket.socket(socket.AF_INET, socket.SOCK_STREAM))
    must_deny(lambda: socket.socket(socket.AF_INET6, socket.SOCK_STREAM))
    must_deny(lambda: socket.socket(socket.AF_INET, socket.SOCK_DGRAM))
    for sock, address in probes:
        try:
            must_deny(lambda: sock.connect(address))
        finally:
            sock.close()
    print("legacy denial-only endpoint: egress syscall checks passed", flush=True)
    server.serve_forever()

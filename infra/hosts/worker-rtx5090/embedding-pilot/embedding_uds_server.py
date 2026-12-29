#!/usr/bin/env python3
"""Staged Unix-socket mode for isolated CPU embedding. Not activated."""
import os
import signal
import socket
import socketserver
import stat
from embedding_server import Handler, Server, read_key
from qualify_cpu import P, load_pipeline, private_dir
SOCKET=P/"embedding.sock"
class UnixServer(Server):
    address_family=socket.AF_UNIX
    def server_bind(self):
        socketserver.TCPServer.server_bind(self)
        self.server_name="localhost"
        self.server_port=0
def main():
    if any(name!="lo" for _,name in socket.if_nameindex()):raise SystemExit("Isolated network namespace required")
    private_dir(P)
    if os.path.lexists(SOCKET):raise SystemExit("Existing socket; verify owner and inactive process, do not overwrite")
    key=read_key();embed,_,_,_=load_pipeline()
    os.umask(0o077)
    server=UnixServer(str(SOCKET),Handler)
    identity=SOCKET.lstat()
    try:
        if not stat.S_ISSOCK(identity.st_mode) or identity.st_uid!=os.getuid():raise ValueError("Unexpected socket identity")
        os.chmod(SOCKET,0o600)
        server.key=key;server.embed=embed
        def stop(signum,frame):raise KeyboardInterrupt
        old=signal.signal(signal.SIGTERM,stop)
        try:server.serve_forever(poll_interval=.2)
        except KeyboardInterrupt:pass
        finally:signal.signal(signal.SIGTERM,old)
    finally:
        server.server_close()
        if SOCKET.exists():
            current=SOCKET.lstat()
            if stat.S_ISSOCK(current.st_mode) and (current.st_dev,current.st_ino)==(identity.st_dev,identity.st_ino):
                SOCKET.unlink()
if __name__=="__main__":main()

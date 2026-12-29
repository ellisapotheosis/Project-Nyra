"""Private one-destination CONNECT relay. No TLS termination or secret logs."""
import argparse, ipaddress, json, os, pathlib, select, socket, struct, time

class Denied(Exception): pass
def exact_connect(data, host):
    try:
        lines=data.decode("ascii").split("\r\n")
        if lines[0] not in (f"CONNECT {host}:443 HTTP/1.1",f"CONNECT {host}:443 HTTP/1.0"): raise Denied("authority")
        seen={}
        for line in lines[1:]:
            if not line:continue
            k,sep,v=line.partition(":")
            if not sep or k.lower() in seen:raise Denied("headers")
            seen[k.lower()]=v.strip()
        if seen.get("host",host+":443").lower() not in (host,host+":443") or any(k in seen for k in ("proxy-authorization","transfer-encoding")) or seen.get("content-length","0")!="0":raise Denied("headers")
    except (UnicodeError,ValueError):raise Denied() from None
def parse_sni(record):
    # Single complete TLS ClientHello record. Fragmented/unrecognized/ECH
    # attempts fail closed, rather than opening any upstream connection.
    try:
        if len(record)<9 or record[0]!=22 or record[1]!=3:raise Denied()
        if int.from_bytes(record[3:5],"big")!=len(record)-5 or record[5]!=1:raise Denied()
        if int.from_bytes(record[6:9],"big")!=len(record)-9:raise Denied()
        p=9+2+32
        p+=1+record[p]
        p+=2+int.from_bytes(record[p:p+2],"big")
        p+=1+record[p]
        extlen=int.from_bytes(record[p:p+2],"big");p+=2
        if p+extlen!=len(record):raise Denied()
        sni=None;seen=set()
        while p<len(record):
            typ=int.from_bytes(record[p:p+2],"big");n=int.from_bytes(record[p+2:p+4],"big");p+=4
            if p+n>len(record) or typ in seen:raise Denied()
            seen.add(typ);v=record[p:p+n];p+=n
            if typ==0xfe0d:raise Denied()  # ECH must not obscure intended origin.
            if typ==0:
                if len(v)<5 or int.from_bytes(v[:2],"big")!=len(v)-2 or v[2]!=0 or int.from_bytes(v[3:5],"big")!=len(v)-5:raise Denied()
                sni=v[5:].decode("ascii")
        if not sni:raise Denied()
        return sni
    except (IndexError,UnicodeError,ValueError):raise Denied() from None
def recv_exact(s,n):
    data=bytearray()
    while len(data)<n:
        part=s.recv(n-len(data))
        if not part:raise Denied()
        data.extend(part)
    return bytes(data)
def header(s):
    data=bytearray()
    while not data.endswith(b"\r\n\r\n"):
        if len(data)>=8192:raise Denied()
        data.extend(recv_exact(s,1))
    return bytes(data)
def resolve_public(host):
    # One IPv4 address, no failover. Direct IPv6 is unavailable to the
    # namespace; IPv4-only transport avoids ambiguous IPv6 host access.
    addr=socket.getaddrinfo(host,443,socket.AF_INET,socket.SOCK_STREAM)[0][4][0]
    ip=ipaddress.ip_address(addr)
    if not ip.is_global:raise Denied()
    return addr
def tunnel(a,b,seconds=125):
    end=time.monotonic()+seconds
    while time.monotonic()<end:
        readable,_,_=select.select([a,b],[],[],min(5,max(0,end-time.monotonic())))
        for s in readable:
            data=s.recv(65536)
            if not data:return
            (b if s is a else a).sendall(data)
def handle(client,host,armed,stats,owner_uid,max_upstreams=1):
    upstream=None
    try:
        uid=struct.unpack("3i",client.getsockopt(socket.SOL_SOCKET,socket.SO_PEERCRED,12))[1]
        if uid!=owner_uid:raise Denied("peer")
        client.settimeout(5)
        exact_connect(header(client),host)
        stats["valid_connect"]+=1
        client.sendall(b"HTTP/1.1 200 Connection Established\r\n\r\n")
        first=recv_exact(client,5);n=int.from_bytes(first[3:5],"big")
        if not 1<=n<=16384:raise Denied()
        hello=first+recv_exact(client,n)
        if parse_sni(hello)!=host:raise Denied("sni")
        stats["valid_sni"]+=1
        if not armed or stats["upstream_attempts"]>=max_upstreams:raise Denied("unarmed_or_used")
        stats["upstream_attempts"]+=1
        upstream=socket.create_connection((resolve_public(host),443),timeout=10)
        stats["upstream_opened"]+=1
        upstream.settimeout(125);client.settimeout(125)
        upstream.sendall(hello);tunnel(client,upstream)
    except Denied as ex:
        stats["denied_or_failed"]+=1
        category=str(ex) if str(ex) in {"authority","headers","peer","sni","unarmed_or_used"} else "malformed"
        stats["deny_"+category]=stats.get("deny_"+category,0)+1
    except OSError:
        stats["denied_or_failed"]+=1;stats["deny_transport"]=stats.get("deny_transport",0)+1
    finally:
        if upstream:upstream.close()
        client.close()
def serve(args):
    root=pathlib.Path(args.socket).parent
    if root.is_symlink() or root.stat().st_uid!=os.getuid() or root.stat().st_mode&0o077:raise SystemExit("private owner-only socket directory required")
    if pathlib.Path(args.socket).exists():raise SystemExit("socket already exists")
    os.umask(0o077);server=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM)
    server.bind(args.socket);os.chmod(args.socket,0o600);server.listen(4)
    stats={"valid_connect":0,"valid_sni":0,"upstream_attempts":0,"upstream_opened":0,"denied_or_failed":0}
    try:
        while True:
            c,_=server.accept();handle(c,args.host,args.armed,stats,os.getuid(),args.max_upstreams);print(json.dumps(stats),flush=True)
    finally:
        server.close()
        pathlib.Path(args.socket).unlink(missing_ok=True)
def main():
    p=argparse.ArgumentParser();p.add_argument("--host",choices=["oai.aihorde.net","openrouter.ai"],required=True);p.add_argument("--socket",required=True);p.add_argument("--armed",action="store_true");p.add_argument("--max-upstreams",type=int,choices=[1,5],default=1);args=p.parse_args();
    if args.host=="oai.aihorde.net" and args.max_upstreams!=1:raise SystemExit("AI Horde one connection only")
    serve(args)
if __name__=="__main__":main()

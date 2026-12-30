#!/usr/bin/env python3
"""One live synthetic request in fresh isolated network namespace, then stop."""
import json,math,os,pathlib,socket,subprocess,time,urllib.request,urllib.error
from embedding_server import MODEL,PORT,read_key
P=pathlib.Path(__file__).resolve().parent
HOST="http://127.0.0.1:"+str(PORT)
def main():
    if any(name!="lo" for _,name in socket.if_nameindex()):raise SystemExit("Isolated network namespace required")
    key=read_key().decode("ascii")
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
    def req(path,body=None,auth=key):
        headers={"Content-Type":"application/json"}
        if auth is not None:headers["Authorization"]="Bearer "+auth
        data=None if body is None else body if isinstance(body,bytes) else json.dumps(body).encode()
        q=urllib.request.Request(HOST+path,data=data,headers=headers)
        try:
            with opener.open(q,timeout=5) as r:return r.status,json.load(r)
        except urllib.error.HTTPError as e:return e.code,None
    proc=subprocess.Popen(["/usr/bin/python3","-B",str(P/"embedding_server.py")],cwd=P,env={"HOME":os.environ["HOME"],"PATH":"/usr/bin:/bin","OMP_NUM_THREADS":"2","OPENBLAS_NUM_THREADS":"1","MKL_NUM_THREADS":"1"},stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=True)
    try:
        for _ in range(50):
            if proc.poll() is not None:raise RuntimeError("Embedding server exited")
            try:
                status,catalog=req("/v1/models")
                if status==200:break
            except (urllib.error.URLError,TimeoutError):pass
            time.sleep(.1)
        else:raise RuntimeError("Embedding server startup timeout")
        assert [x["id"] for x in catalog["data"]]==[MODEL]
        assert req("/v1/models",auth=None)[0]==401
        assert req("/v1/embeddings",{"model":MODEL,"input":"fixture"},auth="synthetic-invalid")[0]==401
        assert req("/v1/embeddings",{"model":"nyra-embedding","input":"fixture"})[0]==404
        assert req("/v1/embeddings",b" "*(12288+1))[0]==413
        assert req("/v1/embeddings",{"model":MODEL,"input":["fixture"]*5})[0]==400
        assert req("/v1/embeddings",{"model":MODEL,"input":"a "*513})[0]==400
        assert req("/v1/embeddings",{"model":MODEL,"input":"fixture","provider":"remote"})[0]==400
        before=time.perf_counter()
        status,reply=req("/v1/embeddings",{"model":MODEL,"input":["fixture alpha apple orchard","fixture alpha apple orchard","fixture beta blue bicycle"],"encoding_format":"float"})
        elapsed=round((time.perf_counter()-before)*1000,3)
        assert status==200 and reply["model"]==MODEL and [x["index"] for x in reply["data"]]==[0,1,2]
        v=[x["embedding"] for x in reply["data"]]
        assert all(len(x)==768 and all(math.isfinite(n) for n in x) and abs(sum(n*n for n in x)-1)<1e-5 for x in v)
        assert max(abs(a-b) for a,b in zip(v[0],v[1]))<=1e-6
        distinct=sum(a*b for a,b in zip(v[0],v[2])); assert distinct<1-1e-5
        rss_line=next(x for x in pathlib.Path("/proc",str(proc.pid),"status").read_text().splitlines() if x.startswith("VmHWM:"))
        peak=round(int(rss_line.split()[1])/1024,2)
        print(json.dumps({"status":"isolated_http_embedding_pass","catalog":MODEL,"dimensions":768,"batch":3,"one_successful_embedding_request":True,"missing_auth_model_list":401,"wrong_auth":401,"old_alias":404,"oversize_body":413,"batch_limit":400,"token_limit":400,"provider_override":400,"latency_ms":elapsed,"server_peak_rss_mib":peak,"usage":reply["usage"],"duplicate_same":True,"distinct_cosine":distinct,"loopback_only":True},sort_keys=True),flush=True)
    finally:
        if proc.poll() is None:
            proc.terminate();proc.wait(timeout=8)
        s=socket.socket();s.settimeout(.5)
        try:assert s.connect_ex(("127.0.0.1",PORT))!=0
        finally:s.close()
        print("ephemeral_server_stopped",True,flush=True)
if __name__=="__main__":main()

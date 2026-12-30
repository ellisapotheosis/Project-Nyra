"""Opt-in one-process CPU-only Kokoro synthetic trial; default is plan, not run.

No model/image download, Docker socket mount, host port, user audio, gateway
changes or provider credentials. Run requires owner-controlled local daemon.
"""
import argparse
import json
import os
from pathlib import Path
import re
import secrets
import signal
import stat
import subprocess
import time

IMAGE = "ghcr.io/remsky/kokoro-fastapi-cpu@sha256:152d704bd90d0e9ad72209be4b5cf777e95b80357b63e04afe695c1a2d62a1cf"
IMAGE_ID = "sha256:71465de0a84d610aa4b466582a81ca2307cd4bc185fce51cd867ab19172984bc"
LABEL = "org.nyra.voice-cpu-trial"
MODEL = "tts-1"
VOICE = "af_heart"
FIXTURE = "This is a synthetic Nyra voice check. One event, zero outbound messages."
ID_RE = re.compile(r"[a-f0-9]{64}\Z")
SAFE_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,127}\Z")
KEY_RE = re.compile(r"[A-Za-z0-9_-]{64}\Z")

class Denied(RuntimeError): pass

# Runs only INSIDE the trial container. No external URL or caller text.
PROBE = r"""
import json, os, sys, time, urllib.request, urllib.error
key=json.loads(os.environ['API_KEYS'])[0]
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}), type('NoRedirect',(urllib.request.HTTPRedirectHandler,),{'redirect_request':lambda *a,**k:None})())
base='http://127.0.0.1:8880'
if sys.argv[1]=='ready':
    with opener.open(base+'/health',timeout=2) as r:
        if r.status!=200:raise RuntimeError('not ready')
    print('{}');sys.exit(0)
payload=json.dumps({'model':'tts-1','voice':'af_heart','input':'This is a synthetic Nyra voice check. One event, zero outbound messages.','response_format':'mp3','speed':1}).encode()
def req(token):
    headers={'Content-Type':'application/json','Accept':'audio/mpeg'}
    if token is not None:headers['Authorization']='Bearer '+token
    return urllib.request.Request(base+'/v1/audio/speech',data=payload,headers=headers)
if sys.argv[1]=='deny':
    for token in (None,'synthetic-wrong-key'):
        try:
            with opener.open(req(token),timeout=3):raise RuntimeError('unauthenticated speech unexpectedly allowed')
        except urllib.error.HTTPError as exc:
            if exc.code not in (401,403):raise
    print('{}');sys.exit(0)
started=time.monotonic()
with opener.open(req(key),timeout=45) as r:
    if r.status!=200 or r.headers.get_content_type() not in ('audio/mpeg','audio/mp3'):raise RuntimeError('speech response invalid')
    first=r.read(1);first_s=time.monotonic()-started
    data=first+r.read(4*1024*1024)
    total_s=time.monotonic()-started
    if not first or len(data)>4*1024*1024 or len(data)<64:raise RuntimeError('speech size invalid')
    if not (data.startswith(b'ID3') or (data[0]==255 and data[1]&224==224)):raise RuntimeError('unexpected mp3 header')
print(json.dumps({'first_body_byte_seconds':first_s,'total_body_seconds':total_s,'audio_bytes':len(data)}))
"""

def valid_threads(threads):
    if type(threads) is not int or threads not in (1,2,4):
        raise Denied("threads must be exactly 1, 2, or 4")

def fixture_env(threads):
    valid_threads(threads)
    return {
        "HOME":"/tmp","DOWNLOAD_MODEL":"false","USE_GPU":"false","DEVICE_TYPE":"cpu",
        "OMP_NUM_THREADS":str(threads),"MKL_NUM_THREADS":str(threads),
        "API_LOG_LEVEL":"WARNING","ENABLE_WEBSOCKET_TTS":"false",
        "ENABLE_VOICE_TAGS":"false","ENABLE_DEBUG_ENDPOINTS":"false",
        "ALLOW_DEV_UNLOAD":"false","ENABLE_INNO_TUNER":"false",
        "ENABLE_WEB_PLAYER":"false","ENABLE_SSML":"false","CORS_ENABLED":"false",
    }

def create_args(threads, name, nonce):
    valid_threads(threads)
    if not SAFE_NAME.fullmatch(name) or not re.fullmatch(r"[a-f0-9]{32}",nonce):
        raise Denied("invalid trial identity")
    args=["create","--pull","never","--platform","linux/amd64","--name",name,
          "--label",f"{LABEL}={nonce}","--network","none","--read-only",
          "--user","1000:1000","--cap-drop","ALL","--security-opt","no-new-privileges:true",
          "--restart","no","--pids-limit","256","--memory","2g","--memory-swap","2g",
          "--cpus",str(threads),"--log-driver","none","--tmpfs","/tmp:rw,exec,nosuid,nodev,size=128m",
          "--tmpfs","/app/api/temp_files:rw,noexec,nosuid,nodev,uid=1000,gid=1000,mode=0700,size=64m",
          "--env","API_KEYS","--entrypoint","python"]
    for key,value in fixture_env(threads).items():args+=["--env",f"{key}={value}"]
    return args+[IMAGE,"-m","uvicorn","api.src.main:app","--host","127.0.0.1",
                 "--port","8880","--log-level","warning","--workers","1"]

def image_ok(info):
    return (type(info) is dict and info.get("Id")==IMAGE_ID
            and IMAGE in info.get("RepoDigests",[]) and info.get("Architecture")=="amd64"
            and info.get("Os")=="linux")

def verify_identity(info, cid, nonce):
    """Check exact trial ownership even if the security contract fails."""
    if not ID_RE.fullmatch(cid) or info.get("Id")!=cid or info.get("Image")!=IMAGE_ID:
        raise Denied("unexpected container identity")
    c=info.get("Config",{})
    if c.get("Labels",{}).get(LABEL)!=nonce or c.get("Image")!=IMAGE:
        raise Denied("unexpected trial ownership")

def verify_candidate(info, cid, nonce, threads):
    verify_identity(info,cid,nonce)
    c=info.get("Config",{});h=info.get("HostConfig",{})
    if (h.get("NetworkMode")!="none" or h.get("ReadonlyRootfs") is not True
            or h.get("Privileged") is not False or h.get("PortBindings")
            or h.get("Binds") or h.get("Devices") or h.get("DeviceRequests")
            or h.get("CapAdd") or h.get("CapDrop")!=["ALL"]
            or "no-new-privileges:true" not in h.get("SecurityOpt",[])
            or h.get("RestartPolicy",{}).get("Name")!="no"
            or h.get("Memory")!=2*2**30 or h.get("MemorySwap")!=2*2**30
            or h.get("NanoCpus")!=threads*10**9 or h.get("LogConfig",{}).get("Type")!="none"
            or h.get("PidsLimit")!=256 or c.get("User")!="1000:1000"):
        raise Denied("container restrictions differ")
    if set(h.get("Tmpfs",{}))!={"/tmp","/app/api/temp_files"}:
        raise Denied("unexpected tmpfs")
    if any(m.get("Type")!="tmpfs" for m in info.get("Mounts",[])):
        raise Denied("unexpected mounted storage")
    for key,value in fixture_env(threads).items():
        if f"{key}={value}" not in c.get("Env",[]):raise Denied("CPU environment mismatch")
    expected=["-m","uvicorn","api.src.main:app","--host","127.0.0.1","--port","8880","--log-level","warning","--workers","1"]
    if c.get("Entrypoint")!=["python"] or c.get("Cmd")!=expected:raise Denied("entrypoint mismatch")
    return True

def check_wsl_memory(text):
    rows=re.findall(r"^MemAvailable:\s+([0-9]+)\s+kB\s*$",text,re.M)
    # Conservative candidate headroom: 2GiB trial limit plus 4GiB reserve.
    if len(rows)!=1 or int(rows[0])<6*1024*1024:
        raise Denied("insufficient or unavailable WSL memory headroom")

def run_command(context, args, *, env=None, timeout=30):
    if not SAFE_NAME.fullmatch(context):raise Denied("invalid Docker context")
    # Do not inherit DOCKER_HOST, provider keys or proxy env; caller must verify
    # local daemon context explicitly. Only the trial bearer is optionally added.
    clean={k:os.environ[k] for k in ("PATH","HOME") if k in os.environ}
    if env:clean.update(env)
    r=subprocess.run(["docker","--context",context,*args],env=clean,
                     capture_output=True,text=True,timeout=timeout,check=False)
    if r.returncode:raise Denied("Docker operation failed (details suppressed)")
    return r.stdout.strip()

def obj(context, args):
    raw=run_command(context,args);value=json.loads(raw)
    if type(value) is list and len(value)==1 and type(value[0]) is dict:return value[0]
    if type(value) is dict:return value
    raise Denied("unexpected Docker metadata")

def read_key(path):
    if not path.is_absolute() or not path.name.endswith(".local") or path.parent.is_symlink():
        raise Denied("use a dedicated owner-only absolute .local key path")
    d=path.parent.stat()
    if d.st_uid!=os.getuid() or stat.S_IMODE(d.st_mode)!=0o700:
        raise Denied("key directory must be owner-only")
    fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    with os.fdopen(fd,"r",encoding="ascii") as f:
        st=os.fstat(f.fileno())
        if not stat.S_ISREG(st.st_mode) or st.st_uid!=os.getuid() or stat.S_IMODE(st.st_mode)!=0o600 or st.st_nlink!=1 or st.st_size>65:
            raise Denied("key must be owner-only small regular file")
        value=f.read().strip()
    if not KEY_RE.fullmatch(value):raise Denied("invalid dedicated trial key")
    return value

def match_daemon(info, expected_name, threads):
    valid_threads(threads)
    if (info.get("Name")!=expected_name or info.get("OSType")!="linux"
            or info.get("Architecture") not in ("x86_64","amd64")
            or type(info.get("NCPU")) is not int or info["NCPU"]<threads+1):
        raise Denied("wrong or insufficient local daemon")

def trial(args):
    if not (args.confirm_idle and args.confirm_local_daemon and args.context and args.daemon and args.key_file):
        raise Denied("explicit owner idle, local daemon and key confirmation required")
    key=read_key(args.key_file)
    # Context endpoint must be a local Unix socket, not an SSH/TCP remote daemon.
    ctx=obj(args.context,["context","inspect",args.context])
    host=ctx.get("Endpoints",{}).get("docker",{}).get("Host")
    if host not in ("unix:///var/run/docker.sock","unix:///run/docker.sock"):
        raise Denied("not a reviewed local Unix Docker socket")
    match_daemon(obj(args.context,["info","--format","{{json .}}"]),args.daemon,args.threads)
    if not image_ok(obj(args.context,["image","inspect",IMAGE])):
        raise Denied("exact cached image unavailable; no automatic pull")
    check_wsl_memory(Path("/proc/meminfo").read_text())
    nonce=secrets.token_hex(16);name="nyra-kokoro-cpu-trial-"+nonce
    cid=None;start=time.monotonic()
    try:
        candidate=run_command(args.context,create_args(args.threads,name,nonce),
                              env={"API_KEYS":json.dumps([key])},timeout=30)
        if not ID_RE.fullmatch(candidate):raise Denied("create did not return exact ID")
        cid=candidate
        verify_candidate(obj(args.context,["inspect",cid]),cid,nonce,args.threads)
        run_command(args.context,["start",cid])
        deadline=time.monotonic()+60
        while True:
            try:
                run_command(args.context,["exec",cid,"python","-c",PROBE,"ready"],timeout=5);break
            except (Denied,subprocess.TimeoutExpired):
                if time.monotonic()>=deadline:raise Denied("readiness deadline exceeded")
                time.sleep(1)
        ready_s=time.monotonic()-start
        run_command(args.context,["exec",cid,"python","-c",PROBE,"deny"],timeout=10)
        results=[]
        for i in range(4):
            check_wsl_memory(Path("/proc/meminfo").read_text())
            raw=run_command(args.context,["exec",cid,"python","-c",PROBE,"speech"],timeout=50)
            result=json.loads(raw)
            if (type(result) is not dict or set(result)!={"first_body_byte_seconds","total_body_seconds","audio_bytes"}
                    or type(result["audio_bytes"]) is not int or not 64<=result["audio_bytes"]<=4*1024*1024
                    or not 0<result["first_body_byte_seconds"]<=result["total_body_seconds"]<=50):
                raise Denied("invalid timing result")
            check_wsl_memory(Path("/proc/meminfo").read_text())
            results.append({"warm":i>0,**result})
        return {"threads":args.threads,"ready_seconds":ready_s,"unauthenticated_denied":True,
                "network_mode":"none","fixture":"synthetic-v1","runs":results}
    finally:
        # Never stop a different workload. On crash/uncertain cleanup leave
        # exact trial evidence for operator recovery; never broad prune/kill.
        if cid:
            info=obj(args.context,["inspect",cid])
            verify_identity(info,cid,nonce)
            running=info.get("State",{}).get("Running")
            if type(running) is not bool:raise Denied("unknown trial state; manual recovery required")
            if running:run_command(args.context,["stop","--time","10",cid],timeout=20)
            run_command(args.context,["rm",cid],timeout=20)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--run",action="store_true");p.add_argument("--threads",type=int,choices=(1,2,4),default=1)
    p.add_argument("--context");p.add_argument("--daemon");p.add_argument("--key-file",type=Path)
    p.add_argument("--confirm-idle",action="store_true");p.add_argument("--confirm-local-daemon",action="store_true")
    a=p.parse_args()
    if not a.run:
        print(json.dumps({"status":"plan_only","image":IMAGE,"threads":a.threads,
                          "network_mode":"none","model":MODEL,"voice":VOICE,"trials":4}))
        return
    def cancel(signum,frame):raise KeyboardInterrupt
    signal.signal(signal.SIGTERM,cancel)
    try:print(json.dumps(trial(a)))
    except (Denied,OSError,ValueError,subprocess.TimeoutExpired,KeyboardInterrupt):
        raise SystemExit("CPU voice trial failed; check exact owner trial state privately; no fallback.") from None

if __name__=="__main__":main()

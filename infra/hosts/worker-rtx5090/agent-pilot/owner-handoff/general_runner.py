#!/usr/bin/env python3
"""Source-only owner broker contract. No live verifier, key broker or CLI.

The injected callbacks are trusted test dependencies, not browser/agent input.
This module cannot select or start an actual worker on its own.
"""
from __future__ import annotations
from contextlib import contextmanager
from dataclasses import dataclass
import fcntl
import hashlib
import os
from pathlib import Path
import selectors
import signal
import stat
import subprocess
import time
import owner_handoff as h
import nerve_adapter as n

MAX_EVENTS=128*1024
PROFILE_SHA256='92aecbe2e846b6776a6b8b719ac581ece1f599e4f8f3bf4ef0eb564e7bf548d8'
VERSION='2.6.6'
DIRS=('home','config','data','state','cache','tmp','workspace')

@dataclass(frozen=True)
class VerifiedIsolation:
    site: str
    uid: int
    network_none: bool
    separate_identity: bool
    readonly_pinned_binary: bool
    fresh_no_repo_home: bool
    fixed_sole_gateway: bool
    exact_revocable_key: bool
    worker_ready: bool

    def qualified(self):
        return (type(self.site) is str and self.site=="oracle-dev"
                and type(self.uid) is int and self.uid==10001
                and all(x is True for x in (self.network_none,self.separate_identity,
                    self.readonly_pinned_binary,self.fresh_no_repo_home,
                    self.fixed_sole_gateway,self.exact_revocable_key,self.worker_ready)))

@contextmanager
def _completion_lock(fd):
    lock=os.open("completion.lock",os.O_RDWR|os.O_CREAT|os.O_NOFOLLOW|os.O_NONBLOCK,0o600,dir_fd=fd)
    try:
        s=os.fstat(lock)
        if not stat.S_ISREG(s.st_mode) or s.st_uid!=os.getuid() or s.st_nlink!=1 or stat.S_IMODE(s.st_mode)!=0o600:
            raise h.Denied("unsafe completion lock")
        fcntl.flock(lock,fcntl.LOCK_EX)
        yield
    finally:
        os.close(lock)

def _claim(store,task,sha,now):
    # Exactly the existing owner approval record format. Terminal marker is
    # shared with ordinary cancellation and mock claim; exclusive create wins.
    with store._task(task) as fd:
        m=n.public_manifest(store._manifest(fd,task,sha))
        a=store._read(fd,"approval.json")
        if (type(a) is not dict or set(a)!={"schema_version","task_id","manifest_sha256","owner_attests_data_class","approved_at","expires_at"}
            or type(a["schema_version"]) is not int or a["schema_version"]!=1
            or a["task_id"]!=task or a["manifest_sha256"]!=sha or a["owner_attests_data_class"]!="public-sanitized"
            or type(a["approved_at"]) is not int or type(a["expires_at"]) is not int
            or not 1<=a["expires_at"]-a["approved_at"]<=h.MAX_APPROVAL_TTL
            or not a["approved_at"]<=now<a["expires_at"]):
            raise h.Denied("approval invalid or expired")
        store._write(fd,"terminal.json",{"task_id":task,"manifest_sha256":sha,
                     "status":"contract-consumed-offline","at":now})
        return m,min(h.TIMEOUT,a["expires_at"]-now)

def request_cancel(store,task,sha):
    with store._task(task) as fd,_completion_lock(fd):
        n.public_manifest(store._manifest(fd,task,sha))
        terminal=store._read(fd,"terminal.json")
        if terminal.get("status")!="contract-consumed-offline" or terminal.get("manifest_sha256")!=sha or store._exists(fd,"result.json"):
            raise h.Denied("not an active contract")
        store._write(fd,"cancel-request.json",{"task_id":task,"manifest_sha256":sha})

def execute_contract(store,task,sha,*,verify,invoke,revoke,now=None):
    """Mockable owner-only one-attempt lifecycle; not a live transport.

    Real callbacks are deliberately absent. No task/credential can supply a
    callback. The verifier/invoker/revoker must each independently honor the
    absolute monotonically measured deadline and cancellation, including
    bounded cleanup. Only invoke after durable consume and exact qualification.
    """
    now=now or (lambda:int(time.time()))
    m,budget=_claim(store,task,sha,h._now(now()))
    deadline=time.monotonic()+budget
    def cancelled():
        with store._task(task) as fd:
            return store._exists(fd,"cancel-request.json")
    status="preflight-denied-no-replay"; accepted=None
    def active():
        return not cancelled() and time.monotonic()<deadline
    try:
        if not active():
            status="cancelled-no-replay" if cancelled() else "timeout-no-replay"
        else:
            receipt=verify(m,deadline,cancelled)
            if type(receipt) is VerifiedIsolation and receipt.qualified() and active():
                status="worker-failed-no-replay"
                raw=invoke(m,deadline,cancelled)
                if active():
                    accepted=h.validate_output(m,raw)
                    status="contract-accepted"
        if cancelled(): status="cancelled-no-replay";accepted=None
        elif time.monotonic()>=deadline:status="timeout-no-replay";accepted=None
    except Exception:
        # Never retain raw rejected output or exception text.
        status="cancelled-no-replay" if cancelled() else "worker-failed-no-replay"
        accepted=None
    finally:
        try:
            if revoke(m,deadline) is not True:status="revocation-failed-no-replay";accepted=None
        except Exception:
            status="revocation-failed-no-replay";accepted=None
    with store._task(task) as fd,_completion_lock(fd):
        store._manifest(fd,task,sha)
        if store._exists(fd,"cancel-request.json") and status!="revocation-failed-no-replay":
            status="cancelled-no-replay";accepted=None
        if time.monotonic()>=deadline and status=="contract-accepted":
            status="timeout-no-replay";accepted=None
        result={"task_id":task,"manifest_sha256":sha,"status":status,"actual_model_requests":0}
        if accepted is not None:
            result["finding_count"]=len(accepted["findings"])
        record=dict(result)
        if accepted is not None:record["validated_output"]=accepted
        store._write(fd,"result.json",record)
    return result

def opencode_argv(binary,manifest):
    """Fixed reviewed v2.6.6 CLI shape, no caller-selected flags or model."""
    m=n.public_manifest(manifest)
    path=Path(binary)
    if not path.is_absolute():raise h.Denied("binary path")
    return [str(path),"--standalone","run","--format","json","--model","nyra/nyra-local",
            "--archived","--title",m["task_id"],n.worker_prompt(m)]

def isolated_invocation(root,binary,binary_sha,manifest,key,receipt):
    """Necessary worker-side checks, not independent host isolation proof.

    No CLI invokes this. Owner verifier must separately prove mounts/network,
    exact reviewed v2.6.6 binary provenance and key scope, in addition to these
    worker-side checks. Key is only the worker-to-sole-relay credential.
    """
    if type(receipt) is not VerifiedIsolation or not receipt.qualified():
        raise h.Denied("verified isolation required")
    if os.getuid()!=10001 or os.geteuid()!=10001:
        raise h.Denied("wrong worker identity")
    status=dict(line.split(":",1) for line in Path("/proc/self/status").read_text().splitlines() if ":" in line)
    if status.get("NoNewPrivs","").strip()!="1" or int(status.get("CapEff","-1"),16)!=0:
        raise h.Denied("worker capability state")
    root,binary=Path(root),Path(binary)
    if not root.is_absolute() or root.resolve(strict=True)!=root or not binary.is_absolute() or binary.resolve(strict=True)!=binary:
        raise h.Denied("canonical paths required")
    if any((x/".git").exists() or (x/".git").is_symlink() for x in (root,*root.parents)):
        raise h.Denied("no repository")
    def private_dir(path):
        st=path.lstat()
        if not stat.S_ISDIR(st.st_mode) or st.st_uid!=10001 or stat.S_IMODE(st.st_mode)!=0o700:
            raise h.Denied("unsafe worker directory")
    private_dir(root)
    if {p.name for p in root.iterdir()}!=set(DIRS):
        raise h.Denied("fresh worker required")
    for name in DIRS:
        d=root/name;private_dir(d)
        if {p.name for p in d.iterdir()}!=({"opencode.json"} if name=="workspace" else set()):
            raise h.Denied("unexpected worker file")
    conf=root/"workspace"/"opencode.json"
    fd=os.open(conf,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    with os.fdopen(fd,"rb") as f:
        st=os.fstat(f.fileno())
        if not stat.S_ISREG(st.st_mode) or st.st_uid!=10001 or st.st_mode&0o077 or st.st_nlink!=1 or st.st_size>65536:
            raise h.Denied("unsafe profile")
        if hashlib.sha256(f.read(65537)).hexdigest()!=PROFILE_SHA256:
            raise h.Denied("profile digest")
    fd=os.open(binary,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    with os.fdopen(fd,"rb") as f:
        st=os.fstat(f.fileno())
        if not stat.S_ISREG(st.st_mode) or st.st_uid!=0 or st.st_mode&0o022 or not st.st_mode&0o111:
            raise h.Denied("binary ownership")
        if hashlib.file_digest(f,"sha256").hexdigest()!=h._hash(binary_sha):
            raise h.Denied("binary digest")
    if type(key) is not str or not key or not key.isascii() or len(key)>500 or any(c.isspace() for c in key):
        raise h.Denied("invalid relay key")
    env={"HOME":str(root/"home"),"XDG_CONFIG_HOME":str(root/"config"),
        "XDG_DATA_HOME":str(root/"data"),"XDG_STATE_HOME":str(root/"state"),
        "XDG_CACHE_HOME":str(root/"cache"),"TMPDIR":str(root/"tmp"),
        "PATH":"/usr/bin:/bin","LANG":"C.UTF-8","NYRA_LOCAL_WORKER_KEY":key}
    return opencode_argv(binary,manifest),env,root/"workspace"

def parse_worker_events(manifest,raw):
    m=n.public_manifest(manifest)
    if type(raw) is not bytes or len(raw)>MAX_EVENTS:
        raise h.Denied("event output size")
    events=[h.decode(line,MAX_EVENTS) for line in raw.splitlines() if line.strip()]
    if not 3<=len(events)<=32:
        raise h.Denied("event count")
    sessions=set();messages=set();texts=[]
    for i,event in enumerate(events):
        expected="step_start" if i==0 else "step_finish" if i==len(events)-1 else "text"
        if type(event) is not dict or event.get("type")!=expected or type(event.get("sessionID")) is not str:
            raise h.Denied("event type or order")
        part=event.get("part")
        if type(part) is not dict or part.get("sessionID")!=event["sessionID"] or type(part.get("messageID")) is not str:
            raise h.Denied("event identity")
        sessions.add(event["sessionID"]);messages.add(part["messageID"])
        if expected=="text":
            if part.get("type")!="text" or type(part.get("text")) is not str:
                raise h.Denied("event text")
            texts.append(part["text"])
        elif expected=="step_finish" and part.get("reason")!="stop":
            raise h.Denied("non-stop finish")
    if len(sessions)!=1 or len(messages)!=1:
        raise h.Denied("multi-turn output")
    try: result="".join(texts).strip().encode("utf-8")
    except UnicodeError:raise h.Denied("invalid output") from None
    return h.canonical(h.validate_output(m,result))

def bounded_process(argv,env,cwd,deadline,cancelled):
    """Low-level tested helper. NOT a sandbox or public command interface.

    The eventual owner-isolated adapter builds fixed opencode argv, provides
    freshly checked workspace/profile/digest/version and minimal environment.
    This helper only bounds pipe capture + group lifetime. It must run inside
    a separately qualified cgroup/container; it never proves host isolation.
    """
    if cancelled() or time.monotonic()>=deadline:raise h.Denied("cancelled or expired")
    proc=subprocess.Popen(argv,env=dict(env),cwd=cwd,shell=False,stdin=subprocess.DEVNULL,
                          stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,start_new_session=True,
                          close_fds=True)
    data=bytearray()
    try:
        with selectors.DefaultSelector() as sel:
            sel.register(proc.stdout,selectors.EVENT_READ)
            while True:
                if cancelled() or time.monotonic()>=deadline:raise h.Denied("cancelled or expired")
                events=sel.select(min(.05,max(0,deadline-time.monotonic())))
                if not events:continue
                block=os.read(proc.stdout.fileno(),8192)
                if not block:break
                data.extend(block)
                if len(data)>MAX_EVENTS:raise h.Denied("output too large")
        while proc.poll() is None:
            if cancelled() or time.monotonic()>=deadline:
                raise h.Denied("worker did not complete")
            time.sleep(min(.02,max(0,deadline-time.monotonic())))
        if proc.returncode!=0 or cancelled() or time.monotonic()>=deadline:
            raise h.Denied("worker did not complete")
        return bytes(data)
    except (OSError,subprocess.TimeoutExpired):
        raise h.Denied("worker failed") from None
    finally:
        try:os.killpg(proc.pid,signal.SIGKILL)
        except ProcessLookupError:pass
        proc.stdout.close()
        try:proc.wait(timeout=2)
        except subprocess.TimeoutExpired:raise h.Denied("worker cleanup failed") from None

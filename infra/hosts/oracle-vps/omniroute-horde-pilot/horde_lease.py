"""Owner-only, immutable bounded public-task lease. No network or model calls."""
import os,json,time,re,stat,hashlib,argparse,secrets,sys,signal
from contextlib import contextmanager
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
from horde_request_contract import MODEL,ALIAS,Denied,MAX_LEASE_BYTES,request_body
FIELDS={"version","task_id","data_class","owner_reviewed","created_at","expires_at","model","messages","max_tokens","sha256"}
def canonical(obj):
    try:return json.dumps(obj,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode('utf-8')
    except (UnicodeError,ValueError,TypeError):raise Denied('invalid lease encoding') from None
def digest(obj):return hashlib.sha256(canonical({k:v for k,v in obj.items() if k!="sha256"})).hexdigest()
def validate(x,now=None):
    now=int(time.time() if now is None else now)
    if not isinstance(x,dict) or set(x)!=FIELDS or x.get("version")!=1 or not re.fullmatch(r"public-[0-9a-f]{32}",str(x.get("task_id"))) or x.get("data_class")!="public" or x.get("owner_reviewed") is not True or x.get("model")!=MODEL:raise Denied("lease identity")
    start,end=x.get("created_at"),x.get("expires_at")
    if type(start) is not int or type(end) is not int or not start<=now<end or end-start>900:raise Denied("lease expired or too long")
    body=request_body({'model':MODEL,'messages':x.get('messages'),'max_tokens':x.get('max_tokens'),'stream':False})
    if x.get("sha256")!=digest(x):raise Denied("lease digest")
    return body
def issue(text,max_tokens,now=None):
    t=int(time.time() if now is None else now);x={"version":1,"task_id":"public-"+secrets.token_hex(16),"data_class":"public","owner_reviewed":True,"created_at":t,"expires_at":t+900,"model":MODEL,"messages":[{"role":"user","content":text}],"max_tokens":max_tokens};x["sha256"]=digest(x);validate(x,t);return x
def load(path):
    fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW);st=os.fstat(fd)
    try:
        if st.st_uid!=os.getuid() or not stat.S_ISREG(st.st_mode) or st.st_mode&0o077 or st.st_size>MAX_LEASE_BYTES:raise Denied("lease permissions")
        with os.fdopen(fd,'rb') as f:fd=-1;raw=f.read(MAX_LEASE_BYTES+1)
        if len(raw)>MAX_LEASE_BYTES:raise Denied('lease size')
        def pairs(items):
            d={}
            for k,v in items:
                if k in d:raise Denied('duplicate lease field')
                d[k]=v
            return d
        x=json.loads(raw,object_pairs_hook=pairs);validate(x);return x
    finally:
        if fd>=0:os.close(fd)
@contextmanager
def block_termination_signals():
    # Only short sections that publish resource ownership; restore immediately.
    old=signal.pthread_sigmask(signal.SIG_BLOCK,{signal.SIGINT,signal.SIGTERM})
    try:yield
    finally:signal.pthread_sigmask(signal.SIG_SETMASK,old)
def marker_for(path,lease):return Path(path).with_name(lease['task_id']+'.consumed')
def mark_consumed(path,lease):
    # The lease was validated before activation; cancellation can occur after expiry.
    marker=marker_for(path,lease);fd=os.open(marker,os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600)
    try:os.write(fd,lease['sha256'].encode());os.fsync(fd)
    finally:os.close(fd)
    dirfd=os.open(marker.parent,os.O_RDONLY|os.O_DIRECTORY)
    try:os.fsync(dirfd)
    finally:os.close(dirfd)
def consume(path,expected=None):
    x=load(path)
    if expected is not None and x!=expected:raise Denied('lease changed')
    mark_consumed(path,x);return x
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument('text_file',type=Path);p.add_argument('lease_file',type=Path);p.add_argument('--max-tokens',type=int,default=128);p.add_argument('--owner-reviewed-public',action='store_true',required=True);a=p.parse_args();x=issue(a.text_file.read_text(),a.max_tokens);fd=os.open(a.lease_file,os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600);os.write(fd,canonical(x));os.close(fd);print('Owner-reviewed public lease created; expires in 15 minutes; no inference.')

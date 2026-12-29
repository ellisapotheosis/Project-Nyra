"""Owner-only, immutable bounded public-task lease. No network or model calls."""
import os,json,time,re,stat,hashlib,argparse,secrets
from pathlib import Path
MODEL="aihorde/koboldcpp/Llama-3.2-3B-Instruct"
ALIAS="nyra-free-horde"
class Denied(Exception):pass
FIELDS={"version","task_id","data_class","owner_reviewed","created_at","expires_at","model","messages","max_tokens","sha256"}
def canonical(obj):return json.dumps(obj,sort_keys=True,separators=(",",":"),ensure_ascii=False).encode()
def digest(obj):return hashlib.sha256(canonical({k:v for k,v in obj.items() if k!="sha256"})).hexdigest()
def validate(x,now=None):
    now=int(time.time() if now is None else now)
    if not isinstance(x,dict) or set(x)!=FIELDS or x.get("version")!=1 or not re.fullmatch(r"public-[0-9a-f]{32}",str(x.get("task_id"))) or x.get("data_class")!="public" or x.get("owner_reviewed") is not True or x.get("model")!=MODEL:raise Denied("lease identity")
    start,end=x.get("created_at"),x.get("expires_at")
    if type(start) is not int or type(end) is not int or not start<=now<end or end-start>900:raise Denied("lease expired or too long")
    m=x.get("messages");n=x.get("max_tokens")
    if type(n) is not int or not 1<=n<=256 or not isinstance(m,list) or len(m)!=1 or type(m[0]) is not dict or set(m[0])!={"role","content"} or m[0].get("role")!="user" or type(m[0].get("content")) is not str or not 1<=len(m[0]["content"].encode())<=4096:raise Denied("lease body")
    if x.get("sha256")!=digest(x):raise Denied("lease digest")
    return {"model":MODEL,"messages":m,"max_tokens":n,"stream":False}
def issue(text,max_tokens,now=None):
    t=int(time.time() if now is None else now);x={"version":1,"task_id":"public-"+secrets.token_hex(16),"data_class":"public","owner_reviewed":True,"created_at":t,"expires_at":t+900,"model":MODEL,"messages":[{"role":"user","content":text}],"max_tokens":max_tokens};x["sha256"]=digest(x);validate(x,t);return x
def load(path):
    fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW);st=os.fstat(fd)
    try:
        if st.st_uid!=os.getuid() or not stat.S_ISREG(st.st_mode) or st.st_mode&0o077 or st.st_size>8192:raise Denied("lease permissions")
        with os.fdopen(fd,'rb') as f:fd=-1;raw=f.read(8193)
        x=json.loads(raw);validate(x);return x
    finally:
        if fd>=0:os.close(fd)
def consume(path):
    x=load(path);marker=Path(path).with_name(x["task_id"]+".consumed");fd=os.open(marker,os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600);os.write(fd,x["sha256"].encode());os.close(fd);return x
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument('text_file',type=Path);p.add_argument('lease_file',type=Path);p.add_argument('--max-tokens',type=int,default=128);p.add_argument('--owner-reviewed-public',action='store_true',required=True);a=p.parse_args();x=issue(a.text_file.read_text(),a.max_tokens);fd=os.open(a.lease_file,os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600);os.write(fd,canonical(x));os.close(fd);print('Owner-reviewed public lease created; expires in 15 minutes; no inference.')

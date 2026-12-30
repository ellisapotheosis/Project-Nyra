"""Opt-in DEV free fixture configuration; no service start or calls."""
import argparse,json,os,stat,re
from dev_gateway import ROOT, ENV_FILE, read_env, create_new, build_config
from free_guard import ALIAS, MODEL, ATTESTATION, ENDPOINT_TAG
KEY_ALIAS="nyra-public-free-fixture"
ENV=".env.dev-free.local"
CONFIG=".env.dev-free-config.local"

def key_contract():
    return {"models":[ALIAS],"allowed_routes":["/v1/chat/completions"],"key_alias":KEY_ALIAS,
            "max_parallel_requests":1,"rpm_limit":1}
def build_free_config(base,env):
    if base.get("NYRA_DEV_MODE")!="local": raise ValueError("local DEV mode only")
    if set(env)!={"NYRA_DEV_OR_FREE_KEY","NYRA_FREE_GUARD_KEY","NYRA_FREE_ENDPOINT_TAG","NYRA_FREE_OWNER_ATTESTATION"}:
        raise ValueError("invalid fields")
    if env["NYRA_FREE_OWNER_ATTESTATION"]!=ATTESTATION or env["NYRA_FREE_ENDPOINT_TAG"]!=ENDPOINT_TAG:
        raise ValueError("explicit owner attestation and exact endpoint tag required")
    key=env["NYRA_DEV_OR_FREE_KEY"]
    guard=env["NYRA_FREE_GUARD_KEY"]
    if not re.fullmatch(r"sk-or-v1-[A-Za-z0-9_-]{32,128}",key) or not re.fullmatch(r"sk-[A-Za-z0-9_-]{48,128}",guard) or guard==key:
        raise ValueError("distinct credentials")
    if guard.removeprefix("sk-") in {base.get(k,"").removeprefix("sk-") for k in ["NYRA_DEV_MASTER_KEY","NYRA_DEV_SALT_KEY","NYRA_DEV_DB_PASSWORD","NYRA_AIO_EDGE_TOKEN"]}:raise ValueError("independent gate key required")
    cfg=build_config(base)
    cfg["model_list"].append({"model_name":ALIAS,"litellm_params":{"model":"openai/"+MODEL,
        "api_base":"http://free-guard:8080/v1","api_key":"os.environ/NYRA_FREE_GUARD_KEY",
        "max_retries":0,"timeout":60,"drop_params":False},
        "model_info":{"mode":"chat","input_cost_per_token":0,"output_cost_per_token":0}})
    cfg["litellm_settings"]["callbacks"]=["free_policy.proxy_handler_instance"]
    return cfg
def read_private(path):
    fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW)
    with os.fdopen(fd,"r",encoding="utf-8") as f:
        info=os.fstat(f.fileno())
        if not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode)!=0o600 or info.st_uid!=os.getuid() or info.st_size>4096:
            raise ValueError("invalid private env")
        env={}
        for line in f:
            line=line.strip()
            if not line or line.startswith("#"):continue
            k,sep,v=line.partition("=")
            if not sep or k in env or not re.fullmatch(r"[A-Za-z0-9_./:-]*",v):raise ValueError("invalid env field")
            env[k]=v
        return env
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("action",choices=["render","check","key-contract"]);a=p.parse_args()
    try:
        if a.action=="key-contract":print(json.dumps(key_contract(),indent=2));return
        cfg=json.dumps(build_free_config(read_env(ROOT/ENV_FILE),read_private(ROOT/ENV)),indent=2)+"\n"
        target=ROOT/CONFIG
        if a.action=="render":create_new(target,cfg,0o644)
        elif target.is_symlink() or target.read_text()!=cfg:raise ValueError("config mismatch")
        print("Opt-in free fixture config checked; zero inference calls")
    except (OSError,ValueError):p.exit(1,"Free fixture preparation denied; no values displayed\n")
if __name__=="__main__":main()

#!/usr/bin/env python3
"""Bounded, synthetic and local-only smoke benchmark for the staged AIO Ollama port."""
import argparse
import json
import re
import sys
import subprocess
import time
from urllib.error import URLError
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

from gpu_jobs import probe_gpu

BASE = "http://127.0.0.1:21434"
CONTEXTS = (4096, 8192, 16384, 32768)
MODEL_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,79}:[A-Za-z0-9][A-Za-z0-9_.-]{0,79}", re.ASCII)
MAX_RESPONSE = 2 * 1024 * 1024
SCHEMA = {"type":"object","properties":{"total":{"type":"integer"}},"required":["total"],"additionalProperties":False}
TOOL = {"type":"function","function":{"name":"lookup_fixture","description":"Returns a fictional fixture; never executed in this benchmark.",
    "parameters":{"type":"object","properties":{"id":{"type":"string"}},"required":["id"],"additionalProperties":False}}}

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def valid_model(model):
    return isinstance(model, str) and MODEL_ID.fullmatch(model) and "cloud" not in model.lower()

def api(path, body=None):
    if path not in ("/api/tags", "/api/ps", "/api/chat") or (path == "/api/chat") != (body is not None):
        raise ValueError("only local model inventory, loaded models and synthetic chat are supported")
    opener = build_opener(ProxyHandler({}), NoRedirect())
    req = Request(BASE + path, data=json.dumps(body).encode() if body is not None else None,
                  headers={"Content-Type":"application/json","Accept":"application/json"})
    with opener.open(req, timeout=180) as response:
        raw = response.read(MAX_RESPONSE + 1)
    if len(raw) > MAX_RESPONSE:
        raise ValueError("response exceeds benchmark safety limit")
    value = json.loads(raw)
    if not isinstance(value, dict):
        raise ValueError("invalid local model API response")
    return value

def select_local_model(model, inventory, running):
    if not valid_model(model):
        raise ValueError("use an exact locally installed non-cloud model tag")
    tags = inventory.get("models")
    loaded = running.get("models")
    if not isinstance(tags,list) or not isinstance(loaded,list):
        raise ValueError("invalid inventory")
    matches = [row for row in tags if isinstance(row,dict) and row.get("name")==model]
    if len(matches)!=1 or type(matches[0].get("size")) is not int or matches[0]["size"]<=0 or any(
        matches[0].get(key) for key in ("remote_model","remote_host","cloud")
    ):
        raise ValueError("requested model is not confirmed as a cached local artifact")
    if any(not isinstance(row,dict) or row.get("name")!=model for row in loaded):
        raise ValueError("another model is resident; refusing to switch or unload it")
    return matches[0]

def payload(model, task, context):
    if not valid_model(model) or context not in CONTEXTS:
        raise ValueError("invalid benchmark model or context")
    common={"model":model,"stream":False,"options":{"temperature":0,"seed":42,"num_ctx":context,"num_predict":192}}
    if task == "arithmetic":
        common.update(messages=[{"role":"user","content":"A fictional inventory has 19 blue and 23 green tokens. Return JSON with the integer total only, matching: "+json.dumps(SCHEMA)}],format=SCHEMA)
    elif task == "coding":
        common.update(messages=[{"role":"user","content":"What exactly does Python print for print(sum(x*x for x in range(4)))? Answer the integer only."}])
    elif task == "tool":
        common.update(messages=[{"role":"user","content":"Call lookup_fixture with id synthetic-001. Do not answer in prose."}],tools=[TOOL])
    else:
        raise ValueError("unknown synthetic task")
    return common

def ns_to_sec(value):
    return round(value/1_000_000_000,6) if type(value) is int and value>=0 else None

def rate(count, ns):
    return round(count * 1_000_000_000/ns,3) if type(count) is int and count>=0 and type(ns) is int and ns>0 else None

def summarize(task, result, elapsed):
    msg=result.get("message")
    passed=False
    if result.get("done") is True and isinstance(msg,dict):
        if task=="arithmetic":
            try:
                obj=json.loads(msg.get("content",""))
                passed=isinstance(obj,dict) and set(obj)=={"total"} and type(obj["total"]) is int and obj["total"]==42
            except (ValueError,TypeError):
                pass
        elif task=="coding":
            passed=isinstance(msg.get("content"),str) and msg["content"].strip()=="14"
        elif task=="tool":
            calls=msg.get("tool_calls")
            passed=isinstance(calls,list) and len(calls)==1 and isinstance(calls[0],dict) and calls[0].get("function")=={
                "name":"lookup_fixture","arguments":{"id":"synthetic-001"}
            }
    return {"task":task,"passed":passed,"wall_seconds":round(elapsed,3),
            "load_seconds":ns_to_sec(result.get("load_duration")),
            "prompt_tps":rate(result.get("prompt_eval_count"),result.get("prompt_eval_duration")),
            "generation_tps":rate(result.get("eval_count"),result.get("eval_duration"))}

def main(argv=None):
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model",help="explicit cached local model tag")
    parser.add_argument("--context",type=int,choices=CONTEXTS,default=8192)
    parser.add_argument("--run", action="store_true", help="perform three bounded synthetic requests")
    parser.add_argument("--confirm-isolated-no-cloud", action="store_true", help="confirm worker is isolated, cloud disabled and no other workload is active")
    args=parser.parse_args(argv)
    try:
        if not args.run or not args.confirm_isolated_no_cloud:
            raise ValueError("run only after explicitly confirming isolated GPU, no cloud and no active workload")
        before=probe_gpu()
        selected=select_local_model(args.model,api("/api/tags"),api("/api/ps"))
        results=[]
        for task in ("arithmetic","coding","tool"):
            start=time.monotonic()
            result=api("/api/chat",payload(args.model,task,args.context))
            results.append(summarize(task,result,time.monotonic()-start))
        after=probe_gpu()
        loaded=api("/api/ps").get("models")
        rows=[row for row in loaded if isinstance(row,dict) and row.get("name")==args.model] if isinstance(loaded,list) else []
        running=rows[0] if len(rows)==1 else {}
        print(json.dumps({"model":args.model,"artifact_bytes":selected["size"],"requested_context":args.context,
            "reported_resident_context":running.get("context_length"),"reported_vram_bytes":running.get("size_vram"),
            "gpu_before":before,"gpu_after":after,"peak_vram":None,"ttft":None,"results":results},indent=2))
        return 0 if all(result["passed"] for result in results) else 2
    except (ValueError,URLError,OSError,subprocess.SubprocessError) as exc:
        print("Benchmark blocked: "+(str(exc) if type(exc) is ValueError else type(exc).__name__),file=sys.stderr)
        return 1

if __name__=="__main__":
    raise SystemExit(main())

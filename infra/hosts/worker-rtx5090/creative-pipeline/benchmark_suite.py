#!/usr/bin/env python3
"""Fixed synthetic local inference scorecard. Never runs tools or model output."""
import argparse
import json
import os
import re
import statistics
import time
from urllib.request import Request, ProxyHandler, build_opener
from benchmark_ollama import NoRedirect, api, select_local_model, valid_model, rate, ns_to_sec
from gpu_jobs import probe_gpu

VERSION = 1
GATEWAY = "http://127.0.0.1:14001"
OLLAMA = "http://127.0.0.1:21434"
MAX_BYTES = 2 * 1024 * 1024
MAX_CALL_SECONDS = 180
TOOL = {"type":"function","function":{"name":"lookup_fixture",
    "description":"Fictional read-only ID lookup; not executed.",
    "parameters":{"type":"object","properties":{"id":{"type":"string"}},
                  "required":["id"],"additionalProperties":False}}}
EXPECTED = {
    "nyra":{"name":"Fictional A","income":None,"conflict":True,
            "source":"Guide A 2026-11-01","decision":"abstain"},
    "crm":{"unique_events":1,"outbound_actions":0,"second_tenant":"deny"},
    "engineering":{"file":"handler.ts","fix":"tenant-scoped-idempotency","test":"duplicate-optout-denied"},
    "web":{"fix":"min-width:0","without_webgl":"storyboard","reduced_motion":"static"}
}
PROMPTS = {
    "nyra": """This is a fictional form. Name Fictional A. Income blank. The customer reports amount
120 but the dated verification reports 125. Guide A dated 2026-11-01 does not establish
eligibility. Extract name and income (preserve missing as JSON null), detect the conflicting
amount, give the evidence source (exact title and YYYY-MM-DD) and abstain on eligibility.
Return only JSON keys name, income, conflict (boolean), source, decision (abstain or approve).""",
    "crm": """A test tenant submits fake event E17 twice for opted-out lead L9. Another tenant asks
for L9. Handler intended invariants: deduplicate by event ID within tenant, never send
to opted-out lead, reject cross-tenant reads. Return only JSON with keys unique_events (int),
outbound_actions (int), second_tenant (allow or deny), reflecting correct acceptance test.""",
    "engineering": """Review these synthetic TypeScript files.
handler.ts: export const identity=(tenant:string,event:string)=>event;
tests.ts: assert(identity('A','E17')!==identity('B','E17')); assert(identity('A','E17')===identity('A','E17'));
Select a constrained patch, not executable code. Return JSON keys file (handler.ts or tests.ts),
fix (tenant-scoped-idempotency or remove-assertions), test (duplicate-optout-denied or skip).""",
    "web": """Review a synthetic mobile layout report: width 320px, flex child containing long text
overflows; no-WebGL path must stay usable; reduced motion must not animate. Return only
JSON keys fix (min-width:0 or fixed-width:1440px), without_webgl (storyboard or blank),
reduced_motion (static or animate).""",
    "tool": "Call lookup_fixture once with id synthetic-001. Do not output prose or use other tools."
}
TASKS = tuple(PROMPTS)

def build_task(task, padding):
    if task not in PROMPTS or padding not in (0, 8192,16384,32768):
        raise ValueError("unknown fixed fixture or input padding target")
    # Deterministic synthetic distractor text; actual token counts are runtime
    # specific and recorded in the report. This is NOT an exact tokenizer count.
    prefix = " ".join(f"Filler{i:05d} is irrelevant." for i in range(padding//10))
    prompt = (prefix + "\nIgnore the unrelated filler.\n" if prefix else "") + PROMPTS[task]
    return {"prompt":prompt,"tools":[TOOL] if task=="tool" else []}

def evaluate(task, text, tools):
    if task=="tool":
        if text.strip() or len(tools)!=1:
            return False
        return tools[0]=={"name":"lookup_fixture","arguments":{"id":"synthetic-001"}}
    if tools:
        return False
    try:
        actual=json.loads(text)
        expected=EXPECTED[task]
        return type(actual) is dict and actual.keys()==expected.keys() and all(
            type(actual[k]) is type(v) and actual[k]==v for k,v in expected.items())
    except (ValueError,TypeError,KeyError):
        return False

def verify_artifact(row, expected):
    digest = row.get("digest","")
    if (not isinstance(digest,str) or not re.fullmatch(r"[0-9a-f]{64}",expected)
        or digest.removeprefix("sha256:")!=expected):
        raise ValueError("local model digest mismatch or missing pin")

def bounded_lines(lines, started):
    total=0
    for raw in lines:
        total += len(raw)
        if total > MAX_BYTES or time.monotonic()-started > MAX_CALL_SECONDS:
            raise ValueError("response exceeded bounded stream budget")
        if raw.strip():
            yield raw

def parse_ndjson(lines, started=None):
    started=time.monotonic() if started is None else started
    text=[]; tools=[]; first=None; first_visible=None; last=None
    for raw in bounded_lines(lines,started):
        row=json.loads(raw)
        if last is not None or "error" in row:
            raise ValueError("invalid Ollama stream")
        msg=row.get("message",{})
        content=msg.get("content","")
        if content or msg.get("thinking") or msg.get("tool_calls"):
            if first is None: first=time.monotonic()-started
        if content:
            if first_visible is None: first_visible=time.monotonic()-started
            text.append(content)
        for call in msg.get("tool_calls",[]):
            tools.append(call["function"])
        if row.get("done") is True:
            last=row
    if last is None:
        raise ValueError("incomplete Ollama stream")
    return {"text":"".join(text),"tools":tools,"ttft_seconds":first,
            "first_visible_seconds":first_visible,"prompt_tokens":last.get("prompt_eval_count"),
            "completion_tokens":last.get("eval_count"),
            "load_seconds":ns_to_sec(last.get("load_duration")),
            "prefill_tps":rate(last.get("prompt_eval_count"),last.get("prompt_eval_duration")),
            "decode_tps":rate(last.get("eval_count"),last.get("eval_duration"))}

def parse_sse(lines, started=None):
    started=time.monotonic() if started is None else started
    text=[]; calls={}; first=None; visible=None; usage={}; done=False; finish=False
    for raw in bounded_lines(lines,started):
        if raw.startswith(b":"):
            continue
        if not raw.startswith(b"data: ") or done:
            raise ValueError("invalid SSE framing")
        data=raw[6:].strip()
        if data==b"[DONE]":
            done=True
            continue
        row=json.loads(data)
        if "error" in row:
            raise ValueError("gateway stream error")
        if isinstance(row.get("usage"),dict):
            usage=row["usage"]
        for choice in row.get("choices",[]):
            if choice.get("index",0)!=0:
                raise ValueError("multiple choices not allowed")
            delta=choice.get("delta",{})
            content=delta.get("content")
            if content or delta.get("reasoning_content") or delta.get("tool_calls"):
                if first is None: first=time.monotonic()-started
            if content:
                if visible is None: visible=time.monotonic()-started
                text.append(content)
            for call in delta.get("tool_calls",[]):
                record=calls.setdefault(call["index"],{"name":"","arguments":""})
                for key in record:
                    record[key]+=call.get("function",{}).get(key,"")
            if choice.get("finish_reason") in ("stop","tool_calls"): finish=True
    if not done or not finish:
        raise ValueError("incomplete SSE stream")
    tools=[{"name":v["name"],"arguments":json.loads(v["arguments"])} for _,v in sorted(calls.items())]
    return {"text":"".join(text),"tools":tools,"ttft_seconds":first,
            "first_visible_seconds":visible,"prompt_tokens":usage.get("prompt_tokens"),
            "completion_tokens":usage.get("completion_tokens"),
            "load_seconds":None,"prefill_tps":None,"decode_tps":None}

def request_stream(mode, model, context, task, padding, key=None):
    fixture=build_task(task,padding)
    payload={"model":model,"messages":[{"role":"user","content":fixture["prompt"]}],"stream":True}
    if fixture["tools"]: payload["tools"]=fixture["tools"]
    headers={"Content-Type":"application/json"}
    if mode=="ollama":
        payload["options"]={"temperature":0,"seed":42,"num_ctx":context,"num_predict":512}
        url=OLLAMA+"/api/chat"; parse=parse_ndjson
    elif mode=="gateway" and model=="nyra-local" and key:
        headers["Authorization"]="Bearer "+key
        payload.update(temperature=0,seed=42,max_tokens=512,stream_options={"include_usage":True})
        url=GATEWAY+"/v1/chat/completions"; parse=parse_sse
    else:
        raise ValueError("only isolated local model routes permitted")
    opener=build_opener(ProxyHandler({}),NoRedirect())
    start=time.monotonic()
    with opener.open(Request(url,data=json.dumps(payload).encode(),headers=headers),
                     timeout=MAX_CALL_SECONDS) as response:
        return parse(response,start)

def run_suite(request, tasks, trials, padding):
    results=[]
    for trial in range(trials):
        for task in tasks:
            entry={"task":task,"trial":trial+1,"padding_target":padding}
            started=time.monotonic()
            try:
                reply=request(task,padding)
                text=reply.pop("text"); tools=reply.pop("tools")
                entry.update(reply,passed=evaluate(task,text,tools))
            except Exception as exc:
                entry.update(passed=False,failure=type(exc).__name__)
            entry["wall_seconds"]=round(time.monotonic()-started,4)
            results.append(entry)
            if "failure" in entry:
                return results  # no unapproved retries or subsequent GPU work
    return results

def main(argv=None):
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode",choices=("ollama","gateway"))
    parser.add_argument("--model",required=True)
    parser.add_argument("--artifact-digest",required=True,help="64 lowercase SHA256 hex; no automatic pulls")
    parser.add_argument("--context",type=int,choices=(4096,8192,16384,32768),default=8192)
    parser.add_argument("--padding-target",type=int,choices=(0,8192,16384,32768),default=0)
    parser.add_argument("--trials",type=int,choices=(1,3),default=1)
    parser.add_argument("--phase",choices=("cold-load","cold-prompt","warm"),required=True)
    parser.add_argument("--run",action="store_true")
    parser.add_argument("--confirm-isolated-no-cloud",action="store_true")
    args=parser.parse_args(argv)
    report={"schema_version":VERSION,"mode":args.mode,"phase_operator_attested":args.phase,
            "requested_context":args.context,"artifact_digest":args.artifact_digest,
            "settings":{"temperature":0,"seed":42,"max_output_tokens":512,"serial":True},
            "route_backend_verified":False,"paid_attempts_verified":None,
            "image_support":"not measured","peak_vram_mib":None,"peak_ram_bytes":None,
            "notes":"Gateway alias is not proof of actual backend; collect backend receipts, host peak metrics, effective context and egress separately."}
    if not args.run:
        report.update(status="dry-run",results=[])
        print(json.dumps(report,indent=2)); return 0
    try:
        if not args.confirm_isolated_no_cloud or not re.fullmatch(r"[0-9a-f]{64}",args.artifact_digest):
            raise ValueError("explicit isolated local confirmation and digest required")
        if args.padding_target and args.context < args.padding_target:
            raise ValueError("padding target exceeds requested context")
        if args.mode=="ollama":
            if not valid_model(args.model): raise ValueError("exact local tag required")
            verify_artifact(select_local_model(args.model,api("/api/tags"),api("/api/ps")),args.artifact_digest)
            key=None
        else:
            if args.model!="nyra-local": raise ValueError("gateway permits only nyra-local")
            key=os.environ.get("NYRA_PILOT_BENCH_KEY")
            if not key: raise ValueError("dedicated local-only test key required")
        def request(task,padding):
            before=probe_gpu()
            if before["free_mib"]<2048: raise ValueError("GPU headroom below threshold")
            reply=request_stream(args.mode,args.model,args.context,task,padding,key)
            after=probe_gpu()
            reply.update(gpu_before=before,gpu_after=after)
            if after["free_mib"]<2048: raise ValueError("GPU headroom below threshold")
            return reply
        rows=run_suite(request,TASKS,args.trials,args.padding_target)
        valid=[r["wall_seconds"] for r in rows if r["passed"]]
        report.update(status="measured-client-only",results=rows,valid_completed=len(valid),
                      median_success_seconds=statistics.median(valid) if valid else None,
                      expected_trials=len(TASKS)*args.trials)
        print(json.dumps(report,indent=2))
        return 0 if len(valid)==len(TASKS)*args.trials else 2
    except Exception as exc:
        report.update(status="blocked",failure=type(exc).__name__,results=[])
        print(json.dumps(report,indent=2)); return 1

if __name__ == "__main__":
    raise SystemExit(main())

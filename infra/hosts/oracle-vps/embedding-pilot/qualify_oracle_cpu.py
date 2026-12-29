#!/usr/bin/env python3
"""Offline CPU-only qualification for the pinned synthetic embedding candidate.
No downloads, HTTP server, memory writes, private prompts, or alternate provider.
"""
import hashlib
import importlib.metadata
import json
import os
import pathlib
import socket
import resource
import stat
import time
import numpy as np

P=pathlib.Path(__file__).resolve().parent
PREPROCESSING="1cde7493ab93f51a69d87f608edc04b13da420dee92cec8d3e7602327d282e59"
MODEL_SHA="c9729cc84cbd0e9fecc759505d2be65916c9fe05222d7ea26c65fcb3382af38d"
DIM=768
SYNTHETIC=("fixture alpha apple orchard", "fixture alpha apple orchard", "fixture beta blue bicycle")

def sha(data):return hashlib.sha256(data).hexdigest()
def private_dir(path):
    info=path.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid!=os.getuid() or stat.S_IMODE(info.st_mode)!=0o700:
        raise ValueError("Expected private owner-only directory")
def fingerprint(info):
    return (info.st_dev,info.st_ino,info.st_size,info.st_mtime_ns,info.st_ctime_ns)
def read_asset(path, meta):
    fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    with os.fdopen(fd,"rb") as f:
        before=os.fstat(f.fileno())
        if not stat.S_ISREG(before.st_mode) or before.st_uid!=os.getuid() or before.st_mode&0o077 or before.st_size!=meta["bytes"]:
            raise ValueError("Asset identity, size or permissions invalid")
        data=f.read(meta["bytes"]+1)
        if fingerprint(os.fstat(f.fileno()))!=fingerprint(before) or len(data)!=meta["bytes"] or sha(data)!=meta["sha256"]:
            raise ValueError("Asset hash or fingerprint mismatch")
    return data
def pooled(hidden, mask):
    if hidden.ndim!=3 or hidden.shape[-1]!=DIM or hidden.shape[:2]!=mask.shape or not np.all(np.isfinite(hidden)):
        raise ValueError("Unexpected token output")
    if mask.ndim!=2 or not np.all((mask==0)|(mask==1)) or np.any(mask.sum(axis=1)==0):
        raise ValueError("Unexpected attention mask")
    h=hidden.astype(np.float32,copy=False)
    weighted=h*mask[...,None].astype(np.float32)
    mean=weighted.sum(axis=1,dtype=np.float32)/mask.sum(axis=1,keepdims=True).astype(np.float32)
    norm=np.linalg.norm(mean,axis=1,keepdims=True)
    if not np.all(np.isfinite(norm)) or np.any(norm<=0):raise ValueError("Invalid embedding norm")
    return mean/norm
def assert_fixture(a,b):
    if a.shape!=(3,DIM) or b.shape!=a.shape or not np.all(np.isfinite(a)) or not np.all(np.isfinite(b)):
        raise ValueError("Embedding shape/finite gate failed")
    if not np.allclose(np.linalg.norm(a,axis=1),1,rtol=0,atol=1e-5):
        raise ValueError("Normalization gate failed")
    if not np.allclose(a,b,rtol=0,atol=1e-6) or not np.allclose(a[0],a[1],rtol=0,atol=1e-6):
        raise ValueError("Repeatability gate failed")
    if float(a[0]@a[2])>=1-1e-5:
        raise ValueError("Distinct-input collapse")
def swap():
    return {x.split()[0]:int(x.split()[1]) for x in pathlib.Path("/proc/vmstat").read_text().splitlines() if x.split()[0] in ("pswpin","pswpout")}
def load_pipeline():
    # Run inside a fresh network namespace, not the host's ordinary network.
    if any(name!="lo" for _,name in socket.if_nameindex()):
        raise SystemExit("Network isolation required; no model loaded")
    private_dir(P); root=P/"assets"; private_dir(root); private_dir(root/"onnx")
    available=next(int(x.split()[1]) for x in pathlib.Path("/proc/meminfo").read_text().splitlines() if x.startswith("MemAvailable:"))
    if available<6*1024*1024:raise SystemExit("Insufficient Oracle memory; no model loaded")
    baseline=swap()
    for name,version in (("onnxruntime","1.25.0"),("tokenizers","0.22.2"),("numpy","2.4.4")):
        if importlib.metadata.version(name)!=version:raise ValueError("Runtime pin mismatch")
    manifest=json.loads((P/"manifest.json").read_text())
    pre=manifest["preprocessing"]
    if sha(json.dumps(pre,sort_keys=True,separators=(",",":")).encode())!=PREPROCESSING or manifest["preprocessing_sha256"]!=PREPROCESSING:
        raise ValueError("Preprocessing manifest changed")
    allowed={"onnx/model_quantized.onnx","tokenizer.json","config.json","tokenizer_config.json","special_tokens_map.json","vocab.txt","quantize_config.json"}
    if set(manifest["assets"])!=allowed or any(pre["artifact_sha256"][k]!=v["sha256"] for k,v in manifest["assets"].items()):
        raise ValueError("Artifact manifest changed")
    if manifest["assets"]["onnx/model_quantized.onnx"]["sha256"]!=MODEL_SHA:raise ValueError("Model pin mismatch")
    assets={k:read_asset(root/k,v) for k,v in manifest["assets"].items()}
    import onnxruntime as ort
    from tokenizers import Tokenizer
    ort.disable_telemetry_events()
    tok=Tokenizer.from_str(assets["tokenizer.json"].decode("utf-8"))
    pad=tok.token_to_id("[PAD]")
    if pad is None:raise ValueError("Missing pinned pad token")
    tok.enable_padding(direction="right",pad_id=pad,pad_token="[PAD]",pad_type_id=0)
    tok.enable_truncation(max_length=512,strategy="longest_first",direction="right")
    opts=ort.SessionOptions();opts.intra_op_num_threads=1;opts.inter_op_num_threads=1
    opts.add_session_config_entry("session.intra_op.allow_spinning","0")
    opts.execution_mode=ort.ExecutionMode.ORT_SEQUENTIAL
    start=time.perf_counter()
    # Serialized bytes prevent a path substitution after hashing and reject
    # external-data models that cannot be resolved from the verified bytes.
    session=ort.InferenceSession(assets["onnx/model_quantized.onnx"],sess_options=opts,providers=["CPUExecutionProvider"])
    session.disable_fallback()
    if session.get_providers()!=["CPUExecutionProvider"]:raise ValueError("CPU provider gate failed")
    load=time.perf_counter()-start
    actual={x.name:x.type for x in session.get_inputs()}
    if not {"input_ids","attention_mask"}<=set(actual)<={"input_ids","attention_mask","token_type_ids"} or any(x!="tensor(int64)" for x in actual.values()):
        raise ValueError("Unsupported model input signature")
    if "last_hidden_state" not in {x.name for x in session.get_outputs()}:
        raise ValueError("Expected token-state output absent")
    def embed(texts):
        if type(texts) is not list or not 1<=len(texts)<=4 or any(type(t) is not str or not t.strip() or len(t)>2048 for t in texts) or sum(len(t.encode("utf-8")) for t in texts)>8192:
            raise ValueError("Input bounds exceeded")
        enc=tok.encode_batch(texts,add_special_tokens=True)
        if any(e.overflowing for e in enc):raise ValueError("Token limit exceeded")
        input_ids=np.array([e.ids for e in enc],dtype=np.int64)
        mask=np.array([e.attention_mask for e in enc],dtype=np.int64)
        types=np.array([e.type_ids for e in enc],dtype=np.int64)
        available_inputs={"input_ids":input_ids,"attention_mask":mask,"token_type_ids":types}
        h=session.run(["last_hidden_state"],{k:available_inputs[k] for k in actual})[0]
        if swap()!=baseline:raise ValueError("Swap activity; qualification denied")
        return pooled(h,mask),int(mask.sum())
    return embed,load,manifest,baseline
def main():
    embed,load,manifest,baseline=load_pipeline()
    def one():
        t=time.perf_counter();a,_=embed(list(SYNTHETIC))
        return a,round((time.perf_counter()-t)*1000,3)
    a,t1=one();b,t2=one();assert_fixture(a,b)
    if swap()!=baseline:raise ValueError("Swap activity; qualification denied")
    usage=resource.getrusage(resource.RUSAGE_SELF)
    print(json.dumps({"process_peak_rss_mib":round(usage.ru_maxrss/1024,2),"cpu_seconds":round(usage.ru_utime+usage.ru_stime,3),"status":"synthetic_cpu_shape_repeatability_pass","candidate_id":manifest["candidate_id"],"model_sha256":MODEL_SHA,"preprocessing_sha256":PREPROCESSING,"provider":"CPUExecutionProvider","dimensions":DIM,"batch":3,"cold_load_seconds":round(load,3),"first_batch_ms":t1,"repeat_batch_ms":t2,"duplicate_cosine":float(a[0]@a[1]),"distinct_cosine":float(a[0]@a[2]),"max_repeat_abs_delta":float(np.max(np.abs(a-b))),"max_duplicate_abs_delta":float(np.max(np.abs(a[0]-a[1]))),"norm_max_abs_error":float(np.max(np.abs(np.linalg.norm(a,axis=1)-1))),"synthetic_vectors_sha256_f32le":sha(a.astype("<f4",copy=False).tobytes()),"worker_distinct_cosine_reference":0.6782994866371155,"worker_distinct_cosine_abs_delta":abs(float(a[0]@a[2])-0.6782994866371155),"worker_cosine_tolerance":0.005,"worker_cosine_within_tolerance":abs(float(a[0]@a[2])-0.6782994866371155)<=0.005,"network_namespace_loopback_only":True,"memory_writes":0,"legacy_route_changed":False},sort_keys=True))
if __name__=="__main__":main()

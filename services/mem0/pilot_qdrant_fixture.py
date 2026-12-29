#!/usr/bin/env python3
"""Disposable synthetic fixture: actual isolated Qdrant, exact SQLite policy.
Never run against production; only loopback in network-none trial namespace.
"""
import dataclasses,datetime,json,os,pathlib,re,socket,sys,time,urllib.request,urllib.error
from pilot_policy import Scope,WriterContext,propose,Candidate,PolicyError
from pilot_ledger import FixtureLedger

ROOT=pathlib.Path("/trial-ledger")
LEDGER=ROOT/"nyra-synthetic-authority-v1.sqlite3"
BASE="http://127.0.0.1:6333"
ORIGINAL="fixture_nyra_original"
RESTORED="fixture_nyra_restored"
NOW=datetime.datetime(2026,12,29,tzinfo=datetime.timezone.utc)
A=Scope("fixture-tenant-a","fixture-user-a","assistant-preference","agent")
B=Scope("fixture-tenant-b","fixture-user-b","assistant-preference","agent")
AOWNER=dataclasses.replace(A,role="owner")
BOWNER=dataclasses.replace(B,role="owner")
AW=WriterContext("fixture-existing-policy-writer",AOWNER)
BW=WriterContext("fixture-existing-policy-writer",BOWNER)
OPENER=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def call(method,path,body=None):
    r=urllib.request.Request(BASE+path,method=method,data=json.dumps(body,separators=(",",":")).encode() if body is not None else None,headers={"Content-Type":"application/json"})
    try:
        with OPENER.open(r,timeout=20) as f:
            data=json.load(f)
            if f.status!=200:raise RuntimeError("Unexpected HTTP status")
            return data
    except urllib.error.HTTPError as e:
        print("synthetic_request_http_error",method,path,e.code,flush=True)
        raise
def payload(rec):
    d=dataclasses.asdict(rec)
    for k in ("proposed_at","expires_at","approved_at"):
        if d[k] is not None:d[k]=d[k].isoformat()
    return d
def candidate(d):
    data=dict(d)
    for k in ("proposed_at","expires_at","approved_at"):
        if data[k] is not None:data[k]=datetime.datetime.fromisoformat(data[k])
    return Candidate(**data)
def vector(i):
    v=[0.0]*768;v[i]=1.0;return v
def query(collection,scope=None):
    body={"query":vector(0),"limit":10,"with_payload":True,"with_vector":False}
    if scope is not None:body["filter"]={"must":[{"key":key,"match":{"value":getattr(scope,key)}} for key in ("tenant","user","purpose")]}
    d=call("POST","/collections/"+collection+"/points/query",body)["result"]["points"]
    return [candidate(x["payload"]) for x in d]
def commit(ledger,writer,owner,scope,key,value,event):
    rec=propose(scope,{"key":key,"value":value},now=NOW)
    rev,gen=ledger.review_state(writer,owner,key)
    approved=ledger.commit_candidate(writer,owner,event,rec,expected_current_revision=rev,expected_generation=gen,now=NOW)
    assert approved is not None
    return rec,approved
def preflight():
    assert all(name=="lo" for _,name in socket.if_nameindex())
    assert ROOT.stat().st_uid==os.getuid() and ROOT.stat().st_mode&0o777==0o700
    v=call("GET","/");assert v["version"]=="1.21.0"
    return v["version"]
def phase1():
    version=preflight()
    assert not call("GET","/collections")["result"]["collections"]
    ledger=FixtureLedger(LEDGER,create=True)
    try:
        ledger.initialize_scope(AW,AOWNER,consent=True);ledger.initialize_scope(BW,BOWNER,consent=True)
        old_candidate,old=commit(ledger,AW,AOWNER,A,"theme","dark","fixture-event-a-theme")
        _,keep=commit(ledger,AW,AOWNER,A,"reply-length","brief","fixture-event-a-length")
        _,other=commit(ledger,BW,BOWNER,B,"theme","light","fixture-event-b-theme")
        t0=time.monotonic()
        call("PUT","/collections/"+ORIGINAL,{"vectors":{"size":768,"distance":"Cosine"}})
        call("PUT","/collections/"+ORIGINAL+"/points?wait=true",{"points":[{"id":i,"vector":vector(i-1),"payload":payload(rec)} for i,rec in enumerate([old,keep,other],1)]})
        raw=query(ORIGINAL);a_raw=query(ORIGINAL,A);b_raw=query(ORIGINAL,B)
        assert len(raw)==3 and len(a_raw)==2 and len(b_raw)==1
        assert set(x.revision for x in ledger.recall(A,raw,now=NOW))=={old.revision,keep.revision}
        assert ledger.recall(B,a_raw,now=NOW)==[] and ledger.recall(A,b_raw,now=NOW)==[]
        snapshot=call("POST","/collections/"+ORIGINAL+"/snapshots?wait=true")["result"]
        name=snapshot["name"];assert re.fullmatch(r"[a-zA-Z0-9_.-]+\.snapshot",name)
        assert snapshot["size"]>0
        rev,gen=ledger.review_state(AW,AOWNER,"theme");assert rev==old.revision
        call("POST","/collections/"+ORIGINAL+"/points/delete?wait=true",{"points":[1]})
        ledger.forget_preference(AW,AOWNER,"fixture-event-forget-theme","theme",expected_current_revision=rev,expected_generation=gen)
        assert len(query(ORIGINAL))==2
        assert ledger.recall(A,[old],now=NOW)==[]
        assert ledger.commit_candidate(AW,AOWNER,"fixture-event-a-theme",old_candidate,expected_current_revision=None,expected_generation=0,now=NOW) is None
        try:
            ledger.commit_candidate(AW,AOWNER,"fixture-event-stale-replay",old_candidate,expected_current_revision=None,expected_generation=0,now=NOW)
        except PolicyError:pass
        else:raise AssertionError("Stale approval replay accepted")
        opts={"location":"file:///qdrant/storage/snapshots/"+ORIGINAL+"/"+name,"priority":"snapshot"}
        if snapshot.get("checksum"):opts["checksum"]=snapshot["checksum"]
        call("PUT","/collections/"+RESTORED+"/snapshots/recover?wait=true",opts)
        restored=query(RESTORED);a_restored=query(RESTORED,A)
        assert len(restored)==3 and len(a_restored)==2 and any(r.revision==old.revision for r in a_restored)
        assert ledger.recall(A,restored,now=NOW)==[keep]
        assert ledger.recall(B,a_restored,now=NOW)==[]
        assert ledger.recall(B,restored,now=NOW)==[other]
        print(json.dumps({"phase":"snapshot_restore","version":version,"network_none_verified":True,"dimensions":768,"original_inserted":3,"tenant_a_raw":2,"tenant_b_raw":1,"cross_tenant_denied":True,"snapshot_bytes":snapshot["size"],"snapshot_checksum_present":bool(snapshot.get("checksum")),"original_after_delete":2,"restored_raw":3,"restored_a_raw":2,"restored_a_authorized":1,"stale_deleted_fact_recall":0,"duplicate_event_no_write":True,"stale_generation_denied":True,"wall_seconds":round(time.monotonic()-t0,3)}),flush=True)
    finally:ledger.close()
def phase2():
    version=preflight();ledger=FixtureLedger(LEDGER,create=False)
    try:
        raw=query(RESTORED);a_raw=query(RESTORED,A);b_raw=query(RESTORED,B)
        assert len(raw)==3 and len(a_raw)==2 and len(b_raw)==1
        permitted=ledger.recall(A,raw,now=NOW)
        assert len(permitted)==1 and permitted[0].key=="reply-length"
        assert any(x.key=="theme" for x in a_raw)
        assert ledger.recall(B,a_raw,now=NOW)==[]
        assert ledger.recall(A,b_raw,now=NOW)==[]
        assert len(ledger.recall(B,raw,now=NOW))==1
        rev,gen=ledger.review_state(AW,AOWNER,"theme");assert rev is None and gen==2
        print(json.dumps({"phase":"after_server_and_ledger_reopen","version":version,"restored_raw":3,"tenant_a_raw":2,"tenant_a_authorized":1,"deleted_revision_suppressed":True,"generation_after_delete":gen,"second_tenant_denial":True,"tenant_b_own_recall":1}),flush=True)
    finally:ledger.close()
if __name__=="__main__":
    if not __debug__:
        raise SystemExit("Synthetic safety assertions must be enabled")
    assert len(sys.argv)==2 and sys.argv[1] in ("phase1","phase2")
    (phase1 if sys.argv[1]=="phase1" else phase2)()

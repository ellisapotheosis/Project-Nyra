#!/usr/bin/env python3
"""Offline owner-reviewed one-use handoff. No live executor, network or keys."""
from __future__ import annotations
import argparse
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
import time

MAX_INPUT = 8192
MAX_OUTPUT = 16384
MAX_DOCUMENT = 32768
MAX_FIELD = 800
TIMEOUT = 120
MAX_APPROVAL_TTL = 900
TASK_ID = re.compile(r"[a-z0-9][a-z0-9-]{1,62}[a-z0-9]\Z")
HASH = re.compile(r"[a-f0-9]{64}\Z")
CLASSES = {
    "public-sanitized": ("codex", "nyra-local", "oracle-dev", "owner-reviewed-parent-only"),
    "laptop-local": ("owner-local", "nyra-private", "laptop-local", "owner-local-only"),
}

class Denied(ValueError):
    """Policy denial. Never includes task content or raw output."""


def _unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result: raise Denied("duplicate field")
        result[key] = value
    return result


def _nonfinite(_):
    raise Denied("invalid number")


def canonical(value):
    try:
        return json.dumps(value, sort_keys=True, separators=(",", ":"),
                          ensure_ascii=False, allow_nan=False).encode("utf-8")
    except (TypeError, ValueError, UnicodeError, RecursionError):
        raise Denied("invalid document") from None


def decode(raw, limit=MAX_DOCUMENT):
    if not isinstance(raw, bytes) or len(raw) > limit:
        raise Denied("document size")
    try:
        return json.loads(raw.decode("utf-8"), object_pairs_hook=_unique,
                          parse_constant=_nonfinite)
    except (ValueError, UnicodeError, RecursionError):
        raise Denied("invalid document") from None


def digest(value):
    return hashlib.sha256(canonical(value)).hexdigest()


def _task_id(task):
    if type(task) is not str or not TASK_ID.fullmatch(task):
        raise Denied("invalid task ID")
    return task


def _hash(value):
    if type(value) is not str or not HASH.fullmatch(value):
        raise Denied("invalid digest")
    return value


def _text(value, limit):
    if type(value) is not str or not value.strip(): raise Denied("missing text")
    try:
        if len(value.encode("utf-8")) > limit or any(ord(c) < 32 and c not in "\n\t" for c in value):
            raise Denied("text size or control characters")
    except UnicodeError:
        raise Denied("invalid UTF-8 text") from None
    return value


def build_manifest(task, data_class, text, findings):
    _task_id(task);_text(text, MAX_INPUT)
    if type(data_class) is not str or data_class not in CLASSES:
        raise Denied("unsupported data class")
    if type(findings) is not int or not 1 <= findings <= 5:
        raise Denied("finding count")
    owner, alias, site, visibility = CLASSES[data_class]
    return {
        "schema_version": 1, "task_id": task, "owner": owner,
        "data_class": data_class, "model_alias": alias,
        "execution_site": site, "result_visibility": visibility,
        "allowed_input": {"kind": "owner-reviewed-inline-text", "text": text},
        "allowed_tools": [], "nested_agents": False, "repository_access": False,
        "arbitrary_path_access": False, "provider_overrides": False,
        "attempt_limit": 1, "timeout_seconds": TIMEOUT,
        "credential_contract": {"models": [alias], "allowed_routes": ["/v1/chat/completions"],
            "max_parallel_requests": 1, "rpm_limit": 1, "duration_seconds_max": 1800,
            "admin": False, "mcp": False, "skills": False, "a2a": False, "fallback": False},
        "output_schema": {"version": "nyra-review-findings-v1", "max_bytes": MAX_OUTPUT,
            "findings_count": findings, "finding_fields": ["id","finding","evidence","suggested_test"]},
        "acceptance_test": {"kind": "literal-evidence-v1", "required_findings": findings,
            "evidence_must_quote_input": True, "parent_or_local_owner_verifies_semantics": True,
            "executes_tests": False},
    }


def validate_manifest(value):
    try:
        if type(value) is not dict: raise Denied("manifest shape")
        expected = build_manifest(value["task_id"], value["data_class"],
                                  value["allowed_input"]["text"], value["output_schema"]["findings_count"])
        if canonical(value) != canonical(expected): raise Denied("manifest scope differs")
        return expected
    except (KeyError, TypeError, Denied):
        raise Denied("manifest scope differs") from None


def validate_output(manifest, raw):
    m = validate_manifest(manifest)
    value = decode(raw, MAX_OUTPUT)
    count = m["output_schema"]["findings_count"]
    if (type(value) is not dict or set(value) != {"task_id", "findings"}
        or value["task_id"] != m["task_id"] or type(value["findings"]) is not list
        or len(value["findings"]) != count):
        raise Denied("output schema mismatch")
    for i, item in enumerate(value["findings"], 1):
        if (type(item) is not dict or set(item) != {"id", "finding", "evidence", "suggested_test"}
                or item["id"] != f"F{i}"):
            raise Denied("finding schema mismatch")
        for field in ("finding", "evidence", "suggested_test"):
            _text(item[field], MAX_FIELD)
        if item["evidence"] not in m["allowed_input"]["text"]:
            raise Denied("evidence is not a literal approved input quote")
    return value


def _now(value):
    if value is None: return int(time.time())
    if type(value) is not int or value < 0: raise Denied("invalid clock")
    return value


class LeaseStore:
    """Linux owner-only dirfd ledger. Exclusive terminal markers never replay."""
    def __init__(self, root):
        p = Path(root)
        try:
            if not p.is_absolute() or p.resolve(strict=True) != p or any(
                    ((x / ".git").exists() or (x / ".git").is_symlink()) for x in (p,*p.parents)):
                raise Denied("ledger must be canonical outside Git")
            self.fd = os.open(p, os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
            try: self._check_dir(self.fd)
            except BaseException:
                os.close(self.fd);raise
        except OSError:
            raise Denied("unsafe ledger directory") from None

    @staticmethod
    def _check_dir(fd):
        s = os.fstat(fd)
        if not stat.S_ISDIR(s.st_mode) or s.st_uid != os.getuid() or stat.S_IMODE(s.st_mode) != 0o700:
            raise Denied("ledger directory must be owner-only 0700")

    def close(self): os.close(self.fd)

    @contextmanager
    def _task(self, task, create=False):
        _task_id(task)
        try:
            if create:
                os.mkdir(task,mode=0o700,dir_fd=self.fd)
                os.fsync(self.fd)
            fd=os.open(task,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=self.fd)
        except OSError:
            raise Denied("unknown, existing or unsafe task") from None
        try:
            self._check_dir(fd)
            yield fd
        finally: os.close(fd)

    @staticmethod
    def _read(fd,name):
        try:
            file=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=fd)
            with os.fdopen(file,"rb") as stream:
                s=os.fstat(stream.fileno())
                if (not stat.S_ISREG(s.st_mode) or s.st_uid!=os.getuid() or s.st_mode&0o077
                        or s.st_nlink!=1 or s.st_size>MAX_DOCUMENT):
                    raise Denied("unsafe ledger file")
                return decode(stream.read(MAX_DOCUMENT+1))
        except OSError:
            raise Denied("missing or unsafe ledger file") from None

    @staticmethod
    def _write(fd,name,value):
        raw=canonical(value)
        if len(raw)>MAX_DOCUMENT: raise Denied("ledger document size")
        try:
            file=os.open(name,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600,dir_fd=fd)
            with os.fdopen(file,"wb") as stream:
                stream.write(raw);stream.flush();os.fsync(stream.fileno())
            os.fsync(fd)
        except OSError:
            raise Denied("already recorded or unsafe ledger state") from None

    @staticmethod
    def _exists(fd,name):
        try: os.stat(name,dir_fd=fd,follow_symlinks=False);return True
        except FileNotFoundError:return False
        except OSError:raise Denied("unsafe ledger state") from None

    def _manifest(self,fd,task,expected=None):
        m=validate_manifest(self._read(fd,"manifest.json"))
        if m["task_id"]!=task or (expected is not None and digest(m)!=_hash(expected)):
            raise Denied("manifest digest or task mismatch")
        return m

    def prepare(self,task,data_class,text,findings):
        m=build_manifest(task,data_class,text,findings)
        with self._task(task,True) as fd:self._write(fd,"manifest.json",m)
        return digest(m)

    def review(self,task):
        with self._task(task) as fd:return self._manifest(fd,task)

    def approve(self,task,expected,attest_data_class,ttl,*,now=None):
        now=_now(now)
        if type(ttl) is not int or not 1<=ttl<=MAX_APPROVAL_TTL:
            raise Denied("approval lifetime")
        with self._task(task) as fd:
            m=self._manifest(fd,task,expected)
            if attest_data_class!=m["data_class"] or self._exists(fd,"terminal.json"):
                raise Denied("owner classification/terminal state")
            self._write(fd,"approval.json",{"schema_version":1,"task_id":task,
                "manifest_sha256":digest(m),"owner_attests_data_class":attest_data_class,
                "approved_at":now,"expires_at":now+ttl})
        return {"task_id":task,"status":"owner-approved-offline","manifest_sha256":expected}

    def cancel(self,task,expected,*,now=None):
        now=_now(now)
        with self._task(task) as fd:
            m=self._manifest(fd,task,expected)
            self._write(fd,"terminal.json",{"task_id":task,"manifest_sha256":digest(m),
                "status":"cancelled","at":now})
        return {"task_id":task,"status":"cancelled"}

    def mock_claim(self,task,expected,site,worker_ready,*,now=None):
        """Consume before any hypothetical dispatch. No actual executor exists."""
        now=_now(now)
        if type(worker_ready) is not bool: raise Denied("invalid mock readiness")
        with self._task(task) as fd:
            m=self._manifest(fd,task,expected)
            a=self._read(fd,"approval.json")
            if (type(a) is not dict or set(a)!={"schema_version","task_id","manifest_sha256",
                "owner_attests_data_class","approved_at","expires_at"} or type(a["schema_version"]) is not int or a["schema_version"]!=1
                or a["task_id"]!=task or a["manifest_sha256"]!=expected
                or a["owner_attests_data_class"]!=m["data_class"]
                or type(a["approved_at"]) is not int or type(a["expires_at"]) is not int
                or not 1<=a["expires_at"]-a["approved_at"]<=MAX_APPROVAL_TTL
                or not a["approved_at"]<=now<a["expires_at"]):
                raise Denied("missing, expired or mismatched owner approval")
            if site!=m["execution_site"]: raise Denied("wrong execution site")
            status="mock-consumed" if worker_ready else "offline-no-execution"
            self._write(fd,"terminal.json",{"task_id":task,"manifest_sha256":expected,
                "status":status,"at":now})
        return {"task_id":task,"status":status,"manifest_sha256":expected,
                "model_alias":m["model_alias"],"site":site,"actual_model_requests":0}

    def mock_result(self,task,expected,raw,*,now=None):
        """Record one mock output; never execute suggested tests or return private text."""
        now=_now(now)
        with self._task(task) as fd:
            m=self._manifest(fd,task,expected)
            terminal=self._read(fd,"terminal.json")
            if (not isinstance(terminal,dict) or terminal.get("status")!="mock-consumed"
                or terminal.get("task_id")!=task or terminal.get("manifest_sha256")!=expected
                or type(terminal.get("at")) is not int):
                raise Denied("no consumed mock lease")
            summary={"task_id":task,"manifest_sha256":expected,"status":"mock-rejected-no-replay",
                     "actual_model_requests":0,"at":now}
            try:
                if not terminal["at"]<=now<=terminal["at"]+TIMEOUT:
                    raise Denied("mock result deadline")
                result=validate_output(m,raw)
                summary.update(status="mock-accepted",finding_count=len(result["findings"]))
            except Denied: result=None
            record=dict(summary)
            if result is not None:record["validated_output"]=result
            self._write(fd,"result.json",record)
        return summary


def main(argv=None):
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",required=True,type=Path,help="pre-created private canonical ledger outside Git")
    s=p.add_subparsers(dest="action",required=True)
    q=s.add_parser("prepare");q.add_argument("task");q.add_argument("data_class",choices=CLASSES);q.add_argument("finding_count",type=int)
    q=s.add_parser("review");q.add_argument("task")
    q=s.add_parser("approve");q.add_argument("task");q.add_argument("--sha256",required=True);q.add_argument("--attest-data-class",required=True,choices=CLASSES);q.add_argument("--ttl",required=True,type=int)
    q=s.add_parser("cancel");q.add_argument("task");q.add_argument("--sha256",required=True)
    q=s.add_parser("mock-claim");q.add_argument("task");q.add_argument("--sha256",required=True);q.add_argument("--site",required=True,choices=("oracle-dev","laptop-local"));q.add_argument("--mock-worker-state",required=True,choices=("ready","offline"))
    q=s.add_parser("mock-result");q.add_argument("task");q.add_argument("--sha256",required=True)
    args=p.parse_args(argv)
    store=None
    try:
        store=LeaseStore(args.root)
        if args.action=="prepare":
            raw=sys.stdin.buffer.read(MAX_INPUT+1)
            result={"task_id":args.task,"status":"prepared-unapproved","manifest_sha256":store.prepare(args.task,args.data_class,raw.decode("utf-8"),args.finding_count)}
        elif args.action=="review":
            m=store.review(args.task)
            result={"task_id":args.task,"manifest_sha256":digest(m),"owner":m["owner"],"data_class":m["data_class"],"model_alias":m["model_alias"],"byte_count":len(m["allowed_input"]["text"].encode("utf-8"))}
        elif args.action=="approve":result=store.approve(args.task,args.sha256,args.attest_data_class,args.ttl)
        elif args.action=="cancel":result=store.cancel(args.task,args.sha256)
        elif args.action=="mock-claim":result=store.mock_claim(args.task,args.sha256,args.site,args.mock_worker_state=="ready")
        else:result=store.mock_result(args.task,args.sha256,sys.stdin.buffer.read(MAX_OUTPUT+1))
        print(canonical(result).decode("utf-8"))
        return int(result.get("status") in {"offline-no-execution","mock-rejected-no-replay"})
    except (Denied,OSError,UnicodeError):
        print("Owner handoff blocked; no inputs or credentials displayed.",file=sys.stderr)
        return 1
    finally:
        if store is not None:store.close()

if __name__=="__main__":raise SystemExit(main())

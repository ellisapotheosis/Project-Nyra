#!/usr/bin/env python3
"""Run exactly one synthetic OpenCode V2 review in an approved Linux sandbox.

The runner checks a reviewed binary, a fresh workspace and explicit UID;
external OS filesystem/network isolation and cgroup cleanup are prerequisites.
It does NOT create a security sandbox or verify provider-side cost enforcement.
No arbitrary prompts, paths from the model, shell, automatic retries or tools.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import resource
import signal
import stat
import subprocess
import sys

import handoff
import preflight

VERSION = "2.6.6"
STATE_DIRS = ("home", "config", "data", "state", "cache", "tmp")
FILE_LIMIT = 16 * 1024 * 1024
MAX_EVENTS = 128 * 1024


def _private_path(path, directory):
    info = path.lstat()
    if path.is_symlink() or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError("Pilot paths must be owner-only, not symlinks.")
    if not (stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode)):
        raise ValueError("Unexpected pilot file type.")
    if not directory and info.st_size > 65536:
        raise ValueError("Unexpected pilot file size.")


def invocation(root, task_id, binary, sha256):
    """Validate a fixed fresh pilot and return command/private environment.

    This does not run the reviewed executable or inspect other credentials.
    """
    expected = handoff.manifest(task_id)
    root, binary = Path(root), Path(binary)
    if (not root.is_absolute() or root.resolve(strict=True) != root
            or not binary.is_absolute() or binary.resolve(strict=True) != binary):
        raise ValueError("Use canonical absolute pilot and executable paths.")
    if any((ancestor / ".git").exists() for ancestor in (root, *root.parents)):
        raise ValueError("Pilot must be outside Git.")
    _private_path(root, True)
    if {p.name for p in root.iterdir()} != set(STATE_DIRS) | {"workspace", "manifest.json", "prompt.txt"}:
        raise ValueError("Pilot is not fresh or already attempted.")
    for part in STATE_DIRS + ("workspace",):
        path = root / part
        _private_path(path, True)
        if part != "workspace" and any(path.iterdir()):
            raise ValueError("Pilot state is not empty.")
    workspace = root / "workspace"
    if {p.name for p in workspace.iterdir()} != {"opencode.json"}:
        raise ValueError("Workspace is not isolated from unrelated files.")
    for path in (workspace / "opencode.json", root / "manifest.json", root / "prompt.txt"):
        _private_path(path, False)
    preflight.check_opencode(json.loads((workspace / "opencode.json").read_text()), "local")
    if not preflight.exact(json.loads((root / "manifest.json").read_text()), expected):
        raise ValueError("Manifest mismatch.")
    if (root / "prompt.txt").read_text() != handoff.prompt(task_id):
        raise ValueError("Prompt differs from the embedded synthetic fixture.")
    if not re.fullmatch(r"[a-f0-9]{64}", sha256):
        raise ValueError("Expected reviewed SHA256 digest.")
    info = binary.lstat()
    if not stat.S_ISREG(info.st_mode) or binary.is_symlink():
        raise ValueError("Expected reviewed regular executable.")
    with binary.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    if digest != sha256:
        raise ValueError("OpenCode binary digest mismatch.")
    key = os.environ.get("NYRA_LOCAL_WORKER_KEY", "")
    if not key or len(key) > 512 or not key.isascii() or any(c.isspace() for c in key):
        raise ValueError("Dedicated lane key missing or invalid.")
    # Never inherit parent credentials, proxies, provider configuration, paths
    # or auth files. Do not put the key in process command-line arguments.
    env = {
        "HOME": str(root / "home"),
        "XDG_CONFIG_HOME": str(root / "config"),
        "XDG_DATA_HOME": str(root / "data"),
        "XDG_STATE_HOME": str(root / "state"),
        "XDG_CACHE_HOME": str(root / "cache"),
        "TMPDIR": str(root / "tmp"),
        "PATH": "/usr/bin:/bin",
        "LANG": "C.UTF-8",
        "NYRA_LOCAL_WORKER_KEY": key,
    }
    return [str(binary), "--standalone", "run", "--format", "json",
            "--model", "nyra/nyra-local", "--archived", "--title", task_id, handoff.prompt(task_id)], env


def _limit_child():
    resource.setrlimit(resource.RLIMIT_FSIZE, (FILE_LIMIT, FILE_LIMIT))


def _kill_group(process):
    try:
        os.killpg(process.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass


def _check_linux_identity(expected_uid):
    if (type(expected_uid) is not int or expected_uid <= 0
            or expected_uid != os.getuid() or os.getuid() != os.geteuid()):
        raise ValueError("Run as the independently provisioned unprivileged worker UID.")
    # These checks are necessary but not sufficient to prove isolation.
    status = dict(line.split(":", 1) for line in Path("/proc/self/status").read_text().splitlines() if ":" in line)
    if status.get("NoNewPrivs", "").strip() != "1" or int(status.get("CapEff", "-1"), 16) != 0:
        raise ValueError("Worker must have no-new-privileges and zero effective capabilities.")


def _event_response(path):
    """Parse pinned v2.6.6 CLI NDJSON; reject retries, tools, and multi-turn output."""
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as stream:
        info = os.fstat(stream.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid()
                or info.st_mode & 0o077 or info.st_size > MAX_EVENTS):
            raise ValueError("CLI event file unsafe.")
        raw = stream.read(MAX_EVENTS + 1)
    if len(raw) > MAX_EVENTS:
        raise ValueError("CLI events exceed limit.")
    def unique(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError("Duplicate CLI event field.")
            result[key] = value
        return result
    events = [json.loads(line, object_pairs_hook=unique) for line in raw.splitlines() if line.strip()]
    if not 3 <= len(events) <= 32:
        raise ValueError("Unexpected event count.")
    sessions, messages, text = set(), set(), []
    start = finish = 0
    for event in events:
        if type(event) is not dict or event.get("type") not in {"step_start", "text", "step_finish"}:
            raise ValueError("Unexpected CLI event (including tool or retry).")
        if type(event.get("sessionID")) is not str:
            raise ValueError("Missing session ID.")
        part = event.get("part")
        if type(part) is not dict or part.get("sessionID") != event["sessionID"] or type(part.get("messageID")) is not str:
            raise ValueError("Mismatched CLI event.")
        sessions.add(event["sessionID"])
        messages.add(part["messageID"])
        if event["type"] == "step_start":
            start += 1
        elif event["type"] == "step_finish":
            if part.get("reason") != "stop":
                raise ValueError("CLI did not complete naturally.")
            finish += 1
        else:
            if part.get("type") != "text" or type(part.get("text")) is not str:
                raise ValueError("Expected final text only.")
            text.append(part["text"])
    if len(sessions) != 1 or len(messages) != 1 or start != 1 or finish != 1 or not text:
        raise ValueError("Not one bounded assistant step.")
    result = "".join(text).strip()
    if len(result.encode("utf-8")) > handoff.MAX_RESPONSE:
        raise ValueError("Final text exceeds limit.")
    return json.loads(result, object_pairs_hook=unique)


def run(root, task_id, binary, sha256, expected_uid, approved_isolation):
    if approved_isolation is not True:
        raise ValueError("Live worker disabled until independently verified sandbox approval.")
    _check_linux_identity(expected_uid)
    root, binary = Path(root), Path(binary)
    command, env = invocation(root, task_id, binary, sha256)
    info = binary.stat()
    # Binary path must be on an independently mounted read-only trusted tool
    # path. Root ownership plus no write bits is a local check, not that proof.
    if info.st_uid != 0 or info.st_mode & 0o022 or not os.access(binary, os.X_OK):
        raise ValueError("OpenCode must be independently installed and protected from worker writes.")
    version_env = {k: v for k, v in env.items() if k != "NYRA_LOCAL_WORKER_KEY"}
    check = subprocess.run([str(binary), "--version"], cwd=root / "workspace",
                           env=version_env, capture_output=True, timeout=10, check=False)
    if check.returncode != 0 or check.stdout.decode("utf-8", errors="replace").strip() not in (
        VERSION, "opencode " + VERSION, "opencode v" + VERSION
    ):
        raise ValueError("Installed OpenCode build does not match pinned candidate.")
    # Exclusive marker: any subsequent execution, successful or failed, needs
    # explicit new task/root. Keep evidence; never automatically replay.
    handoff._write(root / "attempt.json", json.dumps({"task_id": task_id, "attempt": 1}) + "\n")
    fdout = os.open(root / "events.ndjson", os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fdout, "wb") as output:
        # No stderr or raw provider response in parent logs. The response file
        # remains local; validate it before using structured findings.
        proc = subprocess.Popen(command, cwd=root / "workspace", env=env, stdin=subprocess.DEVNULL,
                                stdout=output, stderr=subprocess.DEVNULL, start_new_session=True,
                                preexec_fn=_limit_child)
        try:
            code = proc.wait(timeout=handoff.manifest(task_id)["timeout_seconds"])
        except subprocess.TimeoutExpired:
            code = None
        finally:
            _kill_group(proc)
            proc.wait(timeout=5)
    report = {"task_id": task_id, "attempts": 1, "model_alias_requested": "nyra-local",
              "pinned_version": VERSION, "model_identity_verified": False,
              "provider_usage_verified": False, "status": "failed"}
    if code is None:
        report["status"] = "timeout_no_replay"
    elif code == 0:
        try:
            response = _event_response(root / "events.ndjson")
            report.update(handoff.validate_response(task_id, response))
            handoff._write(root / "response.json", json.dumps(response, sort_keys=True) + "\n")
            report["validated_findings"] = response
        except (ValueError, OSError, TypeError):
            report["status"] = "unaccepted_worker_output"
    return report


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("task_id")
    p.add_argument("root", type=Path)
    p.add_argument("--binary", required=True, type=Path)
    p.add_argument("--sha256", required=True)
    p.add_argument("--worker-uid", required=True, type=int)
    p.add_argument("--approved-isolation", action="store_true",
                   help="Confirm external owner-reviewed filesystem, network and cgroup isolation.")
    args = p.parse_args()
    try:
        report = run(args.root, args.task_id, args.binary, args.sha256, args.worker_uid,
                     args.approved_isolation)
    except (OSError, ValueError, TypeError, subprocess.TimeoutExpired):
        p.exit(1, "Worker blocked or failed; no credentials, prompt or response displayed.\n")
    print(json.dumps(report, sort_keys=True))
    return int(report["status"] != "structured_findings_validated")


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""One explicitly approved, synthetic local-only LiteLLM request.

Tests the *client* allowlist and authenticated gateway response; does not
establish actual backend identity, privacy, vendor policy, or billing.
No external URL input, proxy environment, redirects, paid alias or fallback.
"""
from __future__ import annotations

import argparse
import json
import os
import secrets
import sys
from urllib.error import HTTPError, URLError
from urllib.request import Request, build_opener, ProxyHandler, HTTPRedirectHandler

from handoff import manifest
from preflight import exact

BASE = "http://127.0.0.1:14001"
MAX_BODY = 65536


def payload(task_id):
    manifest(task_id)
    return {
        "model": "nyra-local",
        "messages": [{"role": "user", "content": "Return only NYRA-PROBE-" + task_id}],
        "temperature": 0,
        "stream": False,
        "max_tokens": 32,
    }


def validate_payload(task_id, proposed):
    if not exact(proposed, payload(task_id)):
        raise ValueError("Request does not match local-only synthetic probe contract.")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def transport(method, path, key, request_payload):
    if (method, path) not in {("GET", "/v1/models"), ("POST", "/v1/chat/completions")}:
        raise ValueError("Request endpoint denied.")
    if not key or len(key) > 512 or not key.isascii() or any(c.isspace() for c in key):
        raise ValueError("Invalid gateway key format.")
    # Never use inherited proxy settings. Credentials may only reach exact loopback.
    client = build_opener(ProxyHandler({}), NoRedirect())
    body = json.dumps(request_payload).encode("utf-8") if request_payload is not None else None
    req = Request(BASE + path, data=body, method=method, headers={
        "Authorization": "Bearer " + key,
        "Content-Type": "application/json",
    })
    try:
        with client.open(req, timeout=60) as response:
            data = response.read(MAX_BODY + 1)
            if len(data) > MAX_BODY:
                return 0, {}
            parsed = json.loads(data)
            return response.status, parsed if isinstance(parsed, dict) else {}
    except HTTPError as err:
        # Do not consume, log or forward upstream error bodies.
        err.close()
        return err.code, {}
    except (OSError, URLError, ValueError):
        return 0, {}


def probe(task_id, key, send=transport):
    p = payload(task_id)
    validate_payload(task_id, p)
    if not key or len(key) > 512 or not key.isascii() or any(c.isspace() for c in key):
        raise ValueError("Invalid gateway key format.")
    report = {
        "task_id": task_id,
        "route_alias": "nyra-local",
        "invalid_auth_status": None,
        "catalog_status": None,
        "completion_status": None,
        "local_completion_attempts": 0,
        "paid_attempts_by_probe": 0,
        "gateway_or_provider_usage_verified": False,
        "backend_identity_verified": False,
        "status": "not_accepted",
    }
    # Invalid synthetic key first; do not continue if access is not denied.
    status, _ = send("GET", "/v1/models", "nyra-invalid-" + secrets.token_hex(32), None)
    report["invalid_auth_status"] = status
    if status not in (401, 403):
        report["status"] = "invalid_key_not_denied"
        return report
    status, catalog = send("GET", "/v1/models", key, None)
    report["catalog_status"] = status
    if status != 200 or not isinstance(catalog, dict):
        report["status"] = "catalog_unavailable"
        return report
    entries = catalog.get("data")
    if (not isinstance(entries, list) or len(entries) != 1
            or not isinstance(entries[0], dict) or entries[0].get("id") != "nyra-local"):
        report["status"] = "catalog_scope_mismatch"
        return report
    report["local_completion_attempts"] = 1
    status, result = send("POST", "/v1/chat/completions", key, p)
    report["completion_status"] = status
    if status != 200:
        report["status"] = "completion_rejected"
        return report
    try:
        choices = result["choices"]
        answer = choices[0]["message"]["content"]
        if (len(choices) != 1 or result["model"] != "nyra-local"
                or choices[0]["finish_reason"] != "stop"
                or choices[0]["message"].get("tool_calls")
                or answer != "NYRA-PROBE-" + task_id):
            raise ValueError
    except (KeyError, TypeError, IndexError, ValueError, AttributeError):
        report["status"] = "known_answer_or_alias_mismatch"
        return report
    report["status"] = "accepted"
    return report


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("task_id")
    p.add_argument("--approved-loopback", action="store_true",
                   help="Only after owner approves verified private dev gateway, key and route.")
    args = p.parse_args()
    if not args.approved_loopback:
        p.exit(2, "Live probe disabled until explicit private gateway approval.\n")
    try:
        result = probe(args.task_id, os.environ.get("NYRA_LOCAL_WORKER_KEY", ""))
    except (ValueError, OSError, TypeError):
        p.exit(1, "Probe rejected; no secret, prompt or upstream response displayed.\n")
    print(json.dumps(result, sort_keys=True))
    return int(result["status"] != "accepted")


if __name__ == "__main__":
    sys.exit(main())

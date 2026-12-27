"""Check the Oracle AIO gateway on fixed loopback; report only pass/fail states."""

import argparse
import json
import os
import urllib.error
import urllib.request

from benchmark_local import NoRedirect

ORIGIN = "http://127.0.0.1:14000"
ALIAS = "nyra-local"
MAX_BYTES = 256 * 1024
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())


def local_request(path, token=None, payload=None):
    if path not in {"/health/liveliness", "/v1/models", "/v1/chat/completions"}:
        raise ValueError("Unexpected gateway probe path.")
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    if payload is not None:
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(ORIGIN + path, headers=headers,
                                     data=None if payload is None else json.dumps(payload).encode())
    try:
        with OPENER.open(request, timeout=15 if payload else 4) as stream:
            if path == "/health/liveliness":
                return stream.status, None
            raw = stream.read(MAX_BYTES + 1)
            if len(raw) > MAX_BYTES:
                return stream.status, None
            try:
                return stream.status, json.loads(raw)
            except (ValueError, UnicodeError):
                return stream.status, None
    except urllib.error.HTTPError as exc:
        exc.close()
        return exc.code, None
    except (OSError, ValueError):
        return 0, None


def run_checks(request, key, completion=False):
    live, _ = request("/health/liveliness", key)
    denied, _ = request("/v1/models")
    authorized, data = request("/v1/models", key)
    ids = data.get("data") if isinstance(data, dict) else None
    result = {
        "live": live == 200,
        "rejects_missing_key": denied in (401, 403),
        "single_local_alias": authorized == 200 and isinstance(ids, list) and len(ids) == 1
        and isinstance(ids[0], dict) and ids[0].get("id") == ALIAS,
    }
    if completion:
        result["synthetic_completion"] = False
        if all(value for name, value in result.items() if name != "synthetic_completion"):
            status, answer = request("/v1/chat/completions", key, {
                "model": ALIAS,
                "messages": [{"role": "user", "content": "Reply with a short greeting to a fictional workshop."}],
                "max_tokens": 24,
                "stream": False,
            })
            choices = answer.get("choices") if isinstance(answer, dict) else None
            result["synthetic_completion"] = bool(status == 200 and isinstance(choices, list) and choices
                                                   and isinstance(choices[0], dict)
                                                   and isinstance(choices[0].get("message"), dict))
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--execute", action="store_true", help="Probe an already running Oracle canary")
    parser.add_argument("--completion", action="store_true", help="Opt in to one bounded synthetic request")
    args = parser.parse_args(argv)
    if not args.execute:
        print(json.dumps({"mode": "planned_only", "network": "none", "completion": args.completion}))
        return 0
    key = os.environ.get("NYRA_AIO_GATEWAY_PROBE_KEY")
    if not key or any(c in key for c in "\r\n"):
        print(json.dumps({"error": "set a reviewed gateway probe key privately"}))
        return 1
    try:
        results = run_checks(local_request, key, args.completion)
    except (OSError, ValueError, TypeError):
        print(json.dumps({"error": "probe failed"}))
        return 1
    print(json.dumps(results))
    return 0 if all(results.values()) else 1


if __name__ == "__main__":
    raise SystemExit(main())

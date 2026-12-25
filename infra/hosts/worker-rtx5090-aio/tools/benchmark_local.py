"""Synthetic OpenAI-compatible benchmark. Pass --execute only for a direct local model."""
import argparse
import json
import os
import statistics
import time
import urllib.error
import urllib.request

from aio_preflight import private_config


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
TOOL = {"type": "function", "function": {
    "name": "record_color", "description": "Records a synthetic color.",
    "parameters": {"type": "object", "properties": {"color": {"type": "string"}},
                   "required": ["color"], "additionalProperties": False},
}}
MAX_EVENT_BYTES = 256 * 1024


def endpoint(model, port):
    return private_config(model, port)["model_list"][0]["litellm_params"]["api_base"] + "/chat/completions"


def request(model, port, body, token):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    return urllib.request.Request(endpoint(model, port), headers=headers, data=json.dumps(body).encode())


def measure_text(model, port, repeats, token):
    prompt = ("A fictional workshop labels cardboard squares red, green, and blue. " * repeats
              + " Summarize this fictional workshop in three short lines.")
    payload = {"model": model, "messages": [{"role": "user", "content": prompt}],
               "stream": True, "max_tokens": 96, "temperature": 0,
               "stream_options": {"include_usage": True}}
    start = time.perf_counter()
    ttft = None
    got_done = False
    completion = None
    with OPENER.open(request(model, port, payload, token), timeout=60) as stream:
        for _ in range(700):
            if time.perf_counter() - start > 90:
                raise TimeoutError("Benchmark stream exceeded deadline.")
            row = stream.readline(MAX_EVENT_BYTES)
            if not row:
                break
            if len(row) >= MAX_EVENT_BYTES:
                raise ValueError("Oversized SSE event.")
            if not row.startswith(b"data:"):
                continue
            raw = row[5:].strip()
            if raw == b"[DONE]":
                got_done = True
                break
            event = json.loads(raw)
            if event.get("error"):
                raise ValueError("Backend returned an error event.")
            if event.get("usage"):
                completion = event["usage"].get("completion_tokens")
            for choice in event.get("choices", []):
                if ttft is None and choice.get("delta", {}).get("content"):
                    ttft = time.perf_counter() - start
    elapsed = time.perf_counter() - start
    if ttft is None or not got_done:
        raise ValueError("No complete compatible streaming response.")
    return {"ttft_s": round(ttft, 4), "elapsed_s": round(elapsed, 4),
            "output_tokens": completion,
            "decode_tok_s_est": round((completion - 1) / (elapsed - ttft), 2)
            if isinstance(completion, int) and completion > 1 and elapsed > ttft else None}


def measure_tool(model, port, token):
    payload = {"model": model, "messages": [{"role": "user", "content": "Call record_color with blue."}],
               "tools": [TOOL], "tool_choice": "auto", "stream": False,
               "max_tokens": 96, "temperature": 0}
    with OPENER.open(request(model, port, payload, token), timeout=60) as response:
        raw = response.read(MAX_EVENT_BYTES)
    body = json.loads(raw)
    calls = body["choices"][0]["message"].get("tool_calls") or []
    if len(calls) != 1:
        return False
    fn = calls[0]["function"]
    return fn.get("name") == "record_color" and json.loads(fn["arguments"]) == {"color": "blue"}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--model", required=True)
    p.add_argument("--port", type=int, choices=[8080, 11434, 21434], required=True)
    p.add_argument("--trials", type=int, choices=range(1, 6), default=3)
    p.add_argument("--prompt-repeats", type=int, choices=(1, 16, 64, 128, 256, 512), default=16)
    p.add_argument("--execute", action="store_true")
    args = p.parse_args()
    try:
        url = endpoint(args.model, args.port)
    except ValueError as exc:
        p.error(str(exc))
    if not args.execute:
        print(json.dumps({"endpoint": url, "trials": args.trials, "mode": "planned only"}))
        return 0
    key = os.environ.get("NYRA_AIO_LOCAL_BACKEND_KEY")
    try:
        samples = [measure_text(args.model, args.port, args.prompt_repeats, key)
                   for _ in range(args.trials)]
        tool_valid = measure_tool(args.model, args.port, key)
    except (OSError, ValueError, KeyError, IndexError, TypeError) as exc:
        # Do not log response bodies or headers.
        print(json.dumps({"mode": "failed", "error_type": type(exc).__name__,
                          "http_status": getattr(exc, "code", None)}))
        return 2
    print(json.dumps({"trials": samples, "ttft_median_s": statistics.median(x["ttft_s"] for x in samples),
                      "tool_json_valid": tool_valid, "prompt_repeats": args.prompt_repeats}, indent=2))
    return 0 if tool_valid else 2


if __name__ == "__main__":
    raise SystemExit(main())

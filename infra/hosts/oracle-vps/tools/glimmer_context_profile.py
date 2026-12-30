"""Stage the verified 64K Glimmer pilot profile; no network, restarts or mutations.

Requires an operator's independent confirmation of the exact worker catalog
and /props context. The flags are declarations, not a live health check.
"""
import argparse
import copy
import json
import os
import re
import stat
from pathlib import Path

BACKEND = "openai/Muse-Glimmer-1.5-30B-Abliterated-INT4-Q4_K"
CONTEXT = 65536
MAX_OUTPUT = 1024
MAX_INPUT = CONTEXT - MAX_OUTPUT
TIMEOUT = 180
MAX_CONFIG_BYTES = 512 * 1024


def _confirmed(model, context):
    if model != BACKEND or context != CONTEXT:
        raise ValueError("Only the measured exact Glimmer 64K profile is supported.")


def stage_gateway(config, model, context):
    _confirmed(model, context)
    result = copy.deepcopy(config)
    routes = result["model_list"]
    if not isinstance(routes, list) or not isinstance(result["router_settings"], dict):
        raise ValueError("Expected a reviewed DEV gateway configuration.")
    settings = result["router_settings"]
    if settings.get("num_retries") != 0 or any(settings.get(k) for k in (
        "fallbacks", "context_window_fallbacks", "content_policy_fallbacks", "default_fallbacks"
    )):
        raise ValueError("This local profile requires disabled fallback and retries.")
    local = [r for r in routes if r.get("model_name") in {"nyra-local", "local-glimmer"}]
    names = [r["model_name"] for r in local]
    if names.count("nyra-local") != 1 or names.count("local-glimmer") > 1:
        raise ValueError("Expected unique local aliases.")
    for route in local:
        p = route["litellm_params"]
        if (p.get("model") != BACKEND
                or p.get("api_key") != "os.environ/NYRA_AIO_EDGE_TOKEN"
                or p.get("api_base") != "os.environ/NYRA_AIO_WORKER_API_BASE"):
            raise ValueError("The local alias does not match the qualified edge.")
        p.update(timeout=TIMEOUT, stream_timeout=TIMEOUT)
        info = route.setdefault("model_info", {})
        info.update(max_input_tokens=MAX_INPUT, max_output_tokens=MAX_OUTPUT,
                    max_tokens=MAX_OUTPUT)
    return result


def stage_openclaw(config, model, context):
    _confirmed(model, context)
    result = copy.deepcopy(config)
    p = result["models"]["providers"]["litellm"]
    if p.get("api") != "openai-completions" or not re.fullmatch(
        r"\$\{[A-Z][A-Z0-9_]+\}", p.get("apiKey", "")
    ):
        raise ValueError("Expected an environment-scoped LiteLLM provider.")
    rows = [x for x in p.get("models", []) if x.get("id") == "nyra-local"]
    if len(rows) != 1 or rows[0].get("maxTokens") != MAX_OUTPUT:
        raise ValueError("Expected exactly one reviewed local model with its existing output limit.")
    m = rows[0]
    if m.get("contextWindow") not in {4096, 8192, CONTEXT}:
        raise ValueError("Unrecognized previously configured context; review before staging.")
    if m.get("input") != ["text"]:
        raise ValueError("Only the qualified text profile is supported.")
    defaults = result["agents"]["defaults"]
    if (defaults.get("model", {}).get("primary") != "litellm/nyra-local"
            or defaults.get("model", {}).get("fallbacks") != []
            or defaults.get("maxConcurrent", 1) != 1):
        raise ValueError("The reviewed local agent routes or ownership changed.")
    m.update(contextWindow=CONTEXT, contextTokens=MAX_INPUT)
    p["timeoutSeconds"] = TIMEOUT
    defaults["timeoutSeconds"] = TIMEOUT
    return result


def read_config(path):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, "r", encoding="utf-8") as f:
        s = os.fstat(f.fileno())
        if (not stat.S_ISREG(s.st_mode) or s.st_uid != os.getuid() or s.st_nlink != 1
                or s.st_mode & 0o022 or s.st_size > MAX_CONFIG_BYTES):
            raise ValueError("Config must be owner-controlled, regular and bounded.")
        return json.load(f)


def write_staged(path, data):
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        os.fchmod(f.fileno(), 0o600)
        json.dump(data, f, indent=2)
        f.write("\n")


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("kind", choices=("gateway", "openclaw"))
    p.add_argument("--input", required=True, type=Path)
    p.add_argument("--output", required=True, type=Path)
    p.add_argument("--verified-backend", required=True)
    p.add_argument("--verified-context", required=True, type=int)
    args = p.parse_args(argv)
    try:
        config = read_config(args.input)
        stage = stage_gateway if args.kind == "gateway" else stage_openclaw
        write_staged(args.output, stage(config, args.verified_backend, args.verified_context))
    except (ValueError, TypeError, AttributeError, OSError, KeyError):
        p.exit(1, "Staging failed safely; check model, context, policy or paths. No config values printed.\n")
    print("Staged owner-only profile; no service changes or provider requests. Validate before deployment.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

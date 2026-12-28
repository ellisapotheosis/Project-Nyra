#!/usr/bin/env python3
"""Offline, narrowly scoped safety assertions for Nyra agent pilot templates.

Reads only the checked-in examples next to this file. Does not query hosts,
read credentials, render secrets, launch agents or validate vendor schemas.
Unknown configuration is rejected; intentional policy changes require review.
Python 3.11+ standard library.
"""
from __future__ import annotations

import json
from pathlib import Path
import shutil
import sys
import tomllib

ROOT = Path(__file__).resolve().parent
BASE = "http://127.0.0.1:14001"


def exact(actual, required):
    if type(actual) is not type(required):
        return False
    if isinstance(required, dict):
        return actual.keys() == required.keys() and all(exact(actual[k], v) for k, v in required.items())
    if isinstance(required, list):
        return len(actual) == len(required) and all(exact(a, b) for a, b in zip(actual, required))
    return actual == required


def expect(actual, required, label):
    # Exact comparison prevents a malicious or accidental new key/route/tool.
    # Never print submitted values (they could contain an embedded credential).
    if not exact(actual, required):
        raise ValueError(f"{label}: pilot safety contract does not match")


def check_native_codex(config):
    expect(config, {
        "approval_policy": "on-request",
        "sandbox_mode": "read-only",
        "web_search": "disabled",
        "shell_environment_policy": {"inherit": "none"},
        "features": {"apps": False, "plugins": False, "computer_use": False},
        "agents": {"max_concurrent_threads_per_session": 1, "max_depth": 1},
    }, "codex-native")


def check_codex(config):
    expect(config, {
        "model_provider": "litellm_subscription",
        "approval_policy": "on-request",
        "sandbox_mode": "read-only",
        "web_search": "disabled",
        "model_providers": {"litellm_subscription": {
            "name": "Nyra dev canary (owner's ChatGPT subscription)",
            "base_url": BASE + "/backend-api/codex",
            "wire_api": "responses",
            "supports_websockets": False,
            "requires_openai_auth": True,
            "env_http_headers": {"x-litellm-api-key": "LITELLM_API_KEY"},
        }},
        "shell_environment_policy": {"inherit": "none"},
        "features": {"apps": False, "plugins": False, "computer_use": False},
        "agents": {"max_concurrent_threads_per_session": 2, "max_depth": 1},
    }, "codex-subscription")


def check_native_role(config):
    expect(set(config), {"name", "description", "model", "developer_instructions"}, "codex-local-reviewer fields")
    expect(config.get("name"), "nyra_local_reviewer", "codex-local-reviewer name")
    expect(config.get("model"), "nyra-local", "codex-local-reviewer model")
    for key in ("description", "developer_instructions"):
        if not isinstance(config.get(key), str) or not config[key].strip():
            raise ValueError(f"codex-local-reviewer: blank {key}")


def check_opencode(config, lane):
    if lane not in ("local", "free"):
        raise ValueError("opencode: unknown lane")
    key = {"local": "NYRA_LOCAL_WORKER_KEY", "free": "NYRA_FREE_WORKER_KEY"}[lane]
    model = f"nyra-{lane}"
    expect(config, {
        "$schema": "https://opencode.ai/config.json",
        "model": f"nyra/{model}",
        "update": "disable",
        "providers": {"nyra": {
            "name": "Nyra isolated development gateway",
            "package": "@opencode/ai/providers/openai-compatible",
            "settings": {"baseURL": BASE + "/v1", "apiKey": "{env:" + key + "}"},
            "models": {model: {
                "modelID": model,
                "capabilities": {"tools": False, "input": ["text"], "output": ["text"]},
                "limit": {"context": 4096, "output": 1024},
            }},
        }},
        "permissions": [{"action": "*", "resource": "*", "effect": "deny"}],
        "policies": [
            {"action": "provider.use", "resource": "*", "effect": "deny"},
            {"action": "provider.use", "resource": "nyra", "effect": "allow"},
            {"action": "integration.connect", "resource": "*", "effect": "deny"},
            {"action": "integration.use", "resource": "*", "effect": "deny"},
            {"action": "integration.use", "resource": "nyra", "effect": "allow"},
            *[{"action": action, "resource": "*", "effect": "deny"} for action in (
                "mcp.use", "skill.use", "plugin.use", "websearch.use"
            )],
            {"action": "tool.use", "resource": "*", "effect": "deny"},
            {"action": "experimental.server.pair", "resource": "*", "effect": "deny"},
        ],
    }, f"opencode-{lane}")


def check_openclaw(config):
    expect(config, {
        "gateway": {
            "mode": "local", "bind": "loopback", "port": 19189,
            "auth": {"mode": "token", "token": "${NYRA_OPENCLAW_CANARY_TOKEN}", "allowTailscale": False},
            "tailscale": {"mode": "off"},
            "uploads": {"enabled": False}, "cliAgents": {"enabled": False},
            "terminal": {"enabled": False}, "controlUi": {"enabled": True},
        },
        "models": {
            "mode": "replace",
            "providers": {"litellm": {
                "baseUrl": BASE + "/v1", "apiKey": "${NYRA_OPENCLAW_CANARY_KEY}",
                "api": "openai-completions",
                "models": [{
                    "id": "nyra-local", "name": "Nyra local", "reasoning": False, "input": ["text"],
                    "contextWindow": 4096, "maxTokens": 1024,
                }],
            }},
        },
        "agents": {"defaults": {
            "model": {"primary": "litellm/nyra-local", "fallbacks": []},
            "heartbeat": {"every": "0m"},
            "sandbox": {"mode": "all", "workspaceAccess": "none"},
        }},
        "tools": {
            "profile": "minimal", "deny": ["*"],
            "exec": {"security": "deny", "ask": "always"}, "elevated": {"enabled": False},
        },
        "plugins": {"allow": ["litellm"], "slots": {"memory": "none"}},
        "channels": {},
    }, "openclaw-local")


def check_all(root):
    checks = [
        ("codex-native", "codex.native.config.toml.example", tomllib.loads, check_native_codex),
        ("codex-subscription", "codex.subscription.config.toml.example", tomllib.loads, check_codex),
        ("codex-local-reviewer", "codex.local-reviewer.toml.example", tomllib.loads, check_native_role),
        ("opencode-local", "opencode.local.json.example", json.loads, lambda doc: check_opencode(doc, "local")),
        ("opencode-free", "opencode.free.json.example", json.loads, lambda doc: check_opencode(doc, "free")),
        ("openclaw-local", "openclaw.local.json.example", json.loads, check_openclaw),
    ]
    passed = []
    for label, filename, parser, validator in checks:
        path = root / filename
        if path.is_symlink() or not path.is_file():
            raise ValueError(f"{label}: expected a regular example file")
        try:
            validator(parser(path.read_text(encoding="utf-8")))
        except (OSError, UnicodeError, ValueError) as exc:
            # Parse exceptions may contain portions of the config: sanitize.
            if type(exc) is ValueError and str(exc).startswith(label + ":"):
                raise
            raise ValueError(f"{label}: template parse or safety check failed") from None
        passed.append(label)
    return passed


def main():
    if len(sys.argv) != 1:
        print("Usage: python3 preflight.py (offline; no options)", file=sys.stderr)
        return 2
    try:
        for label in check_all(ROOT):
            print(f"PASS static safety contract: {label}")
    except ValueError as exc:
        print(f"FAIL {exc}", file=sys.stderr)
        return 1
    for name in ("codex", "opencode", "oh", "orca", "orca-ide", "clawteam", "openclaw"):
        print(f"Current machine PATH: {name} {'present' if shutil.which(name) else 'not found'}")
    print("Runtime readiness: UNVERIFIED. No host, network, API, or model calls were made.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

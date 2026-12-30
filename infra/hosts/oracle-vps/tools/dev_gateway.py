"""Prepare an ignored, reviewable configuration for a separate DEV gateway.

No provider calls, secret display, or deployment. Modes intentionally exclude
any sensitive workload. The generated file contains environment references only.
"""

import argparse
import json
import os
import re
import secrets
import stat
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENV_FILE = ".env.dev-gateway.local"
CONFIG_FILE = ".env.dev-gateway-config.local"
MODES = {"local", "subscription"}
FIELDS = {
    "NYRA_DEV_MODE",
    "NYRA_DEV_LOCAL_ALIAS",
    "NYRA_DEV_MASTER_KEY",
    "NYRA_DEV_SALT_KEY",
    "NYRA_DEV_DB_PASSWORD",
    "NYRA_AIO_WORKER_FQDN",
    "NYRA_AIO_WORKER_API_BASE",
    "NYRA_AIO_WORKER_MODEL",
    "NYRA_AIO_EDGE_TOKEN",
    "NYRA_DEV_OR_FREE_MODEL",
    "NYRA_DEV_OR_FREE_KEY",
    "NYRA_DEV_OR_FREE_ACCOUNT_ATTESTATION",
}


def parse_env(text):
    entries = {}
    for line in text.splitlines():
        if not line or line.startswith("#"):
            continue
        name, sep, value = line.partition("=")
        if (not sep or name not in FIELDS or name in entries
                or not re.fullmatch(r"[A-Za-z0-9_./:-]*", value)):
            raise ValueError("Invalid or duplicate field in private environment.")
        entries[name] = value
    return entries


def validate_env(env):
    required = FIELDS - {"NYRA_DEV_LOCAL_ALIAS"}
    if not required <= env.keys() <= FIELDS or env["NYRA_DEV_MODE"] not in MODES:
        raise ValueError("Unknown, missing or invalid gateway mode/fields.")
    master = env["NYRA_DEV_MASTER_KEY"]
    salt = env["NYRA_DEV_SALT_KEY"]
    password = env["NYRA_DEV_DB_PASSWORD"]
    edge = env["NYRA_AIO_EDGE_TOKEN"]
    if not (re.fullmatch(r"sk-[A-Za-z0-9_-]{48,128}", master)
            and re.fullmatch(r"[A-Za-z0-9_-]{48,128}", salt)
            and re.fullmatch(r"[A-Za-z0-9_-]{48,128}", password)
            and re.fullmatch(r"[A-Za-z0-9_-]{32,128}", edge)):
        raise ValueError("Use long, independent URL-safe secrets, not placeholders.")
    if len({master.removeprefix("sk-"), salt, password, edge}) != 4:
        raise ValueError("Gateway master, salt, DB and worker tokens must be distinct.")
    fqdn = env["NYRA_AIO_WORKER_FQDN"]
    name_pattern = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
    if not re.fullmatch(fr"{name_pattern}(?:\.{name_pattern})+\.ts\.net", fqdn):
        raise ValueError("Enter the independently verified Tailscale MagicDNS name.")
    if env["NYRA_AIO_WORKER_API_BASE"] != f"https://{fqdn}/v1":
        raise ValueError("Worker endpoint must exactly match its verified HTTPS MagicDNS name.")
    model = env["NYRA_AIO_WORKER_MODEL"]
    if (not re.fullmatch(r"openai/[A-Za-z0-9][A-Za-z0-9_.:-]{1,95}", model)
            or ".." in model or model.endswith((":", "."))):
        raise ValueError("Use the exact OpenAI-compatible model on the verified worker.")
    alias = env.get("NYRA_DEV_LOCAL_ALIAS", "")
    if alias not in {"", "local-glimmer"} or (alias and
            (env["NYRA_DEV_MODE"] != "local" or "glimmer" not in model.casefold())):
        raise ValueError("Only the reviewed Glimmer backend may opt in to the local-glimmer alias.")
    free_model, free_key, attestation = (env["NYRA_DEV_OR_FREE_MODEL"],
                                        env["NYRA_DEV_OR_FREE_KEY"],
                                        env["NYRA_DEV_OR_FREE_ACCOUNT_ATTESTATION"])
    # Explicit owner attestation is not qualification: an account/cost/egress
    # test is still needed before provisioning any free-cloud route.
    if any((free_model, free_key, attestation)):
        raise ValueError("External provider fields must remain empty during this pilot.")
    return env


def build_config(env):
    validate_env(env)
    model_list = [{"model_name": "nyra-local", "litellm_params": {
        "model": env["NYRA_AIO_WORKER_MODEL"],
        "api_base": "os.environ/NYRA_AIO_WORKER_API_BASE",
        "api_key": "os.environ/NYRA_AIO_EDGE_TOKEN",
        "drop_params": True,
    }}]
    if env.get("NYRA_DEV_LOCAL_ALIAS") == "local-glimmer":
        # Same exact backend, no second model process or fallback.
        model_list.append({"model_name": "local-glimmer",
                           "litellm_params": dict(model_list[0]["litellm_params"])})
    if env["NYRA_DEV_MODE"] != "local":
        for wildcard in ("chatgpt/gpt-*", "chatgpt/codex-*"):
            model_list.append({"model_name": wildcard, "litellm_params": {"model": wildcard},
                               "model_info": {"mode": "responses"}})
    return {
        "model_list": model_list,
        "mcp_servers": {},
        "general_settings": {
            "master_key": "os.environ/LITELLM_MASTER_KEY",
            "database_url": "os.environ/DATABASE_URL",
            "allow_client_side_credentials": False,
            "allow_requests_on_db_unavailable": False,
            "store_model_in_db": False,
            "store_prompts_in_spend_logs": False,
            "disable_error_logs": True,
            "require_key_mcp_access_defined": True,
            "enable_mcp_registry": False,
            "enable_public_model_hub": False,
            "user_mcp_management_mode": "restricted",
            "disable_requester_ip_address_logging": True,
            "enable_chat_ui": True,
            "enable_new_chat_ui": False,
            "agent_access_default_deny": True,
        },
        "litellm_settings": {
            "request_timeout": 60, "telemetry": False,
            "public_model_groups": [],
            "turn_off_message_logging": True,
            "redact_user_api_key_info": True,
            "redact_messages_in_exceptions": True,
        },
        "router_settings": {
            "num_retries": 0, "fallbacks": [], "context_window_fallbacks": [],
            "content_policy_fallbacks": [], "default_fallbacks": [],
        },
    }


def ensure_ignored(path):
    if subprocess.run(["git", "check-ignore", "--quiet", "--", path.name],
                      cwd=path.parent, check=False).returncode:
        raise ValueError("Generated file must be ignored by Git.")


def create_new(path, contents, mode):
    ensure_ignored(path)
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, mode)
    with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as stream:
        os.fchmod(stream.fileno(), mode)
        stream.write(contents)


def read_env(path):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, "r", encoding="utf-8") as stream:
        info = os.fstat(stream.fileno())
        if (not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o600
                or info.st_uid != os.getuid() or info.st_size > 16384):
            raise ValueError("Environment must be a small, regular, owner-only 0600 file.")
        return validate_env(parse_env(stream.read()))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("init", "render", "check"))
    args = parser.parse_args(argv)
    try:
        if args.action == "init":
            template = (ROOT / ".env.dev-gateway.example").read_text(encoding="utf-8")
            raw = parse_env(template)
            if raw.get("NYRA_AIO_WORKER_MODEL") != "":
                raise ValueError("Worker model template must require explicit selection.")
            raw["NYRA_DEV_MASTER_KEY"] = "sk-" + secrets.token_hex(32)
            raw["NYRA_DEV_SALT_KEY"] = secrets.token_hex(32)
            raw["NYRA_DEV_DB_PASSWORD"] = secrets.token_hex(32)
            create_new(ROOT / ENV_FILE, "\n".join(f"{k}={v}" for k, v in raw.items()) + "\n", 0o600)
            print("Created ignored env file; fill worker details privately.")
        else:
            env = read_env(ROOT / ENV_FILE)
            expected = json.dumps(build_config(env), indent=2) + "\n"
            config = ROOT / CONFIG_FILE
            if args.action == "render":
                # No credential values in the config. Readable by non-root image UID.
                create_new(config, expected, 0o644)
                print("Prepared ignored config; no credential values written.")
            elif config.is_symlink() or config.read_text(encoding="utf-8") != expected:
                raise ValueError("Generated gateway config does not match the reviewed private environment.")
            else:
                print("Gateway config matches; no network calls or deployment performed.")
    except (OSError, ValueError):
        parser.exit(1, "Gateway preparation failed; check file ownership, private env fields, or existing files. No values displayed.\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

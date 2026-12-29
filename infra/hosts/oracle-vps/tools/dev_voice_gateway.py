"""Optional private voice route. No calls, deployment or secret output."""
import argparse
import json
import os
import re
import stat
from pathlib import Path
from dev_gateway import ROOT, ENV_FILE, read_env, create_new, build_config

VOICE_ENV = ".env.dev-voice.local"
VOICE_CONFIG = ".env.dev-voice-config.local"
MODEL = "nyra-voice-tts"
ROUTE = "/v1/audio/speech"

def build_voice_config(env, backend_key):
    if env.get("NYRA_DEV_MODE") != "local":
        raise ValueError("Speech pilot requires exclusively local DEV mode.")
    if not re.fullmatch(r"[A-Za-z0-9_-]{48,128}", backend_key):
        raise ValueError("Independent backend key required.")
    if any(backend_key.removeprefix("sk-") == env.get(k, "").removeprefix("sk-") for k in
        ("NYRA_DEV_MASTER_KEY", "NYRA_DEV_SALT_KEY", "NYRA_DEV_DB_PASSWORD", "NYRA_AIO_EDGE_TOKEN")):
        raise ValueError("Backend key must be independent.")
    result = build_config(env)
    result["model_list"].append({
        "model_name": MODEL,
        "litellm_params": {
            "model": "openai/tts-1", "api_base": "http://kokoro:8880/v1",
            "api_key": "os.environ/KOKORO_BACKEND_KEY",
            "timeout": 30, "max_retries": 0, "drop_params": False,
        },
        "model_info": {
            "mode": "audio_speech", "input_cost_per_token": 0,
            "output_cost_per_token": 0, "input_cost_per_character": 0,
        },
    })
    return result

def speech_key_request():
    # For a reviewed owner/admin key generation only. No provisioning here.
    return {"models": [MODEL], "allowed_routes": [ROUTE],
            "max_parallel_requests": 1, "rpm_limit": 6,
            "key_alias": "nyra-private-voice"}

def synthetic_scope_allows(path, method, body):
    # Test contract only, not a substitute for live LiteLLM authorization.
    return (path == ROUTE and method == "POST" and
            set(body) == {"model", "input", "voice", "response_format"} and
            body["model"] == MODEL and body["voice"] == "af_heart" and
            body["response_format"] == "mp3" and isinstance(body["input"], str) and
            0 < len(body["input"].strip()) <= 5000)

def read_voice_key(path):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, "r", encoding="utf-8") as stream:
        st = os.fstat(stream.fileno())
        if not stat.S_ISREG(st.st_mode) or stat.S_IMODE(st.st_mode) != 0o600 or st.st_uid != os.getuid() or st.st_size > 1024:
            raise ValueError("Expected owner-only regular voice environment.")
        value = stream.read()
    # The checked-in template contains a comment. Ignore only blank/comment
    # lines; every other line must be the one exact literal assignment.
    entries = [line for line in value.split("\n")
               if line.strip() and not line.lstrip().startswith("#")]
    match = (re.fullmatch(r"NYRA_KOKORO_BACKEND_KEY=([A-Za-z0-9_-]{48,128})", entries[0])
             if len(entries) == 1 else None)
    if not match:
        raise ValueError("Expected one independent backend key.")
    return match.group(1)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["render", "check", "key-contract"])
    args = parser.parse_args()
    try:
        if args.action == "key-contract":
            print(json.dumps(speech_key_request(), indent=2))
            return
        voice_key = read_voice_key(ROOT / VOICE_ENV)
        config = json.dumps(build_voice_config(read_env(ROOT / ENV_FILE), voice_key), indent=2) + "\n"
        path = ROOT / VOICE_CONFIG
        if args.action == "render":
            create_new(path, config, 0o644)
        elif path.is_symlink() or path.read_text(encoding="utf-8") != config:
            raise ValueError("Voice config differs from reviewed source.")
        print("Private voice configuration checked; no provider calls.")
    except (ValueError, OSError):
        parser.exit(1, "Voice configuration failed. No values displayed.\n")
if __name__ == "__main__":
    main()

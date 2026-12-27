"""Read-only AIO checks and a local-only LiteLLM route candidate."""
import argparse
import json
import platform
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CORE = ("docker-compose.worker.yml", "docker-compose.oracle-vps.yml")
NPU = ("docker-compose.npu.yml",)


def present(root, required):
    return [(name, (root / name).is_file()) for name in required]


def snapshot(run=subprocess.run):
    # No env dump, device IDs, IPs, home paths, Docker objects or Git remotes.
    result = {"os": platform.system(), "architecture": platform.machine()}
    result["wsl"] = "microsoft" in platform.release().lower() if result["os"] == "Linux" else None
    try:
        p = run(
            ["nvidia-smi", "--query-gpu=name,driver_version,memory.total,memory.free,temperature.gpu",
             "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=8, check=True,
        )
        result["gpu_rows"] = [line.strip() for line in p.stdout.splitlines() if line.strip()]
        result["gpu_fields"] = ["name", "driver", "total_MiB", "free_MiB", "temp_C"]
    except (OSError, subprocess.SubprocessError):
        result["gpu_rows"] = None
    return result


def private_config(model, port):
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_./:-]{0,95}", model):
        raise ValueError("Use a pinned, explicitly served model name, not a URL or wildcard.")
    if ".." in model or "//" in model or model.endswith(("/", ":")) or not 1 <= port <= 65535:
        raise ValueError("Invalid local backend model name or TCP port.")
    return {
        "model_list": [
            {
                "model_name": "nyra-private",
                "litellm_params": {
                    "model": "openai/" + model,
                    "api_base": f"http://127.0.0.1:{port}/v1",
                    "api_key": "os.environ/NYRA_AIO_LOCAL_BACKEND_KEY",
                },
            },
        ],
        "general_settings": {"master_key": "os.environ/NYRA_AIO_PRIVATE_MASTER_KEY"},
        "litellm_settings": {"num_retries": 0, "request_timeout": 60, "telemetry": False},
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for cmd in ("audit", "check-core", "check-npu"):
        sub = commands.add_parser(cmd)
        sub.add_argument("--root", type=Path, default=ROOT)
    commands.add_parser("host")
    sub = commands.add_parser("private-config")
    sub.add_argument("--model", required=True)
    sub.add_argument("--port", type=int, choices=(8080, 11434, 21434), required=True)
    args = parser.parse_args(argv)
    if args.command == "host":
        print(json.dumps(snapshot(), indent=2))
        return 0
    if args.command == "private-config":
        try:
            config = private_config(args.model, args.port)
        except ValueError as exc:
            parser.error(str(exc))
        print(json.dumps(config, indent=2))
        return 0
    required = CORE if args.command == "check-core" else NPU
    if args.command == "audit":
        required = CORE + NPU
    rows = present(args.root, required)
    blocking = set(CORE if args.command == "audit" else required)
    for path, exists in rows:
        print(f"{'present' if exists else 'missing':7} {path}")
    if any(path in blocking and not ok for path, ok in rows):
        print("Recover the authoritative manifest(s); do not substitute the historical host stack.")
        return 2
    print("Manifest presence only; no services, secrets, or reachability verified.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

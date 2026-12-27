"""Render or explicitly operate one staged Nyra AIO host; no default daemon."""
import argparse
import json
import os
import re
import shutil
import socket
import subprocess
import sys
from pathlib import Path

HOSTS = Path(__file__).resolve().parents[2]
AIO = HOSTS / "worker-rtx5090-aio"
FIXTURE = AIO / "tools" / "render.env.fixture"
IMAGE_LOCK = AIO / "image-lock.aio.json"
ROLES = {
    "worker": ("worker-rtx5090", "nyra-aio-worker", ("ollama", "inference-edge")),
    "oracle": ("oracle-vps", "nyra-aio-oracle", ("model-gateway",)),
}
DIGESTS = {
    "ollama": r"(?:docker\.io/)?ollama/ollama@sha256:[0-9a-f]{64}",
    "inference-edge": r"(?:docker\.io/(?:library/)?)?caddy@sha256:[0-9a-f]{64}",
    "model-gateway": r"ghcr\.io/berriai/litellm@sha256:[0-9a-f]{64}",
}
PORTS = {"ollama": (21434, 11434), "inference-edge": (21435, 8080), "model-gateway": (14000, 4000)}
BUDGETS = {"ollama": (40 * 1024**3, None), "inference-edge": (256 * 1024**2, 0.5),
           "model-gateway": (4 * 1024**3, 1.5)}
IMAGE_FIELDS = {"ollama": "NYRA_AIO_OLLAMA_IMAGE", "inference-edge": "NYRA_AIO_CADDY_IMAGE",
                "model-gateway": "NYRA_AIO_LITELLM_IMAGE"}


def locked_images(path=IMAGE_LOCK):
    if path.is_symlink():
        raise ValueError("Image lock must not be a symlink.")
    data = json.loads(path.read_text(encoding="utf-8"))
    images = data.get("images") if isinstance(data, dict) else None
    if not isinstance(images, dict):
        raise ValueError("Image lock is malformed.")
    if set(images) != set(IMAGE_FIELDS):
        raise ValueError("Image lock does not match the staged services.")
    refs = {}
    for name, item in images.items():
        if not isinstance(item, dict):
            raise ValueError("Image lock entry is malformed.")
        ref = item.get("reference", "")
        if (not isinstance(ref, str) or not re.fullmatch(DIGESTS[name], ref) or not isinstance(item.get("platforms"), dict) or set(item["platforms"]) != {"amd64", "arm64"}
                or any(not isinstance(d, str) or not re.fullmatch(r"sha256:[0-9a-f]{64}", d) for d in item["platforms"].values())):
            raise ValueError("Image lock provenance metadata is incomplete.")
        refs[IMAGE_FIELDS[name]] = ref
    return refs


def verify_daemon(raw, role, expected_name, expected_platform):
    parts = raw.strip().split("|")
    if len(parts) != 3 or not expected_name or parts[0] != expected_name:
        raise ValueError("The local Docker daemon does not match the independently verified name.")
    machine = {"x86_64": "amd64", "amd64": "amd64", "aarch64": "arm64", "arm64": "arm64"}.get(parts[2])
    actual = f"{parts[1]}/{machine}"
    allowed = {"linux/amd64"} if role == "worker" else {"linux/amd64", "linux/arm64"}
    if not machine or actual != expected_platform or actual not in allowed:
        raise ValueError("Docker daemon platform differs from the intended role.")


def verify_worker_peer(raw, expected_fqdn):
    # The peer may be offline (sleeping laptop); prove only membership and
    # identity in the local tailnet. Do not print peer inventory or addresses.
    status = json.loads(raw)
    if not isinstance(status, dict) or status.get("BackendState") != "Running":
        raise ValueError("Local Tailscale identity is not ready.")
    peers = status.get("Peer")
    if not isinstance(peers, dict) or not any(
            isinstance(peer, dict) and isinstance(peer.get("DNSName"), str)
            and peer["DNSName"].rstrip(".").lower() == expected_fqdn
            for peer in peers.values()):
        raise ValueError("Expected worker DNS identity is not in the local tailnet.")


def manifest(role, legacy_entry=False):
    dirname, *_ = ROLES[role]
    if legacy_entry:
        return AIO / ("docker-compose.worker.yml" if role == "worker" else "docker-compose.oracle-vps.yml")
    return HOSTS / dirname / "docker-compose.aio.yml"


def require_token(value, real):
    if not re.fullmatch(r"[A-Za-z0-9_-]{32,128}", value) or (real and value.startswith(("synthetic-", "sk-synthetic-"))):
        raise ValueError("Both gateway and worker use separate strong non-fixture tokens.")


def require_bind(svc, source, target):
    mounts = svc.get("volumes", [])
    if (len(mounts) != 1 or mounts[0].get("type") != "bind" or not mounts[0].get("read_only")
            or Path(mounts[0].get("source", "")).resolve() != source.resolve()
            or mounts[0].get("target") != target):
        raise ValueError("Expected only the canonical read-only configuration mount.")


def validate_render(role, spec, real=False):
    _, project, names = ROLES[role]
    if spec.get("name") != project or set(spec.get("services", {})) != set(names):
        raise ValueError("Unexpected project or service set.")
    for name in names:
        svc = spec["services"][name]
        image = svc.get("image", "")
        if not re.fullmatch(DIGESTS[name], image):
            raise ValueError("Use the approved image family with an immutable SHA-256 digest.")
        if real and image != locked_images()[IMAGE_FIELDS[name]]:
            raise ValueError("Use the independently reviewed current image lock; fixture or unreviewed digests cannot launch.")
        published, target = PORTS[name]
        bindings = svc.get("ports", [])
        if (len(bindings) != 1 or bindings[0].get("host_ip") != "127.0.0.1"
                or bindings[0].get("protocol") != "tcp"
                or str(bindings[0].get("published")) != str(published)
                or str(bindings[0].get("target")) != str(target)):
            raise ValueError("Only the exact documented loopback TCP port may be published.")
        if (svc.get("privileged") or svc.get("network_mode") or svc.get("pid") == "host"
                or svc.get("cap_add") or svc.get("devices") or svc.get("build")
                or any("docker.sock" in str(x) for x in svc.get("volumes", []))):
            raise ValueError("Privileged or host access is outside the staged AIO contract.")
        mem, cpus = BUDGETS[name]
        if str(svc.get("mem_limit")) != str(mem) or svc.get("cpus") != cpus:
            raise ValueError("Resource budget differs from the staged canary contract.")
        if svc.get("security_opt") != ["no-new-privileges:true"] or any(
                svc.get(key) for key in ("entrypoint", "env_file", "secrets", "configs", "extra_hosts", "ipc")):
            raise ValueError("Service isolation or startup contract differs.")
        command = ["--config", "/app/aio-litellm.yaml", "--host", "0.0.0.0", "--port", "4000"] if name == "model-gateway" else None
        if svc.get("command") != command:
            raise ValueError("Unreviewed service command override.")
        if svc.get("restart") not in ("no", None):
            raise ValueError("This staged canary must not restart automatically.")
        env = svc.get("environment", {})
        if name == "ollama":
            if env != {"OLLAMA_HOST": "0.0.0.0:11434", "OLLAMA_NUM_PARALLEL": "1",
                       "OLLAMA_MAX_LOADED_MODELS": "1", "OLLAMA_CONTEXT_LENGTH": "8192",
                       "OLLAMA_NO_CLOUD": "1", "OLLAMA_MAX_QUEUE": "4"}:
                raise ValueError("Unexpected worker settings or credentials.")
            mounts = svc.get("volumes", [])
            if (len(mounts) != 1 or mounts[0].get("type") != "volume"
                    or mounts[0].get("source") != "ollama-models" or mounts[0].get("target") != "/root/.ollama"
                    or spec.get("volumes", {}).get("ollama-models") != {"name": "nyra-aio-worker_ollama-models"}):
                raise ValueError("Only the separate canary model volume is permitted.")
            gpu = svc.get("deploy", {}).get("resources", {}).get("reservations", {}).get("devices")
            if gpu != [{"capabilities": ["gpu"], "count": 1, "driver": "nvidia"}]:
                raise ValueError("Select exactly one NVIDIA GPU.")
            continue
        if name == "inference-edge":
            if set(env) != {"NYRA_AIO_EDGE_TOKEN"}:
                raise ValueError("Unexpected inference-edge credentials.")
            require_token(env["NYRA_AIO_EDGE_TOKEN"], real)
            require_bind(svc, HOSTS / "worker-rtx5090" / "Caddyfile.aio", "/etc/caddy/Caddyfile")
            continue
        if set(env) != {"LITELLM_MASTER_KEY", "NYRA_AIO_WORKER_API_BASE", "NYRA_AIO_WORKER_MODEL",
                        "NYRA_AIO_WORKER_FQDN", "NYRA_AIO_EDGE_TOKEN", "LITELLM_TELEMETRY"}:
            raise ValueError("Unexpected gateway environment or cloud credentials.")
        if env["LITELLM_TELEMETRY"].lower() != "false":
            raise ValueError("The canary must not enable telemetry.")
        require_token(env["LITELLM_MASTER_KEY"], real)
        if not env["LITELLM_MASTER_KEY"].startswith("sk-"):
            raise ValueError("Use a dedicated LiteLLM master key starting with sk-.")
        require_token(env["NYRA_AIO_EDGE_TOKEN"], real)
        if env["LITELLM_MASTER_KEY"] == env["NYRA_AIO_EDGE_TOKEN"]:
            raise ValueError("The two credentials must be different.")
        source = HOSTS / "oracle-vps" / "litellm.aio.yaml"
        require_bind(svc, source, "/app/aio-litellm.yaml")
        expected = {"model_list": [{"model_name": "nyra-local", "litellm_params": {
                        "model": "os.environ/NYRA_AIO_WORKER_MODEL",
                        "api_base": "os.environ/NYRA_AIO_WORKER_API_BASE",
                        "api_key": "os.environ/NYRA_AIO_EDGE_TOKEN"}}],
                    "general_settings": {"master_key": "os.environ/LITELLM_MASTER_KEY"},
                    "litellm_settings": {"num_retries": 0, "request_timeout": 60, "telemetry": False}}
        if json.loads(source.read_text()) != expected:
            raise ValueError("Gateway config is not the single no-fallback canary route.")
        worker = env["NYRA_AIO_WORKER_FQDN"]
        if (not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\."
                r"[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.ts\.net", worker)
                or env["NYRA_AIO_WORKER_API_BASE"] != f"https://{worker}/v1"):
            raise ValueError("Worker endpoint must match the explicitly approved HTTPS worker FQDN.")
        if (not re.fullmatch(r"openai/[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}", env["NYRA_AIO_WORKER_MODEL"])
                or "cloud" in env["NYRA_AIO_WORKER_MODEL"].casefold()):
            raise ValueError("Expected one explicit OpenAI-compatible local model id.")


def checked(command, env, timeout=30):
    run = subprocess.run(command, env=env, capture_output=True, text=True, timeout=timeout)
    if run.returncode:
        raise ValueError("Compose command failed. Review diagnostics on the host without sharing resolved values.")
    return run.stdout


def render(cmd, env, role, real=False):
    raw = checked(cmd + ["config", "--no-env-resolution", "--format", "json"], env)
    spec = json.loads(raw)
    validate_render(role, spec, real)
    return spec


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("action", choices=("config", "up", "stop", "status"))
    p.add_argument("role", choices=tuple(ROLES))
    p.add_argument("--env-file", type=Path)
    p.add_argument("--context")
    p.add_argument("--expected-hostname")
    p.add_argument("--expected-daemon-name")
    p.add_argument("--expected-platform")
    p.add_argument("--expected-worker-fqdn")
    p.add_argument("--confirm", action="store_true")
    p.add_argument("--compat", action="store_true")
    args = p.parse_args()
    try:
        real = args.action != "config"
        if real and (not args.context or args.context == "default"
                     or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", args.context)):
            raise ValueError("Supply an explicit non-default Docker context for this host.")
        if args.action in ("up", "stop") and not args.confirm:
            raise ValueError("Live canary changes require explicit --confirm and prior operator approval.")
        if real and (not args.expected_hostname or
                     args.expected_hostname.casefold() != socket.gethostname().casefold()):
            raise ValueError("Supply the independently checked hostname of this specific host.")
        env_file = args.env_file if args.env_file else (None if real else FIXTURE)
        if env_file is None or not env_file.is_file() or (real and (env_file.is_symlink() or env_file.resolve() == FIXTURE)):
            raise ValueError("Provide the intended local protected env file (not the synthetic fixture).")
        if real and os.name != "nt" and env_file.stat().st_mode & 0o077:
            raise ValueError("Protect the local env file (chmod 600) before using it.")
        file = manifest(args.role, args.compat)
        if not file.is_file():
            raise ValueError("The selected Compose manifest is missing.")
        _, project, services = ROLES[args.role]
        standalone = os.environ.get("NYRA_AIO_COMPOSE_BIN") if not real else None
        executable = standalone or shutil.which("docker")
        if not executable:
            raise ValueError("Docker Compose plugin missing; use a verified standalone binary for offline config.")
        prefix = [executable] if standalone else [executable] + (["--context", args.context] if real else []) + ["compose"]
        # Ambient provider keys and Docker overrides are not inherited.
        env = {k: os.environ[k] for k in ("PATH", "HOME", "USERPROFILE", "SystemRoot") if k in os.environ}
        if real:
            endpoint = checked(
                [executable, "context", "inspect", args.context, "--format", "{{.Endpoints.docker.Host}}"],
                env,
            ).strip()
            if not endpoint.startswith(("unix://", "npipe://")):
                raise ValueError("Run on the selected host using a named local Docker socket context.")
            if not args.expected_daemon_name or not args.expected_platform:
                raise ValueError("Supply the independently verified Docker daemon name and Linux platform.")
            info = checked([executable, "--context", args.context, "info", "--format",
                            "{{.Name}}|{{.OSType}}|{{.Architecture}}"], env)
            verify_daemon(info, args.role, args.expected_daemon_name, args.expected_platform)
        cmd = prefix + ["--project-name", project, "--env-file", str(env_file.resolve()), "-f", str(file)]
        spec = render(cmd, env, args.role, real)
        if args.action == "up" and args.role == "oracle":
            worker = spec["services"]["model-gateway"]["environment"]["NYRA_AIO_WORKER_FQDN"]
            if worker != args.expected_worker_fqdn:
                raise ValueError("Supply the independently verified worker MagicDNS name for this launch.")
            tailscale = shutil.which("tailscale")
            if not tailscale:
                raise ValueError("Tailscale CLI is required on the Oracle host to verify its worker peer.")
            verify_worker_peer(checked([tailscale, "status", "--json"], env), worker)
        if not real:
            print(f"{project}: Compose rendered; only {', '.join(services)} on loopback. No daemon queried.")
            return 0
        operation = {"up": ["up", "-d", "--no-build", "--pull", "never", *services],
                     "stop": ["stop", *services], "status": ["ps", "--status", "running", "--services", *services]}
        status = checked(cmd + operation[args.action], env, timeout=90)
        if args.action == "status":
            print(f"{project}: {'running (not a readiness check)' if set(services).issubset(status.splitlines()) else 'one or more services not running'}")
        else:
            print(f"{project}: {args.action} command completed; verify readiness separately.")
        return 0
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        if isinstance(exc, ValueError) and not isinstance(exc, json.JSONDecodeError):
            message = str(exc)
        else:
            message = "Unable to validate the selected Compose contract."
        print(message, file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())

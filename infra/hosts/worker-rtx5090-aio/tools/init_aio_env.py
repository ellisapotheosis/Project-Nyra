"""Create an ignored, role-specific local AIO env without disclosing credentials."""

import argparse
import os
from pathlib import Path
import secrets
import socket
import stat
import subprocess
from compose_split import locked_images

HOSTS = Path(__file__).resolve().parents[2]
DEST = ".env.aio.local"
MODEL = "openai/qwen3.8:27b"
FIELDS = {
    "oracle-vps": (
        "NYRA_AIO_LITELLM_IMAGE", "NYRA_AIO_LITELLM_MASTER_KEY",
        "NYRA_AIO_WORKER_MODEL", "NYRA_AIO_WORKER_API_BASE",
        "NYRA_AIO_WORKER_FQDN", "NYRA_AIO_EDGE_TOKEN",
    ),
    "worker-rtx5090": (
        "NYRA_AIO_OLLAMA_IMAGE", "NYRA_AIO_CADDY_IMAGE", "NYRA_AIO_EDGE_TOKEN",
    ),
}


def bootstrap(hosts, role, hostname):
    if os.name != "posix" or hostname != socket.gethostname():
        raise ValueError("Use a private Unix checkout on the named host.")
    host_dir = hosts / role
    if host_dir.resolve(strict=True) != host_dir.absolute():
        raise ValueError("Not a canonical host directory.")
    result = subprocess.run(
        ["git", "check-ignore", "-q", "--", DEST],
        cwd=host_dir, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        check=False,
    )
    if result.returncode != 0:
        raise ValueError("Destination is not ignored by Git.")
    template_path = host_dir / ".env.aio.example"
    if template_path.is_symlink():
        raise ValueError("Template must not be a symlink.")
    template = template_path.read_text(encoding="utf-8")
    pairs = [line.split("=", 1) for line in template.splitlines() if line and not line.startswith("#")]
    images = locked_images(hosts / "worker-rtx5090-aio" / "image-lock.aio.json")
    expected = {k: MODEL if k == "NYRA_AIO_WORKER_MODEL" else images.get(k, "") for k in FIELDS[role]}
    if len(pairs) != len(expected) or dict(pairs) != expected:
        raise ValueError("Unexpected canary template.")
    fd = os.open(host_dir / DEST, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as stream:
        os.fchmod(stream.fileno(), 0o600)
        if stat.S_IMODE(os.fstat(stream.fileno()).st_mode) != 0o600:
            raise ValueError("Filesystem did not enforce private permissions.")
        stream.write("# Fill blank values locally. Do not commit, copy to chat, or reuse production keys.\n")
        for name, value in expected.items():
            if name == "NYRA_AIO_LITELLM_MASTER_KEY":
                value = "sk-" + secrets.token_hex(32)
            stream.write(f"{name}={value}\n")
    return host_dir / DEST


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--role", choices=FIELDS, required=True)
    parser.add_argument("--on-host", required=True, help="Exact local hostname, verified by the operator")
    args = parser.parse_args(argv)
    try:
        bootstrap(HOSTS, args.role, args.on_host)
    except FileExistsError:
        parser.exit(1, "Destination exists; nothing was overwritten.\n")
    except (OSError, ValueError):
        parser.exit(1, "Unable to create an ignored, private canary environment. No values displayed.\n")
    print(f"Created infra/hosts/{args.role}/{DEST}. Set the remaining blank values privately.")


if __name__ == "__main__":
    main()

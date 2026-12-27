#!/usr/bin/env python3
"""Verify the canonical two-host manifest pointers, without Docker or PyYAML."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HOSTS = ROOT / "infra/hosts"
EXPECTED = {
    "worker-rtx5090": ("nyra-aio-worker", "docker-compose.worker.yml"),
    "oracle-vps": ("nyra-aio-oracle", "docker-compose.oracle-vps.yml"),
}
try:
    data = json.loads((HOSTS / "host-layout.yaml").read_text())
    if set(data["hosts"]) != set(EXPECTED) or set(data["bootstrap_order"]) != set(EXPECTED):
        raise ValueError("the temporary topology must declare exactly two hosts")
    for host, (project, entry_name) in EXPECTED.items():
        spec = data["hosts"][host]
        path = f"infra/hosts/{host}/docker-compose.aio.yml"
        entry = f"infra/hosts/worker-rtx5090-aio/{entry_name}"
        if (spec["compose_files"] != [path] or spec["project"] != project or
                spec["compatibility_file"] != entry or not (ROOT / path).is_file()):
            raise ValueError(f"{host} must use its canonical AIO manifest")
        source = (ROOT / entry).read_text()
        if f"  - ../{host}/docker-compose.aio.yml" not in source or "services:" in source:
            raise ValueError(f"{entry_name} must include, not duplicate, the canonical AIO manifest")
    for old in ("orchestrator", "worker-rtx3090ti"):
        if (HOSTS / old).exists() or not (HOSTS / "_archive" / old).is_dir():
            raise ValueError(f"{old} should exist only in the archive")
    if (HOSTS / "worker-rtx3060").exists():
        raise ValueError("retired RTX 3060 is not part of AIO")
except (OSError, ValueError, KeyError, TypeError) as exc:
    raise SystemExit(f"Host layout validation failed: {exc}") from None
print("Two canonical host manifests and AIO includes verified; historical stacks archived.")

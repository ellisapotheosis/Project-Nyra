#!/usr/bin/env bash
# Offline, synthetic regression gates only. No Docker starts, provider calls, or real credentials.
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"
export PYTHONDONTWRITEBYTECODE=1
(
  cd infra/hosts/oracle-vps/tools
  python3 -m unittest -v test_dev_gateway test_nexus_plugin_setup test_dev_voice_gateway test_dev_voice_free_gateway test_dev_free_gateway test_fixed_connect test_fixed_connect_omni test_free_guard test_mcp_pilot_probe test_omniroute_horde_contract test_legacy_route_policy test_legacy_denial_guard test_free_alternate_proposal test_glimmer_context_profile
)
(
  cd infra/hosts/oracle-vps/omniroute-horde-pilot
  python3 -m unittest -v test_dev_horde_gateway test_horde_broker test_horde_lease test_run_horde_lease test_contract_tampering
  node --test test_omni_fixture_guard.mjs test_omni_hardcap.mjs
)
python3 -m unittest discover -s infra/hosts/oracle-vps/native-codex-pilot -p 'test_*.py' -v
node --test infra/hosts/oracle-vps/native-codex-pilot/test_native_lifecycle.mjs
python3 infra/hosts/worker-rtx5090/agent-pilot/preflight.py
python3 -m unittest discover -s infra/hosts/worker-rtx5090/agent-pilot/tests -v
(cd infra/hosts/worker-rtx5090/agent-pilot/owner-handoff && python3 -m unittest -v)
(cd infra/hosts/tools && python3 -m unittest -v test_local_env_audit)
(cd infra/hosts/oracle-vps/codex-development-profile && python3 -m unittest -v test_profile)
(cd infra/hosts/worker-rtx5090/glimmer-pilot/guard-policy-proposal && python3 -m unittest -v test_resource_guard_policy_proposal test_admission_shim_proposal)
(
  cd infra/hosts/worker-rtx5090/glimmer-pilot
  # Manifest uses original Windows paths; check preserved bytes without normalizing them.
  python3 - <<'PYHASH'
from pathlib import Path, PurePosixPath
from hashlib import sha256
import re
for line in Path("SHA256SUMS.txt").read_text().splitlines():
    expected, name = line.split(maxsplit=1)
    path = PurePosixPath(name.replace("\\", "/"))
    if not re.fullmatch(r"[0-9a-f]{64}", expected) or path.is_absolute() or ".." in path.parts:
        raise SystemExit("Invalid source checksum entry")
    if sha256(Path(path).read_bytes()).hexdigest() != expected:
        raise SystemExit(f"Source checksum mismatch: {path}")
    print(f"{path}: OK")
PYHASH
  cd runtime
  python3 -m unittest -v test_runtime_hardening test_pressure_64k_proposal test_voice_latency_scorecard
)
(cd infra/hosts/worker-rtx5090/voice-cpu-pilot && python3 -m unittest -v test_kokoro_cpu_trial)

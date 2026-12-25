#!/usr/bin/env bash
# Read-only Twenty inventory. Run on the verified Oracle VPS.
# Never emits container environments, command lines, logs, or stored data.
set -euo pipefail
if [[ $# -ne 1 || -z "${1:-}" ]]; then
  echo "Usage: $0 EXPECTED_DOCKER_ENGINE_NAME" >&2
  exit 2
fi
expected=$1
engine=$(docker info --format '{{.Name}}')
if [[ "$engine" != "$expected" ]]; then
  echo "Docker engine identity mismatch; stop and verify the target host." >&2
  exit 3
fi
printf 'Docker engine: %s\n' "$engine"
docker info --format 'Architecture={{.Architecture}} CPUs={{.NCPU}} MemoryBytes={{.MemTotal}}'
printf '\nTwenty-related container metadata (including stopped)\n'
# Select explicit non-secret metadata. Never run unformatted docker inspect.
rows=$(docker ps -a --format '{{.ID}}|{{.Image}}|{{.Names}}|{{.Label "com.docker.compose.project"}}|{{.Label "com.docker.compose.service"}}|{{.Status}}|{{.Ports}}')
found=0
while IFS= read -r row; do
  [[ -n "$row" ]] || continue
  IFS='|' read -r id image name project service status ports <<< "$row"
  lower=$(printf '%s %s %s %s' "$image" "$name" "$project" "$service" | tr '[:upper:]' '[:lower:]')
  [[ "$lower" == *twenty* ]] || continue
  found=1
  printf '%s\n' "$row"
  docker inspect --format 'ImageID={{.Image}} {{range .Mounts}}{{println .Type .Name .Destination}}{{end}}' "$id"
done <<< "$rows"
printf '\nTwenty-named volumes (including unattached volumes)\n'
volumes=$(docker volume ls --format '{{.Name}}')
while IFS= read -r volume; do
  [[ -n "$volume" ]] || continue
  lower=$(printf '%s' "$volume" | tr '[:upper:]' '[:lower:]')
  if [[ "$lower" == *twenty* ]]; then
    found=1
    printf '%s\n' "$volume"
  fi
done <<< "$volumes"
printf '\nHost listeners on 3000, 3020, or 13000 (if ss is available)\n'
if command -v ss >/dev/null 2>&1 && listeners=$(ss -ltn 2>/dev/null); then
  printf '%s\n' "$listeners" | awk 'NR==1 || $4 ~ /:(3000|3020|13000)$/'
else
  echo "ss unavailable or restricted; verify listening ports separately."
fi
printf '\n'
if (( found )); then
  echo "PRESERVE: metadata suggests earlier Twenty state. Inventory actual DB version, file storage and key references privately. Do not initialize, mount, migrate or change routing until the backup/restore plan is approved."
else
  echo "UNVERIFIED: no Twenty-named artifacts found. Anonymous or differently named volumes may still exist. Confirm backups and previous workspace before approving a fresh install."
fi
echo "No runtime or stored-data changes made. Listener data alone does not establish authenticated ingress."

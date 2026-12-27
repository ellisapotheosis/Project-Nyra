#!/usr/bin/env bash
# Historical entrypoint kept for operators: validate without installing or deploying.
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"
make validate
echo "Validated only. See infra/hosts/README.md for approved staged host operations."

#!/usr/bin/env bash
set -euo pipefail

# Compatibility entry point for historical launch instructions. Use the same
# reviewed build and Pages artifact promotion as GitHub CI. Never rename a
# parent package-manager configuration or bypass framework compatibility checks.
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"
exec pnpm run build:cf

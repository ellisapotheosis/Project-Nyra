#!/usr/bin/env bash
# Non-interactive scheduled/CI test dispatch. These exceptions are explicit:
# Turbo's root sentinel is not a pnpm workspace selector, RateHunter's default
# command is watch mode, and the historical LiteLLM "test" calls a live gateway.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
export CI=true
workspace="${1:?workspace is required}"

case "$workspace" in
  '//')
    pnpm run test
    ;;
  ratehunter-landing)
    # No --passWithNoTests: the actual Jest suites must exist and pass.
    pnpm --filter "$workspace" --fail-if-no-match exec jest --ci --runInBand
    ;;
  @project-nyra/litellm-proxy)
    # The supported AIO gateway probe has offline synthetic unit tests.
    # Never invoke the legacy deploy script or a real completion here.
    python3 -m unittest discover -v -s infra/hosts/worker-rtx5090-aio/tools -p 'test_verify_gateway.py'
    ;;
  *)
    workspace_path=$(pnpm list --json --depth=-1 --filter "$workspace" | jq -er 'if length == 1 then .[0].path else error("expected one workspace") end')
    if ! jq -e '.scripts.test | type == "string"' "$workspace_path/package.json" >/dev/null; then
      echo "::notice::No test script declared for $workspace"
      exit 0
    fi
    pnpm --filter "$workspace" --fail-if-no-match run test
    ;;
esac

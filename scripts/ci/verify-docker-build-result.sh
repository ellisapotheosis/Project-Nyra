#!/usr/bin/env bash
# Summarize the Docker matrix without confusing an empty plan with a failed run.
set -euo pipefail

if [[ $# -ne 3 || "$1" != success ]]; then
  echo "Docker build target detection did not succeed." >&2
  exit 1
fi

if ! count=$(jq -er 'if type=="object" and (.include | type=="array") then .include | length else error("invalid matrix") end' <<<"$3" 2>/dev/null); then
  echo "Missing or invalid Docker build matrix." >&2
  exit 1
fi

if [[ "$count" == 0 && "$2" == skipped ]]; then
  echo "No Dockerfiles matched the change set; no image build required."
elif [[ "$count" != 0 && "$2" == success ]]; then
  echo "$count Docker image build target(s) completed successfully."
else
  echo "Docker build result does not match the detected target plan." >&2
  exit 1
fi

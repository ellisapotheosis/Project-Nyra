#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

for script in scripts/infra/assert-compose-source-of-truth.sh scripts/forgejo/migrate-gitea-to-forgejo.sh \
  scripts/ci/check-dependency-change-scope.sh scripts/ci/validate-dependabot-labels.sh \
  scripts/dev/readiness-check.sh scripts/ci/test-repository-policy.sh scripts/ci/preview-deploy-preflight.sh
do
  bash -n "$script"
done

bash scripts/infra/assert-compose-source-of-truth.sh
bash scripts/ci/test-repository-policy.sh
bash scripts/ci/validate-private-cockpit.sh
make validate
make -C infra/hosts/worker-rtx5090-aio config
echo "Infrastructure policy and the two staged Compose contracts passed offline."

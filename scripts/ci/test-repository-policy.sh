#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

tmp_offender="infra/repository-policy-test-compose.yml"
tmp_host_offender="infra/hosts/repository-policy-test-compose.yml"
labels_file="$(mktemp)"
dependabot_fixture="$(mktemp)"
changed_files_file="$(mktemp)"
cleanup() {
  rm -f "$tmp_offender" "$tmp_host_offender" "$labels_file" "$dependabot_fixture" "$changed_files_file"
}
trap cleanup EXIT

touch "$tmp_offender"
if bash scripts/infra/assert-compose-source-of-truth.sh >/dev/null 2>&1; then
  echo "repository policy test failed: Compose boundary accepted $tmp_offender" >&2
  exit 1
fi
rm -f "$tmp_offender"

touch "$tmp_host_offender"
if bash scripts/infra/assert-compose-source-of-truth.sh >/dev/null 2>&1; then
  echo "repository policy test failed: Compose boundary accepted $tmp_host_offender" >&2
  exit 1
fi
rm -f "$tmp_host_offender"

bash scripts/infra/assert-compose-source-of-truth.sh >/dev/null

grep -q 'APP_DIR: "apps/ratehunter"' .github/workflows/deploy-cloudflare-pages.yml
grep -q 'PNPM_VERSION: "11.9.0"' .github/workflows/deploy-cloudflare-pages.yml
# Negated patterns in dorny/paths-filter are independent predicates unless
# the filter requires all rules. An unrelated infra change must not rebuild
# and publish every service image.
grep -Eq '^[[:space:]]+predicate-quantifier:[[:space:]]+every[[:space:]]*$' .github/workflows/docker-build-matrix.yml
bash scripts/ci/verify-docker-build-result.sh success skipped '{"include":[]}' >/dev/null
bash scripts/ci/verify-docker-build-result.sh success success '{"include":[{"name":"fixture"}]}' >/dev/null
for result in failure cancelled skipped; do
  if bash scripts/ci/verify-docker-build-result.sh success "$result" '{"include":[{"name":"fixture"}]}' >/dev/null 2>&1; then
    echo "repository policy test failed: nonempty failed Docker build was accepted" >&2
    exit 1
  fi
done
if bash scripts/ci/verify-docker-build-result.sh failure skipped '{"include":[]}' >/dev/null 2>&1 ||
  bash scripts/ci/verify-docker-build-result.sh success skipped '{}' >/dev/null 2>&1; then
  echo "repository policy test failed: invalid or failed Docker target detection was accepted" >&2
  exit 1
fi
for preview_app in apps/projectnyra apps/ratehunter; do
  if [[ ! -f "$preview_app/package.json" ]]; then
    echo "repository policy test failed: preview app is missing: $preview_app" >&2
    exit 1
  fi
done

printf '%s\n' apps dependencies docker go github-actions javascript memory npm packages python services >"$labels_file"
bash scripts/ci/validate-dependabot-labels.sh "$labels_file" >/dev/null

cat >"$dependabot_fixture" <<'EOF'
version: 2
updates:
  - package-ecosystem: npm
    directory: /
    labels:
      - dependencies
      - 'javascript'
  - package-ecosystem: github-actions
    directory: /
    labels: ["dependencies", github-actions]
EOF
bash scripts/ci/validate-dependabot-labels.sh "$labels_file" "$dependabot_fixture" >/dev/null

printf '%s\n' pnpm-lock.yaml >"$changed_files_file"
if DEPENDENCY_SCOPE_CHANGED_FILES_FILE="$changed_files_file" \
  bash scripts/ci/check-dependency-change-scope.sh >/dev/null 2>&1; then
  echo "repository policy test failed: lockfile-only change was accepted" >&2
  exit 1
fi

printf '%s\n' package.json pnpm-lock.yaml >"$changed_files_file"
DEPENDENCY_SCOPE_CHANGED_FILES_FILE="$changed_files_file" DEPENDENCY_SCOPE_LOCKFILE_LINES=200 \
  bash scripts/ci/check-dependency-change-scope.sh >/dev/null

if DEPENDENCY_SCOPE_CHANGED_FILES_FILE="$changed_files_file" DEPENDENCY_SCOPE_LOCKFILE_LINES=3000 \
  bash scripts/ci/check-dependency-change-scope.sh >/dev/null 2>&1; then
  echo "repository policy test failed: over-budget lockfile change was accepted" >&2
  exit 1
fi

if bash scripts/ci/check-dependency-change-scope.sh refs/heads/repository-policy-missing >/dev/null 2>&1; then
  echo "repository policy test failed: missing dependency base ref was accepted" >&2
  exit 1
fi

echo "repository policy tests passed"

# Owner-reviewed handoff: offline prototype only

This separate next-phase candidate does not change or invoke the actual E17
runner. It contains no Nerve endpoint, network client, real model invocation,
key generation, shell/subprocess executor, repository mount, launcher or retry.
An owner builds a fixed manifest, reviews the complete text and scope outside
Git, explicitly attests its data class and approves its canonical SHA-256.
A proposed model output is never approval. Worker/model/Nerve must never have
access to the owner ledger or these commands. Use fabricated test input only.

## Trust and boundaries

- `public-sanitized`: owner-reviewed public/sanitized inline text only; Codex
  owns the task; `nyra-local` via isolated Oracle DEV is its only proposed
  route. No confidential code, borrower/CRM records, secrets, desktop data or
  Nyra art. Owner separately reviews output before returning any to Codex.
- `laptop-local`: owner-local task only; proposed `nyra-private` alias via an
  independently qualified laptop-only gateway, no cloud parent/remote result.
  This offline mock does **not** verify host identity or private network egress;
  never provide real private data until the laptop-only route and IPv4+IPv6
  egress denial, separate key, worker-loss behavior and isolation are proven.
  Use only fabricated input on the laptop for this mode, not Oracle or Nerve.
- Exact owner/task ID/data class/model/site/result visibility, inline input
  limit (8192 UTF-8 bytes), no tools/nesting/repo/path/provider overrides, one
  attempt, 120s timeout, fixed output schema (16 KiB, 1–5 findings), and literal
  evidence-quote acceptance enter the canonical digest. Credential scope is
  a proposal only: exact local alias, chat route, max parallel1/RPM1, key expiry
  at most30m, no admin/MCP/skills/A2A/fallback. No key is created or read.
- Path/command strings in inline text and suggested tests are inert. Output
  validation checks shape, size, task ID and literal evidence, not truth or
  semantic correctness. Parent or local owner independently verifies findings.

## Exact mock-only demo (Linux/WSL)

Run `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest -v` in this directory.
Create a fresh canonical owner-only directory outside Git (no auto-created
ledger or reuse of task IDs). Run the following with synthetic input only:

```bash
umask 077
LEDGER="$HOME/nyra-offline-handoff-demo"
mkdir -m 700 "$LEDGER" # must succeed; choose a fresh path otherwise
TASK=review-e17-demo
printf '%s' 'Synthetic E17 is duplicated. Synthetic L9 opted out.' | \
  python3 owner_handoff.py --root "$LEDGER" prepare "$TASK" public-sanitized 1
python3 owner_handoff.py --root "$LEDGER" review "$TASK"
```

Inspect `$LEDGER/$TASK/manifest.json` locally as owner. Review every field and
full approved input, not merely its digest. Do not send it to cloud parent or
logs. Copy the exact 64-character displayed digest into `SHA` after the review:

```bash
SHA='<replace with exact reviewed manifest_sha256>'
python3 owner_handoff.py --root "$LEDGER" approve "$TASK" \
  --sha256 "$SHA" --attest-data-class public-sanitized --ttl 300
# mock-claim records a terminal state; no actual agent or inference call.
python3 owner_handoff.py --root "$LEDGER" mock-claim "$TASK" \
  --sha256 "$SHA" --site oracle-dev --mock-worker-state ready
printf '%s' '{"task_id":"review-e17-demo","findings":[{"id":"F1","finding":"Count event once.","evidence":"Synthetic E17 is duplicated.","suggested_test":"Assert unique event count is one."}]}' | \
  python3 owner_handoff.py --root "$LEDGER" mock-result "$TASK" --sha256 "$SHA"
```

Expected states: prepared-unapproved, owner-approved-offline, mock-consumed,
mock-accepted. Actual model requests always zero. `result.json` stays owner-only;
CLI emits only redacted metadata. Invalid/late output is terminal and raw rejected
content not retained. Second claim or result is denied. For worker-offline mock
use a distinct approved task ID and `--mock-worker-state offline` (terminal,
no replay). Cancel before consumption via `cancel TASK --sha256 SHA`. Claim and
cancel race against the same exclusive marker. Approval expires (max 900s),
no renewal on same task. Changed manifest invalidates approval. Mock-only site
and readiness fields are not real host/route/health attestations. Use `laptop-local`
class and site only for separate laptop synthetic mock, never a cloud/Nerve task.

## Future integration gate

Linux dirfd/O_NOFOLLOW, private 0700 directories, owner regular files, no Git,
exclusive creation and fsync; incomplete terminal marker is fail-closed, not a
retry. Never delete markers, restore stale backups or move same task to a new
ledger to replay. Trusted owner OS identity/clock/filesystem is assumed. A real
adapter must verify same canonical manifest bytes at consumption, independently
verify actual host/network isolation, worker health, revocable exact key and
L3/L7 egress, preserve expiry/cancel/one-attempt, and keep approval out of model
reach. This is not an implementation of the real transport, Codex parent link,
automatic Nerve bridge or generic private workload. Never point the existing
fixture-only E17 socket runner at this general manifest. No auto-spawn or shell.

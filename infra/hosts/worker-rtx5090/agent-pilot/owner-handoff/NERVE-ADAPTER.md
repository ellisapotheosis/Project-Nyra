# Owner-operated Nerve-to-Codex handoff bridge (offline)

Nerve's agent/model selector is a session choice, not a dispatcher. Native
subscription-authenticated Codex is task owner; an isolated OpenCode process
reviews a single sanitized task through LiteLLM's exact local alias. No browser
approval, model output, dropdown choice, or assistant request can grant
execution authority. OpenRouter and OmniRoute are **not** enabled by this
adapter. The actual earlier one-turn E17 socket worker is fixture-specific;
it MUST NOT accept the generalized browser text.

## What is implemented

- Import the optional Nerve review-intent export into the one existing
  owner-only ledger. Unknown/duplicate fields, invalid JSON/type, digest
  mismatch, private scope, alternate model, and provider override are denied.
  Browser timestamp and its requested TTL never create trusted approval.
- Exact typed public-sanitized manifest validation and existing exclusive
  one-use mock claim, expiry, cancellation, output acceptance.
- Pure request reconstruction of the pinned OpenCode v2.6.6 one-stream
  envelope: only exact approved task ID, finding count and inline data;
  generated CLI system context is discarded. Fixed local alias, low
  reasoning and bounded completion; no tools or alternate backend. This
  function is not transport, and its output is not execution authority.
- No new server, worker startup, network operation, provider key, storage
  backend or paid inference. Existing live four-patch Nerve and baseline
  execution remain unchanged; optional fifth patch is still build-flag off.

## Exact operator flow (synthetic only)

1. Owner reviews a public test task in a subscription-authenticated Codex
   session (Nerve native agent or Orca). Select native Codex as the parent,
   using the existing explicit public classification guard; do not paste
   private code or inherited history. Codex decomposes and proposes a bounded
   review, but cannot approve or start it. Separately open the optional
   Nerve **Prepare local review** dialog (only if the reviewed opt-in build is
   later deployed), paste only that sanitized text or dictate locally.
2. Inspect the exact manifest; attest and export the local JSON intent.
   The browser still cannot dispatch. Transfer the selected export only to
   a trusted owner-only host directory (no shared cloud transcript).
3. On that trusted host, use a fresh ledger outside Git. Never mount it into
   Nerve, OpenCode, or Codex; the owner executes these commands independently.

   ```bash
   umask 077
   mkdir -m 700 "$HOME/nyra-nerve-handoff-demo"
   LEDGER="$HOME/nyra-nerve-handoff-demo"
   python3 nerve_adapter.py --root "$LEDGER" < /owner-selected/review-intent.json
   python3 owner_handoff.py --root "$LEDGER" review <task-id>
   # Inspect entire owner-only manifest.json; review full text and scope, not just SHA.
   python3 owner_handoff.py --root "$LEDGER" approve <task-id> \
     --sha256 <reviewed-digest> --attest-data-class public-sanitized --ttl 300
   # Offline proof only; no real dispatch or provider.
   python3 owner_handoff.py --root "$LEDGER" mock-claim <task-id> \
     --sha256 <reviewed-digest> --site oracle-dev --mock-worker-state ready
   # Submit a fabricated response via stdin to mock-result for this consumed mock lease.
   ```

4. Review findings locally before manually passing a sanitized summary back
   to Codex. Codex verifies tests independently; no suggested test string is
   executed by this adapter. Do not run mock-claim on a task intended for
   future live execution: it irreversibly consumes the lease.

## Remaining actual execution gate

The existing real E17 worker from SOCKET-PILOT.md was separately qualified
with a fixed embedded handler, one actual OpenCode turn, dedicated key and
parent deterministic acceptance. That path remains the one actual existing
proof; it is **not** a general Nerve job adapter. A real general relay needs
an independently qualified dedicated OS UID/network-none process, immutable
pinned executable and config, per-task dedicated key (exact alias, chat
route, RPM1/parallel1, no admin/skills/tools), actual worker admission and
fresh health/identity/cost evidence. The trusted owner broker must consume
the existing lease atomically against cancel before dispatch, enforce
deadline including active drain, revoke/clean the exact worker credential on
every path, reject unexpected events/late output, never replay, and route
output only to an owner-controlled review surface. Do not bolt a generic
subprocess executor or direct browser endpoint onto the ledger. Do not
reuse the E17 gate or substitute browser timestamps/user-supplied readiness
as live evidence. Current Glimmer offline/thermal guard remains decisive;
no automatic paid or cloud fallback. Free-provider lanes require a separately
verified no-bill account, exact allowed alias/site and key-specific lease
contract with independent negative tests; no generic router or automatic
provider selection.

This patch contains no such live transport by design. Next acceptance is
one new synthetic general reviewed task via a separately reviewed isolated
relay, with receipt correlation and owner-approved startup, then only a
public-sanitized output reviewed by owner. No real borrowers/private files.

## Additional source-only bounded general runner contract

`general_runner.py` is import-only, with no executable CLI. It extends the
same ledger by sharing the exclusive terminal marker with mock claims and
pre-claim cancellation. The owner approval and public manifest must match
before any callback is consulted. It records the consumed **offline
contract** marker, then requires an independently qualified exact receipt.
A failed/absent receipt, offline worker, expiry, cancel or failure is
terminal and cannot be replayed. During the attempt an owner-only cancel
marker is checked by the subprocess loop and serialized against final result
publication; no raw rejected output is retained. Revocation callback must
confirm success on every claimed path or the result is not accepted.

The only provided launch building blocks are pinned OpenCode v2.6.6 argv
(`--standalone run --format json --model nyra/nyra-local --archived --title`),
exact checked local profile SHA256
`92aecbe2e846b6776a6b8b719ac581ece1f599e4f8f3bf4ef0eb564e7bf548d8`,
fresh owner-only worker directories, UID 10001/no effective capabilities/
no-new-privileges, root-owned nonwritable binary hash check, minimal private
HOME/XDG environment, no inherited credentials, and bounded stdout capture
and process-group cleanup. A separate strict one-step NDJSON parser rejects
unexpected tools, multi-step/retry, identity mismatch and non-stop output.
Tests invoke only harmless local fake Python subprocesses; no actual worker,
model, provider, credentials, real transcript or network access. The helper
is not a security sandbox or arbitrary command API.

**Activation remains blocked:** no real verifier, key broker, relay,
container launcher or live transport is implemented. Callbacks supplied by a
trusted future owner broker must independently prove external network-none,
sole UDS relay, read-only exact mounts, cgroup cleanup, fixed binary v2.6.6
version and provenance, actual route/model health, and a scoped revocable key.
A Python receipt object alone is not that proof. Callbacks must themselves
honor monotonic deadlines and cancellation; the tests do not prove the
latency of a future external credential revocation API. The existing
fixture relay remains exact E17-only. Never connect this offline contract to
a model merely to make the demo pass. Keep both free lanes disabled for this
workflow and the UI flag off until the general path is independently tested.

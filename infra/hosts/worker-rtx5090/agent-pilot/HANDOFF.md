# First synthetic local-agent handoff (revision of December 28)

**Implemented and tested offline. Not host-qualified.** Main base `d42c7b0`.
The known-good Oracle 14000 and laptop 21435 authenticated edge are unchanged.
One principal Codex task owner; one isolated OpenCode turn, no scheduler.
No live model request, account login, provider usage, key, production data,
subscription transfer, paid fallback, or new host process was created.

## Offline operator demonstration

From the repo root:

```bash
PILOT="$PWD/infra/hosts/worker-rtx5090/agent-pilot"
PYTHONDONTWRITEBYTECODE=1 python3 "$PILOT/preflight.py"
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s "$PILOT/tests" -v
python3 "$PILOT/handoff.py" fixture
```

The fabricated E17/L9 handler is intentionally defective; the fixture returns
two events, two outbound actions and second-tenant leakage. The independent
reference returns **one event, zero outbound, second-tenant denied**. Neither
touches real CRM or memory. The structured result verifier accepts one report
for its specified task ID, with exact source evidence and three minimal test
labels. It does not execute a model's output or certify a patch. Any repair
would require separate parent-owned tests and disposable write scope.

## Local worker and principal admission

Follow the DEV gateway and private tunnel runbook, then obtain a dedicated
virtual key with only `nyra-local`. No free route or API billing credentials.
Before starting anything, approve the new DEV project's DB/keys and independently
verify actual tailscale host identity, tunnel host key and loopback listener,
model edge authentication and worker-received request. Keep both address
families' egress blocked except the exact approved service. A loopback address
by itself is not an egress boundary.

1. Create a fresh **owner-only** native Codex home outside all Git worktrees
   (WSL/Linux). Copy only the reviewed native template. Do not copy auth.
   Verify that no inherited or managed configuration widens the baseline:
   ```bash
   umask 077
   NATIVE="$HOME/.nyra-native-pilot-1"
   mkdir -m 700 "$NATIVE" || exit 1
   mkdir -m 700 "$NATIVE/workspace"
   cp "$PILOT/codex.native.config.toml.example" "$NATIVE/config.toml"
   export CODEX_HOME="$NATIVE"
   cd "$NATIVE/workspace"
   codex mcp list --json
   codex features list
   # Use official owner sign-in here, only after actual approval.
   codex login
   codex --strict-config --sandbox read-only --ask-for-approval on-request
   ```
   Expect empty MCP list and apps/plugins/computer_use disabled. Confirm
   the executable's actual version, plan-entitled model picker and reasoning
   options. No real customer or confidential input. Start this same terminal
   inside Orca rather than importing unverified profile state. Native official
   login stays separate from the mixed-provider experiment.

2. In a **separate** unprivileged WSL/Linux account, provision a freshly
   approved filesystem/network sandbox and cgroup. Do not mount the parent
   home or Git checkout, host sockets, Windows drives, credential stores,
   provider config or the parent's session. Copy the reviewed pilot tools
   read-only to its namespace. Copy a reviewed root-owned OpenCode v2.6.6
   executable or bind its installed read-only path; check exact official
   release archive and executable SHA-256 before startup. The upstream
   changelog and immutable [v2.6.6 release](https://github.com/anomalyco/opencode/releases/tag/v2.6.6)
   identify Dec 20 release commit `bd15a6c`; actual binary hash, architecture,
   package size and vendor execution remain pending. Do not download/install
   anything before approval. Use a worker-specific tunnel/listener inside the
   sandbox on loopback 14001. Permit that gateway only; don't blindly permit
   all host loopback services or all interfaces. Standalone CLI/server
   communication may need its own isolated loopback, not the host's loopback.
   Ensure external IPv4/IPv6 and DNS denied, no unexpected listeners or repo
   access, no-new-privileges set, capabilities zero, no shared server/other
   sessions, and child cgroup killed on exit/timeout. Review managed policy and
   any ancestor config. If isolation cannot be proven, stop.

3. The exact local runner checks fresh owner-only state, pinned executable
   digest/version, fixed model/profile/input, rejects additional files,
   cleans the subprocess environment and enforces a single attempt marker
   with 120 seconds timeout and process-group cleanup. Stronger external
   isolation and cgroup cleanup remain necessary. The flag below is an
   operator declaration of independently verified isolation **not** proof of
   it. Do not run these commands in the owner account, shared Codex session,
   or outside the approved sandbox. Obtain only the dedicated lane key via
   approved secret mechanism; it is inherited as `NYRA_LOCAL_WORKER_KEY`.
   Do not pass it in arguments, shell history, shared output or Git.
   ```bash
   # In the dedicated, verified isolated worker identity only:
   PILOT=/path/to/reviewed/read-only/pilot-tools
   TASK=crm-e17-trial1
   ROOT="$HOME/nyra-local-trial1"
   umask 077
   python3 "$PILOT/handoff.py" prepare "$TASK" "$ROOT"
   # Probe only after host identity, alias and egress have been verified:
   python3 "$PILOT/route_probe.py" "$TASK" --approved-loopback
   # One actual OpenCode turn; no generic model prompt or additional transcript.
   python3 "$PILOT/worker_runner.py" "$TASK" "$ROOT" \
      --binary /verified/read-only/opencode \
      --sha256 REVIEWED_EXECUTABLE_SHA256 \
      --worker-uid "$(id -u)" --approved-isolation
   ```
   The probe checks rejection of an invalid key, exact one-model catalog,
   then one local synthetic known-answer request. It never issues paid
   alias attempts. Extra request fields, paid aliases, tools, fallbacks
   and private content are denied by its fixed client contract in tests.
   Mock worker loss/quota failures return without retry. Real network
   response is not a backend-selection or paid-attempt proof. Confirm
   actual edge receipt, backend identity, matching redacted task ID and
   gateway/provider counters separately. Do not turn a denied probe into
   a fallback.

4. The runner invokes documented
   [OpenCode standalone](https://opencode.ai/docs/cli) with `run` and the
   fixed fixture only. It suppresses stderr, stores raw result in the
   owner-only trial directory and prints bounded structured metadata
   only. Validate the raw response locally (no transcript sharing):
   ```bash
   python3 "$PILOT/handoff.py" verify "$TASK" "$ROOT/response.json"
   ```
   An ANSI/stream wrapper or non-JSON response fails cleanly; don't make an
   automatic retry or claim vendor compatibility. Inspect effective version
   and output mode separately. Verify denial of shell/tools/MCP/provider use
   and no paired listener through synthetic negative tests. Use
   [OpenCode policy documentation](https://opencode.ai/docs/policies) for
   precedence: broader system/managed/Console policy may override project
   settings. The local templates deny all tools, web search, pairing and
   unrelated integrations; explicitly allow only the configured `nyra`
   integration. Runtime enforcement is pending.

5. Codex, as parent, independently reruns the deterministic fixture/test
   suite. It receives only reviewed, synthetic structured findings, never
   the worker's raw logs, home, secrets, or a private transcript. Compare
   gateway counters and worker receipt, then close the tunnel and revoke
   pilot key. Engine version alone or model picker discovery does not prove
   routing.

## Mixed native child trial (separate subsequent approval)

**Do not admit local/private workloads to this route.** The pinned LiteLLM
[source](https://github.com/BerriAI/litellm/blob/e52bd401869cea105660e70d5232ea2a9219e33a/litellm/proxy/pass_through_endpoints/codex_passthrough_endpoints.py#L314-L328)
requires successful account-catalog classification; a catalog outage or quota
can leave the request on ChatGPT. This fails the local-only acceptance gate.
A synthetic-only native comparison is optional and separately approved.

Only if the explicit handoff succeeds: use a second fresh owner-only Codex
home with the separate subscription profile and reviewer role, official
owner sign-in and narrow key. Verify the actual native and local route
catalog, the native `/backend-api/codex` Responses protocol, tool/schema
translation and dropped ChatGPT headers/identity at local worker using
synthetic mock captures, then actual backend selection. Child permissions
inherit the principal's trust; do not widen them. If local alias or protocol
fails, leave the separate-process path in place. Never marshal subscription
authentication to OpenCode or a shared server, or use paid-fallback examples.

## Rollback and evidence

Revoke the dedicated DEV key; close only this trial's tunnel; terminate its
standalone process and trial cgroup. Keep the attempt marker, redacted evidence
and private state for owner review. No automatic replay, background service,
arbitrary shell, nested worker, public publishing, remote model, or live CRM
write. Keep the baseline gateway/model and production hosts unchanged.
No approved free provider/paid credentials exist in this pilot. A mock
result with `paid_attempts_by_probe=0` is a property of this client, not
a provider invoice or observed account balance.

Offline evidence: 31 tests (including 5 runner construction/denial tests,
7 handoff fixture tests, 5 mock route tests and 14 static template tests);
all six profile contracts passed. OpenCode is not installed in the offline
environment; vendor validation, actual model identity/cost, process
isolation, GPU timing, Orca phone supervision and live response remain pending.

# Fixed local admission shim — source-only contract, NOT deployed

This optional proposal is independent of the live Glimmer launcher and edge.
It is a deliberately **narrow buffered text-only** shim and is not a drop-in
replacement for the current streaming/tool-capable path. No current
listener, model, WSL settings, GPU limits, Caddy or Tailscale change is
authorized by this patch. No real model was called.

## Boundary and evidence

* Proposed listener is fixed 127.0.0.1:21440; fixed physical upstream is
  127.0.0.1:21436 POST /v1/chat/completions, exact Glimmer model identity.
  No dynamic URL, provider selection, model alias override, tools,
  multimodal data, arbitrary fields, automatic retries or fallback. Strict
  JSON, max 32 KiB body, 16 messages/8192 UTF-8 bytes and max512 output
  tokens, only nonstream text. It uses different owner-only incoming bearer
  and backend runtime bearer, forwards only the fixed backend auth
  and JSON content type; no raw forwarded client identity or credentials.
  Backend error body redacted. No request/session logs or durable payloads.
* Trusted owner-side monitor initializes a **new private directory (0700)**
  per startup generation and stable lock files0600. The exact random
  generation is pinned in the gate constructor, independent of any
  request. The owner writes mode ALLOW/PAUSED/STOP, generation, monotonic
  timestamp, mode-since, stable count and rearm nonce via atomic same-dir
  temporary file, file fsync, replace and directory fsync. Read only one
  owner-only regular descriptor without symlinks; verify unchanged
  fingerprint and generation, 12-second freshness, no future timestamp.
  Same-UID trusted owner/control boundary is assumed; it is not a replacement
  for real authentication of the owner monitor. Neither requests nor vector
  payloads can name a state path or publish state. Never replace lock files
  during a generation. STOP is terminal for the generation; a new generation
  requires explicit manual recovery and a new directory.
* Explicit owner rearm only after the verified monitor confirms four
  stable samples. Refresh ALLOW only within the same fresh rearm epoch;
  PAUSED or stale state cannot resume without explicit new owner rearm.
  The proposal performs state publication mechanics; actual sensor sampling,
  stable-sample/lease authority and owner rearm UI are still integration
  blockers. Do not trust an arbitrary caller-provided stable-count field. A future owner monitor must also prohibit rearm while an active lease exists, or retain a monotonic pause epoch in state so a complete pause/rearm between response checks cannot erase the active request drain deadline.
* Separate cross-process exclusive lease file ensures only one in-flight
  backend request, even with two gate instances; nonblocking shared owner
  lock linearizes state validation and bounded upstream connect/send with
  owner atomic publication. The owner must not wait unbounded for that
  lock; on actual hard pressure the existing guard's scoped STOP remains
  authoritative. Before every buffered read, after every read, and before
  returning a response, recheck current state. PAUSED denies new admission,
  but an already-dispatched active turn may finish within its original
  ten-second drain deadline while the state stays fresh and no STOP occurs.
  Re-arm never extends that deadline. STOP/stale/missing/invalid state
  aborts and closes the connection, releases lease and discards buffered
  output. This proves no new backend request or returned partial response,
  **not** actual GPU cancellation: verify runtime abort/termination before
  admitting a later job. Total request deadline60s, socket timeout2s,
  max response1MiB, eight incoming connection slots; fail closed on timeout
  or worker disconnect, no upstream retry.

## Required integration gates (not completed)
The prior source-only resource policy proposes 85C thermal cutoff and PSI/
commit tests, which require owner acceptance. The previous actual model
reached 86.7C; even a safer page-input classification would still stop that
load. Confirm actual OEM airflow and power/cooling mode/headroom first.
Keep current conservative live guard unchanged until actual admission,
cancellation/recovery, thermal and private route tests pass.

The current authenticated Caddy directly forwards to the model on21436;
it does not use this proposal. A future separately approved isolated route
must retarget only exact intended Caddy requests to this admission boundary,
with dedicated edge→shim and shim→runtime bearer, no direct agent access
to raw runtime socket or admin key. Preserve existing edge and route until
all acceptance tests pass. Existing Nerve/Codex/OpenCode workflows use
streaming and may require tool schemas; this intentionally limited buffered
prototype rejects them (including stream=true) and a 2s header timeout may
reject slower nonstream inference. Do NOT route these workloads through this
shim now. To support them safely, add validated streaming response framing,
bounded chunk reads and cancellation, approved tool/schema contracts, exact
catalog/backend receipt checks, and prove no direct bypass during worker
loss. Then verify actual lifecycle, state heartbeat, owner rearm, stale
generation, one slot/lease, active drain, STOP, timeout, no remote attempts
and rollback, using synthetic inputs only. Do not replay previous requests
or automatically reload a model after a stop. No paid fallback.

## Offline tests
Python3 stdlib only. From this directory run:
    PYTHONDONTWRITEBYTECODE=1 python3 -m unittest -v test_admission_shim_proposal.py

Tests exercise the actual file locks and atomic state mechanics in temporary
directories with mocked fixed transports, without opening any HTTP listener,
network connection, GPU or model. Includes two gate instances racing,
owner publication during dispatch, missing/invalid/stale/wrong-generation
state, symlink/mode denials, explicit rearm/STOP terminal, exact bearer and
model/provider/stream/tool denials, active pause drain/deadline, STOP and
stale mid-read, backend disappearance/connect or read timeout, overall
deadline, backend error-body redaction and no retry. All 13 tests passed.

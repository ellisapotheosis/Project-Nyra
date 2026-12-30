# Qualified Glimmer 64K staging profile

This is an owner-selected overlay for the private DEV gateway and OpenClaw pilot,
not a default for other models or a production deployment command. The worker
must actually advertise the exact approved model
`Muse-Glimmer-1.5-30B-Abliterated-INT4-Q4_K` via the authenticated model catalog
and report 65,536 context tokens in the runtime properties. Verify the loaded
runtime, private edge, allocation and resource guard independently.

## Qualification record

The Dec 29 RTX 5090 Laptop GPU pilot allocated 65,536 context tokens with
llama.cpp b13793, CUDA 12.8, one slot, f16 KV, DirectIO, a 2 GiB fit margin and
1,024 MiB host prompt-cache ceiling. Reported allocation was approximately
18,088 MiB used / 6,050 MiB free. The full-context synthetic request directly
through the authenticated worker completed with 57,800 actual input tokens in
47.049 seconds. Strict beginning/end recall **failed**. That is evidence of
input processing and allocation, not proof of long-context retrieval quality.
The GPU reached approximately 87 degrees C; do not infer that another concurrent
GPU workload or a longer context is qualified. A first long LiteLLM call returned
429 before inference; the pilot's scoped local role TPM was subsequently raised
to 131,072 with RPM 8 and max parallel requests 1. End-to-end near-full-context
through LiteLLM after this change remains unverified.

## Stage without touching running services

From the repository's Oracle tools directory, first independently check the
worker's authenticated catalog and runtime properties. Keep the existing
generated configuration and use an owner-controlled private directory for the
output. The command's two verification flags are operator declarations, not a
health check. No live key, credential value, or hostname should be printed.

```bash
python3 -B glimmer_context_profile.py gateway \
  --input /absolute/private/reviewed-dev-config.json \
  --output /absolute/private/glimmer64k-gateway.staged.json \
  --verified-backend openai/Muse-Glimmer-1.5-30B-Abliterated-INT4-Q4_K \
  --verified-context 65536

python3 -B glimmer_context_profile.py openclaw \
  --input /absolute/private/reviewed-openclaw-profile.json \
  --output /absolute/private/glimmer64k-openclaw.staged.json \
  --verified-backend openai/Muse-Glimmer-1.5-30B-Abliterated-INT4-Q4_K \
  --verified-context 65536
```

The helper writes a new mode-0600 file exclusively, refuses symlinks or
overwrites, requires the qualified local aliases, rejects any ambiguous
fallback configuration, and changes only the local model limits and timeouts.
It advertises 64,512 input tokens plus 1,024 output tokens (65,536 total)
and a bounded 180-second timeout. It does not change any remote provider,
credentials, roles, MCP, memory, billing, model downloads, or runtime state.
OpenClaw config validation and installed LiteLLM Deployment schema validation
are required separately. Do not change the public or legacy gateway.

## Live rollout gate

Preserve verified previous config and service identity; stage separately,
drain active tasks, verify private listeners and role limits, and use a
scoped synthetic request with no borrower or confidential project content.
Run one inference request at a time. Retain the old model/runtime and
restore exact prior validated configs if the gateway fails. Never delete
the old volume or start an automatic fallback model.

After a private OpenClaw container restart, validate the internal gateway
and Unix-domain relay separately. The previously reviewed restart-safe
native relay in `native-codex-pilot/native-gateway-uds-relay.mjs` refuses live,
foreign, or unsafe socket paths. A stale older mounted relay can leave the
internal gateway healthy but the Control UI unreachable. Reconcile its
pinned source before any subsequent planned restart; never delete a live
Unix socket. No unauthenticated/public proxy.

## Tests

```bash
python3 -B -m unittest -v test_glimmer_context_profile.py
```

No network or external model calls are made by the helper or its tests.

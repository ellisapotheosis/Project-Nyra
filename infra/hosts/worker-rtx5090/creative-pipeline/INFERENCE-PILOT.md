# December 28 isolated inference qualification

The owner revision replaces the earlier preference to deploy Qwen alone. This
pilot changes no Compose, installed models, existing edge, volume or host cap.
Current main `d42c7b0`: AIO Ollama loopback 21434; bearer edge 21435; DEV
LiteLLM 14001 (separate from baseline 14000). Ollama has one loaded model,
one running request, 8192 context, cloud off, queue four, 40 GiB container
ceiling. These are repository settings, not host discoveries. No actual laptop
is available here. No measured model result, runtime install, download or
private/live endpoint is asserted.

## Candidate provenance and decisions

See [model-candidates.json](model-candidates.json) for publisher hashes, source
links and null actual measurements. Basalt 0.11.0 (Dec 23, commit
`14a54d72362ff3c92d15acc19fd3054cf20bc3b6`) is MIT; vendor
[platforms](https://github.com/jesdga95/basalt/blob/v0.11.0/docs/platforms.md)
list Windows/Linux x64 on Blackwell sm_120, with GPU tests centered on Linux.
The GitHub asset hashes are published values, not independently hashed archives
or verified signatures. Verify official release manifest + signature through
a separately trusted publisher key, exact archive SHA-256 and extracted
contents before execution. Reconcile CUDA 13 cuBLAS availability, driver,
WSL pageable/pinned differences and actual GPU compute capability. Avoid the
console's mutable configuration and optional Salty assistant; no dashboard
exposure. No vendor benchmark on a 400 W desktop RTX 5090 is a laptop result.

1. Retain currently installed Ollama model as rollback; benchmark the exact
   installed local tag + digest. Test [Glimmer 30B](https://ollama.com/library/muse-glimmer-1.5:30b)
   (~19 GB, publisher shows digest prefix 48d59e0e5f2d; require full local digest).
   Vision, tools and reasoning are publisher claims until gateway-tested.
2. Native Windows Basalt 0.11.0 canary with [Glimmer NVFP4](https://huggingface.co/jesdga/Muse-Glimmer-1.5-Basalt)
   (17.98 GiB pack includes DFlash drafter/vision tower). Meta's
   [official QAT checkpoint](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B-NVFP4)
   uses Apache 2.0 and usage policy. Start text-only, one slot, 4K context.
3. [Qwen4-35B-A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B) Apache 2.0,
   [Basalt NVFP4 pack](https://huggingface.co/jesdga/Qwen4-35B-A3B-Basalt)
   32.0 GiB, including an approximately 11 GiB quantized lookup table.
   First use SSD mode, then compare `--ple-io ram` only if separately measured
   host/commit headroom allows. Neither 3B active parameters nor the table
   imply 24 GiB full GPU placement. Compare offload in actual logs and repeat
   tasks with same budget. Keep llama.cpp as supported GGUF challenger.
4. **Defer Mistral Nano.** [Publisher pack](https://huggingface.co/jesdga/Mistral-5-Nano-Basalt)
   55.15 GiB; author plans host RAM around pack size in addition to GPU.
   [Mistral's model card](https://huggingface.co/mistralai/NemoChonk-Nano-95B-A7B-Preview)
   defines its modified MIT license; MaaS and organizations above $1B annual
   revenue need separate agreement. The user's available RAM is unknown
   until measured. Existing 40 GiB worker cap cannot safely accommodate this
   planning budget. Do not sum host RAM and VRAM or raise the cap. Only
   revisit a native pilot if verified independent headroom is sufficient.
5. **Defer Flash-Next IQ3_S:** the [third-party Strata report](https://research.strata2signal.com/flash-next-on-three-cards/)
   recorded 46.84 GiB pinned host RAM, above the cap, and a later build hit
   memory guards on the 64 GB laptop. Not Nyra data or a guarantee. Defer
   Unsloth unless tuning is necessary, vLLM unless serial task throughput
   is inadequate, LMCache unless native prefix caching has a demonstrated gap.

No automatic model downloads. glimmer Ollama + Basalt Glimmer + Qwen4 are
approximately 72.7 decimal GB of pack downloads, excluding the prior baseline,
temporary files, runtime/CUDA/uv dependencies and duplicate copies. A
**provisional** 2x pack reservation plus 10 GiB scratch margin per download
is an admission estimate, not measured use. Download sequentially only after
approval and checking actual filesystem free space. Existing state untouched.

## Read-only hardware inventory (first, on actual host)

In native Windows and its WSL distro separately, from this directory:

```powershell
python hardware_inventory.py --storage D:\
```

```bash
python3 hardware_inventory.py --storage /approved/existing/data-directory
```

No secrets or raw environment, serials or private hostnames are printed.
Report CPU, physical DIMM count/configured speeds and bank labels on Windows;
bank labels are not verified channel topology. Windows available RAM/commit
and WSL-visible RAM/cgroup are distinct; WSL alone cannot measure Windows
available commit or DIMM speed. Read OEM power mode and measured GPU power
limit, actual disk layout each volume, configured DIMM channels, WSL caps and
Docker's effective AIO memory limit separately; do not dump Docker env or
hardware UUIDs. For an independently identified canary container verify
`docker inspect --format '{{.HostConfig.Memory}}' <verified-container-id>`
(40 GiB is 42949672960 bytes) with the named local context. Inventory only.
No GPU sample on cloud means no actual hardware evidence. Before each load
reserve >=2GiB free VRAM, >=8GiB available RAM and commit headroom conservatively.
Abort on sustained paging, unresponsive UI, driver instability or resource
shortfall. Basalt release notes separate free physical and commit budgets.

## Controlled host qualification (requires specific owner approval)

- Verify host, current service identities, authorized Tailscale transport,
  route ownership, local firewall and egress first. Confirm no unapproved
  provider fallback; one dedicated key only. Pause/drain admission, preserve
  the other host's control plane. Baseline uses exact approved installed model.
- For Basalt use separate private directory, owner-only account/config,
  no inherited cloud keys. Follow pinned
  [install](https://github.com/jesdga95/basalt/blob/v0.11.0/docs/install.md)
  with approved file downloads and locked dependencies, not remote script.
  Match binary hash and `basalt --version`, run `basalt doctor`, review
  actual `--help` and supported `--gpu-plan` dry memory plan before loading.
  Set explicit loopback listener on an independently vacant port (e.g. 21436)
  and scoped auth. No public bind; do not expose mutable console. Keep
  maximum running 1, start text-only with 4096 max context and INT8 KV,
  same temperature/output budget, compare drafting disabled then measured
  enabled. Set reviewed RAM and GPU reserves, disable cross-session cache,
  prefix caching only inside isolated synthetic domain. Upstream has model
  auto-reload paths; pause them and never configure multiple resident models.
- The existing Caddy edge explicitly proxies Ollama's chat and model
  listing; a Basalt backend needs a **separately reviewed** edge/config,
  isolated on loopback. Validate authenticated GET/POST, wrong keys, streaming
  completion, tool/schema handling, image input and cancellation, before
  switching DEV's backend. Baseline 21435/14000 remains unchanged. Backend
  swap must be manual, not a fallback. Record actual model identity and
  artifact, not merely the LiteLLM alias.
- Unload after each candidate. For Basalt v0.11.0 the
  [external GPU ownership docs](https://github.com/jesdga95/basalt/blob/v0.11.0/docs/running.md#external-gpu-ownership-through-unloading)
  specify authenticated local `POST /pause` with `{"unload":true}`.
  A busy result is not drained; wait and check unload state plus real GPU
  memory. While paused new work should get 503; prove that independently.
  Do not call wake until creative workload and lease are fully complete.
  For Ollama use the approved AIO stop operation from hosts/README (both
  edge and runtime with restart disabled), not merely a keep_alive timeout.
  Validate listeners absent and GPU released, no other inference scheduler
  or native process can reload. The existing SQLite ledger coordinates only
  cooperating processes, not hardware enforcement. Claim creative lease only
  after verified drain, and finish after actual creative exit. Keep
  independent launchers disabled throughout. Do not delete containers'
  persistent volumes or expose privileged actions to agents.

## Reproducible benchmark command

After approval and measured guardrails, exact digest locally recorded and
same scope confirmed. Direct cached Ollama baseline:
```bash
python3 benchmark_suite.py ollama --model <exact-tag> --artifact-digest <64-lowercase-hex> --phase cold-load
# Dry run above sends nothing. Then independently approve one isolated run:
python3 benchmark_suite.py ollama --model <exact-tag> --artifact-digest <64-lowercase-hex> --phase cold-load --context 4096 --run --confirm-isolated-no-cloud
```

From a verified loopback private tunnel on the laptop to DEV gateway, with
a dedicated local-only role key securely present in NYRA_PILOT_BENCH_KEY:
```bash
python3 benchmark_suite.py gateway --model nyra-local --artifact-digest <verified-backend-sha256> --phase cold-prompt --context 4096 --run --confirm-isolated-no-cloud
```

No external endpoints, redirects, proxies, user prompt input, tool execution
or retry on stream error. The Ollama probe confirms cached artifact digest.
For the gateway the digest is operator-attested, not proven by the client.
Validate backend logs with redacted task identifiers and its effective context
before crediting this result. Token counts and elapsed timing are measured by
client; gateway prefill/decode and load timings stay null absent trustworthy
backend telemetry. The fixtures measure strict outputs (null extraction, conflict,
abstention, opt-out and tenant-denial expectation, constrained engineering fix,
mobile-layout diagnosis and one no-op tool schema). They do not prove actual
CRM storage, multi-file TS repair, visual browser behavior or arbitrary coding.
Keep real app data out; run acceptance tests for those separately.

Test small prompts first, then use `--trials 3` for finalists and report actual
prompt count (padding target is approximate, not tokenized). Use 8K/16K/32K only
as the independently verified allocation permits, record actual usage counts,
never compare different token budgets as if equal. Record cold load, cold
prompt and warm phases separately; the phase input is an operator attestation,
not automatic unload/cache invalidation. Capture host sampling at 1-second
interval for peak VRAM/RAM/commit/paging, power, idle preflight and thermal
conditions; the per-request before/after readings emphatically are not peaks.
No image or cancellation/timeout/long-run metrics claimed before actual
tests. Rank by valid completed tasks, then median elapsed seconds for passed
cases and observed headroom. Treat a close tie as favoring baseline simplicity.
Verify zero paid attempts, privacy and authority independently or invalidate
the run even if outputs were correct.

Offline checks:
```bash
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest -v
```
No model benchmark was run offline. All result fields that require the real
laptop or gateway are pending.

Rollback: stop the isolated candidate only, verify unload and preserved
volumes, restore the exact known-good edge + local model, revalidate
authentication, model identity and a synthetic completion, restore DEV
route only as approved. No automated switching, public site changes or host
install executed by these scripts.

For measured host-resource peaks, run the read-only sampler in a second local
terminal throughout the separately approved trial, e.g.
`python3 resource_sampler.py --samples 600 --interval 1` (Windows: `python`).
It outputs sampled max/min VRAM, RAM, commit, thermal/power and paging counters
without serials or filenames. A guard alert requires the operator to stop the
candidate, not merely the sampler. Actual sample interval can be longer than
requested when NVIDIA/CIM queries take longer. Collect native Windows and WSL
independently where relevant. A missing metric is null, not zero.

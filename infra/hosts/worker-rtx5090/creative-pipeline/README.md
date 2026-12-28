# Nyra creative GPU admission (operator-only candidate)

This is an opt-in local queue and preflight, not an agent runtime, HTTP service,
MCP server or automatic GPU scheduler. It does not start/stop containers, install
software, download weights, run inference, touch reference sheets, export assets
or send information to cloud providers. Existing Compose defaults are unchanged.

## Why

The RTX 5090 Laptop has 24 GiB VRAM (not desktop 32 GiB). The worker's current
Compose limits Ollama to one loaded model, one parallel request, an 8192-token
context and a bounded queue. The creative stages must not compete with the
resident LLM for VRAM. This small stdlib-only ledger records one operator-approved
creative reservation at a time, without a second global orchestration service.

**Important:** this only coordinates processes which respect the same local ledger.
It cannot prevent an independent Ollama load or an arbitrary GPU process. Before
claiming, use the approved gateway maintenance/drain procedure and verify the GPU
is clear. Do not advertise GPU mutual exclusion as a live guarantee. The
operator must verify any interrupted process is gone before recovery.

## Local workflow (Windows PowerShell / WSL2 / Linux)

Keep the DB on a private **local** SSD outside any Git checkout and away from
shared drives/sync folders. Create the parent directory yourself with
owner-only permissions. The database contains only opaque identifiers and
statuses (not asset names containing private information, data, paths or prompts).
Never share the lease token; enter it on stdin to finish. Do not expose this
operator CLI through unrestricted MCP/shell access.

```powershell
# Choose an existing data drive/folder; no partitions or moving data required.
$state = Join-Path $env:LOCALAPPDATA "NyraCreative"
New-Item -ItemType Directory -Force $state | Out-Null
$db = Join-Path $state "gpu-jobs.sqlite3"
python gpu_jobs.py preflight --storage $state
python gpu_jobs.py --db $db submit nyra-standard-v1 mesh nyra-standard-mesh-v1
python gpu_jobs.py --db $db list
# Only after approved local inference drain and confirming no creative job:
$lease = python gpu_jobs.py --db $db claim 1 --confirm-inference-drained
if ($LASTEXITCODE -ne 0) { throw "Reservation was not acquired" }
# Run only the separately reviewed, cached, local reconstruction workflow.
# When it has completely stopped, report its true status:
$lease | python gpu_jobs.py --db $db finish 1 complete
Remove-Variable lease
```

```bash
umask 077
mkdir -p "$HOME/.local/state/nyra-creative"
DB="$HOME/.local/state/nyra-creative/gpu-jobs.sqlite3"
python3 gpu_jobs.py preflight --storage "$HOME/.local/state/nyra-creative"
python3 gpu_jobs.py --db "$DB" submit nyra-standard-v1 mesh nyra-standard-mesh-v1
python3 gpu_jobs.py --db "$DB" list
# Only after approved local inference drain and confirming no creative job:
LEASE="$(python3 gpu_jobs.py --db "$DB" claim 1 --confirm-inference-drained)" || exit 1
# Run the separately approved local workflow. After it has stopped:
printf '%s\n' "$LEASE" | python3 gpu_jobs.py --db "$DB" finish 1 complete
unset LEASE
```

Replace job ID 1 with the actual returned ID. If a job fails, use `finish ID failed`.
If a host reboots or a claim token is lost, the active entry is intentionally
not auto-released. Verify that *all* associated GPU processes are stopped,
then `recover ID --confirm-workloads-stopped`. Submit a new idempotency key to
retry; previous history is retained. The same submitted key can never create
a duplicate job or change the asset/stage of a prior job.

## Initial creative stages (not benchmarks)

| Stage | Candidate | Preflight free VRAM estimate, including headroom |
|---|---|---:|
| Mesh | [Pixal3D native ComfyUI multi-view](https://docs.comfy.org/tutorials/3d/pixal3d) | 22 GiB |
| Rig | [SkinTokens](https://github.com/VAST-AI-Research/SkinTokens) / UniRig fallback; Blender cleanup | 16 GiB |
| Motion | [NVIDIA Kimodo](https://github.com/nv-tlabs/kimodo) | 19 GiB |
| Render | Blender stage/lighting (choose render settings after measuring) | 10 GiB |
| Export | Blender glTF binary, glTF Transform verification | 4 GiB |

These thresholds are cautious planning values, not model peak consumption
measured on this laptop. They must be re-evaluated from actual peak
VRAM/RAM, elapsed time, output quality, system stability and disks.
A GPU preflight is an admission check, not a benchmark or a guarantee.
Only run one GPU-heavy stage at a time; keep the original character sheets
private and do not place the full-resolution references in public Git.

Use official upstream workflows after reviewing weights/model licenses, version
pins and dependency provenance; no unreviewed remote scripts or paid nodes.
On this 24 GiB GPU start primary Ollama at 8K with one request and verify 1–2 GiB
safety headroom before testing higher contexts. Resume LLM service only after
creative work exits and measured memory returns to the baseline, with
separate authorization for restarting/altering live services.

## Validation

From this directory: `python3 -m unittest -v`. Synthetic tests cover concurrent
claims, idempotency, wrong-token rejection, no automatic recovery, low-memory
denial, strict stage/ID validation and invalid GPU readings. Actual device
admission remains unverified until the worker is connected.

## Local inference smoke benchmark (not run on cloud)

The included `benchmark_ollama.py` uses only the current AIO loopback
Ollama port (127.0.0.1:21434), with proxies and redirects disabled. It refuses
missing or cloud-tagged models, cloud inventory metadata, and another loaded
model. It does not pull models, restart services, execute tool calls, or
send arbitrary prompts. Verify actual egress protections and idle workload
before providing the explicit confirmation arguments. It can load an existing
model and use GPU memory, so run only in an approved isolated window.

```bash
python3 benchmark_ollama.py qwen3.8:27b-q4_K_M --context 8192 --run --confirm-isolated-no-cloud
```

Start with an exact cached tag and 4096 or 8192 allocated context. Compare
16K/32K only after the baseline proves stable. The three synthetic tasks check
JSON arithmetic, deterministic Python reasoning and a fictional no-op tool
call. JSON output distinguishes correctness, wall/load times, reported prompt
and generation rates, allocated context and reported resident VRAM. The before
and after GPU readings are not measured peak memory; TTFT is not measured by
this non-streaming smoke test. A long-context, peak-memory, thermal and
concurrency benchmark remains a later acceptance stage. Never switch a default
model based on a single short benchmark.

Upstream: [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs),
[context length](https://docs.ollama.com/context-length),
[local GPU support](https://docs.ollama.com/gpu).

### Revised inference trial

For the December 28 owner revision, use the separate [inference qualification
runbook](INFERENCE-PILOT.md), [candidate manifest](model-candidates.json),
`hardware_inventory.py` and `benchmark_suite.py`. The earlier smoke benchmark
remains available and the cooperative creative ledger is unchanged. No
production model selection has changed.

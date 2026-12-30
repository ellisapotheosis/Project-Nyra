# Alternative resource admission policy — proposal only, NOT deployed

## Measured read-only hardware evidence (December 29)
The existing guarded Glimmer and CPU embedding model were both unloaded.
Five bounded sequential Windows CIM samples (~4 s intervals) found:

| Sample | Available MiB | Commit GiB / limit GiB | Pages input/s | Pages output/s | Page reads/s | Disk read MB/s | Disk write MB/s |
|---|---:|---|---:|---:|---:|---:|---:|
| 1 | 18012 | 65.48 / 155.46 | 12177 | 0 | 7635 | 18.87 | 0.01 |
| 2 | 17781 | 65.61 / 155.46 | 12598 | 0 | 11648 | 16.59 | 0.00 |
| 3 | 17802 | 65.53 / 155.46 | 61 | 0 | 3 | 44.65 | 5.17 |
| 4 | 17688 | 65.62 / 155.46 | 113 | 0 | 74 | 49.33 | 0.31 |
| 5 | 17683 | 65.54 / 155.46 | 13040 | 0 | 11567 | 53.56 | 11.63 |

Paging file 3% usage and page writes/s zero all five; WSL available ~37.4GiB,
swap counters 651/2173 unchanged and memory PSI some/full avg10/60/300 zero.
GPU 0MiB used, 24,137MiB free, 46.34C. No model activity during samples.
Process counter observations (names only): WSL/Docker backend, iCUE, NVIDIA
display, OCControl/Xtu and ChatGPT varied among top read rates. collector_service
appeared frequently among page faults (4,708–7,649/s); NVDisplay.Container had
14,319/s in one high-input sample, CorsairCpuIdService had 39,705/s in a
LOW input sample. This is correlation, not attribution. The samples use
sequential WMI reads, process page faults include soft faults, and read-I/O
counts can include file, network and device I/O. No process was stopped,
no command line or file path inspected, no ETW tracing or settings changed.

Official Microsoft [page file sizing](https://learn.microsoft.com/en-us/troubleshoot/windows-client/performance/how-to-determine-the-appropriate-page-file-size-for-64-bit-versions-of-windows)
and [working set](https://learn.microsoft.com/en-us/windows/win32/memory/working-set)
explain that hard faults can fetch DLL/executable or memory-mapped file contents
rather than only pagefile. [Process performance counter definitions](https://learn.microsoft.com/en-us/previous-versions/aa394323%28v%3Dvs.85%29)
describe mixed I/O and process faults. High hard-page input is real disk
latency risk, but these samples do not establish RAM exhaustion or prove
the source of the reads. An unload based solely on high input may be
overly conservative for a resident model, but removing it without a genuine
admission gate would be unsafe.

## Proposed policy
- High input >2500/s even with ample RAM/commit and no page-out/swap/stall:
  immediately latch admission pause for resident inference, or WAIT for startup.
  Do not admit a new request. No automatic retry or alternative provider.
- Require at least four consecutive stable samples AND deliberate owner rearm
  outside any model request. No rearm after STOP without manual scoped
  recovery. Actual execution must have single owner and no competing GPU or
  creative reservation.
- Keep low available RAM <6144MiB, actual WSL swap changes, GPU free <2048MiB,
  sustained Windows page-out (two samples), actual competing creative work
  as hard stops. Candidate commit >=90% or sustained WSL memory PSI full
  >=0.1%/some >=1% (two samples) also stop; explicit owner review of new
  PSI/commit thresholds required. Available RAM under8192MiB or commit >=80%
  pauses admission. Unknown or malformed counters fail closed.
- Tighten proposed thermal cutoff to 85C, not increase it. Final actual
  Glimmer trigger reached 86.7C, so this candidate would still STOP that
  load regardless of page-in interpretation. OEM cooling/power controls and
  safe observed thermal headroom remain a separate blocker.
- Keep existing actual WSL limits, GPU settings and model guard untouched.

**Important: no live integration exists.** Existing worker Caddy only filters
auth/path and does not enforce this stateful admission latch. Before any
use, implement and verify a local atomic lease/admission gate in front of
every call, deny before connecting to inference if state is stale/missing or
paused, preserve one in-flight slot, allow an active turn to finish only
while true hard pressure remains safe, and cancel/stop on a hard condition.
The gate itself must not let a model rearm it, bypass lease, replay a request
or auto-fallback. Use owner-operated explicit rearm. If the gate or model
process is down, fail closed. Mock-test auth, missing/stale state, concurrent
requests, active drain, exact stop, no auto restart, and no paid attempts;
do not integrate if any fail. Retain original guard until this entire
boundary is verified. A CPU embedding process has separate resource
requirements; do not silently apply GPU startup assumptions to it.

Run no-network synthetic policy tests: python3 -B -m unittest -v test_resource_guard_policy_proposal.py.
The 10 tests cover page-in-only pause instead of unsafe false-unload logic,
stable+owner rearm, true hard-pressure STOP, sustained pageout/PSI, explicit
startup headroom, thermal85C, competing creative, missing/malformed counters,
near-pressure pause, and terminal STOP preservation even when telemetry is invalid after unloading. This is source-only evidence, not a deployed
threshold adjustment or authorization to load a model.

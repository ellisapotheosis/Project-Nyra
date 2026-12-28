#!/usr/bin/env python3
"""Read-only hardware metadata. Never prints hostnames, serials, paths, or env."""
import argparse
import csv
import json
import platform
import re
import shutil
import subprocess
from pathlib import Path
from gpu_jobs import parse_gpu

GIB = 2**30

def parse_meminfo(raw):
    vals = {}
    for key, value in re.findall(r"^([A-Za-z_()]+):\s+(\d+)\s+kB$", raw, re.M):
        vals[key] = int(value) * 1024
    return {out: vals.get(key) for out, key in {
        "total_bytes":"MemTotal", "available_bytes":"MemAvailable",
        "commit_limit_bytes":"CommitLimit", "committed_bytes":"Committed_AS",
        "swap_free_bytes":"SwapFree", "swap_total_bytes":"SwapTotal"}.items()}

def parse_gpu_inventory(raw):
    rows = list(csv.reader(raw.strip().splitlines(), skipinitialspace=True))
    if len(rows) != 1 or len(rows[0]) != 6:
        raise ValueError("expected exactly one GPU inventory row")
    row = rows[0]
    gpu = parse_gpu(",".join(row[:4]))
    try:
        gpu["power_limit_w"] = float(row[4])
    except ValueError:
        gpu["power_limit_w"] = None
    gpu["display_active"] = row[5] if row[5] in ("Enabled", "Disabled") else None
    gpu["used_mib"] = gpu["total_mib"] - gpu["free_mib"]
    return gpu

def run(command):
    return subprocess.run(command, capture_output=True, text=True, timeout=15, check=True).stdout

def gpu_inventory():
    return parse_gpu_inventory(run(["nvidia-smi",
        "--query-gpu=name,memory.total,memory.free,driver_version,power.limit,display_active",
        "--format=csv,noheader,nounits"]))

def windows_inventory():
    # Select only required CIM fields; no WMI dumps or device identifiers.
    script = r"""
$ErrorActionPreference='Stop'
$os=Get-CimInstance Win32_OperatingSystem
$mem=Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory
$cpu=@(Get-CimInstance Win32_Processor | Select-Object Name,NumberOfCores,NumberOfLogicalProcessors)
$dimms=@(Get-CimInstance Win32_PhysicalMemory | Select-Object Capacity,ConfiguredClockSpeed,Speed,BankLabel)
$slots=(Get-CimInstance Win32_PhysicalMemoryArray | Measure-Object MemoryDevices -Sum).Sum
[ordered]@{
    cpu=$cpu; dimms=$dimms; slots=$slots;
    total_bytes=[int64]$os.TotalVisibleMemorySize*1024;
    available_bytes=[int64]$mem.AvailableBytes;
    commit_limit_bytes=[int64]$mem.CommitLimit;
    committed_bytes=[int64]$mem.CommittedBytes;
    pages_input_per_second=[int64]$mem.PagesInputPersec
} | ConvertTo-Json -Depth 5 -Compress
"""
    raw = json.loads(run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script]))
    # Independently bound public labels; no serial, UUID, addresses, filenames.
    def label(s):
        return s if isinstance(s, str) and re.fullmatch(r"[\w .()@+-]{1,100}", s) else None
    def integer(n):
        return n if type(n) is int and n >= 0 else None
    return {
        "cpu": [{"name":label(row.get("Name")), "cores":integer(row.get("NumberOfCores")),
                 "threads":integer(row.get("NumberOfLogicalProcessors"))} for row in raw["cpu"]],
        "dimms": [{"capacity_bytes":integer(row.get("Capacity")),
                   "configured_speed_mt_s":integer(row.get("ConfiguredClockSpeed")),
                   "rated_speed_mt_s":integer(row.get("Speed")), "bank_label":label(row.get("BankLabel"))}
                  for row in raw["dimms"]],
        "slots_reported":integer(raw.get("slots")),
        "memory": {key:integer(raw.get(key)) for key in ("total_bytes","available_bytes",
                   "commit_limit_bytes","committed_bytes","pages_input_per_second")}
    }

def linux_inventory():
    mem = parse_meminfo(Path("/proc/meminfo").read_text())
    cpu = Path("/proc/cpuinfo").read_text()
    models = re.findall(r"^model name\s*:\s*([^\n]+)",cpu,re.M)
    caps = []
    for filename in ("/sys/fs/cgroup/memory.max","/sys/fs/cgroup/memory/memory.limit_in_bytes"):
        try:
            val = Path(filename).read_text().strip()
            if val.isdigit():
                cap = int(val)
                if 0 < cap < 2**60:
                    caps.append(cap)
        except OSError:
            pass
    return {"cpu":{"name":models[0].strip() if models else None,
                   "visible_logical_processors":len(models) or None},
            "wsl_detected":"microsoft" in platform.release().lower(),
            "visible_cgroup_limit_bytes":min(caps) if caps else None,
            "memory":mem,"dimms":None,"slots_reported":None}

def admission(mem, gpu, disk_free_bytes):
    # Planning thresholds only; independent budgets. A desktop GPU or missing
    # reading blocks. No combined VRAM + RAM budget and no authorization.
    avail = mem.get("available_bytes")
    commit = mem.get("commit_limit_bytes")
    used = mem.get("committed_bytes")
    free = gpu.get("free_mib")
    base = all(type(x) is int for x in (avail,commit,used,free)) and (
        avail >= 8*GIB and commit-used >= 8*GIB and free >= 2048 and disk_free_bytes >= 10*GIB)
    return {"baseline_preflight_ok": bool(base),
            "model_load_authorized":False,
            "headroom_targets":{"ram_bytes":8*GIB,"commit_bytes":8*GIB,"vram_mib":2048},
            "gates":"Verify caps, current processes, sustained paging, and real placement before each load."}

def collect(storage):
    system = platform.system()
    if system not in ("Linux", "Windows"):
        raise ValueError("only Windows or Linux inventory implemented")
    host = windows_inventory() if system == "Windows" else linux_inventory()
    gpu = gpu_inventory()
    disk = shutil.disk_usage(storage)
    return {"schema_version":1,"system":system,"architecture":platform.machine(),
            "hardware":host,"gpu":gpu,"disk":{"total_bytes":disk.total,"free_bytes":disk.free},
            "admission":admission(host["memory"],gpu,disk.free),
            "note":"Sample only; not performance, not physical DIMM channel proof, not a container-limit attestation."}

def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--storage", type=Path, required=True, help="existing candidate SSD directory")
    args = parser.parse_args(argv)
    try:
        print(json.dumps(collect(args.storage),indent=2))
        return 0
    except (ValueError,OSError,KeyError,TypeError,subprocess.SubprocessError) as exc:
        print(json.dumps({"schema_version":1,"status":"blocked","failure":type(exc).__name__}))
        return 1

if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Read-only resource sampling while a separately approved GPU trial runs."""
import argparse
import csv
import json
import platform
import re
import sys
import time
from pathlib import Path
from hardware_inventory import GIB, parse_meminfo, run, windows_inventory

def parse_gpu_sample(raw):
    rows=list(csv.reader(raw.strip().splitlines(),skipinitialspace=True))
    if len(rows)!=1 or len(rows[0])!=6:
        raise ValueError("expected one GPU sample")
    used,free,total,temp,power,limit=rows[0]
    used,free,total,temp=int(used),int(free),int(total),int(temp)
    if not (22*1024 <= total <=25*1024 and 0<=used<=total and 0<=free<=total and 0<=temp<=120):
        raise ValueError("invalid GPU sample")
    def number(s):
        try:
            val=float(s)
            return val if 0<=val<=1000 else None
        except ValueError:
            return None
    return {"used_mib":used,"free_mib":free,"total_mib":total,
            "temperature_c":temp,"power_draw_w":number(power),"power_limit_w":number(limit)}

def parse_vmstat(raw):
    values={key:int(val) for key,val in re.findall(r"^(pswpin|pswpout|pgmajfault) (\d+)$",raw,re.M)}
    return {"swap_in_pages":values.get("pswpin"),"swap_out_pages":values.get("pswpout"),
            "major_faults":values.get("pgmajfault")}

def sample():
    gpu=parse_gpu_sample(run(["nvidia-smi","--query-gpu=memory.used,memory.free,memory.total,"
                        "temperature.gpu,power.draw,power.limit","--format=csv,noheader,nounits"]))
    system=platform.system()
    if system=="Linux":
        ram=parse_meminfo(Path("/proc/meminfo").read_text())
        swap=parse_vmstat(Path("/proc/vmstat").read_text())
    elif system=="Windows":
        ram=windows_inventory()["memory"]
        swap={}  # hard-fault rates are not equivalent to swap pages
    else:
        raise ValueError("unsupported platform")
    return {"gpu":gpu,"ram":ram,"swap":swap}

def resource_guard(row):
    ram=row["ram"]; gpu=row["gpu"]
    free,available,limit,used=(gpu.get("free_mib"),ram.get("available_bytes"),
                              ram.get("commit_limit_bytes"),ram.get("committed_bytes"))
    if not all(type(v) is int for v in (free,available,limit,used)):
        return "missing-budget"
    if free < 2048: return "low-vram"
    if available < 8*GIB: return "low-ram"
    if limit-used < 8*GIB: return "low-commit"
    return None

def summarize(rows):
    def vals(section,key):
        return [r[section][key] for r in rows
                if isinstance(r[section].get(key),(int,float))]
    def maximum(section,key):
        v=vals(section,key)
        return max(v) if v else None
    def minimum(section,key):
        v=vals(section,key)
        return min(v) if v else None
    def delta(key):
        v=vals("swap",key)
        return v[-1]-v[0] if len(v)>=2 and v[-1]>=v[0] else None
    used=[r["ram"]["total_bytes"]-r["ram"]["available_bytes"] for r in rows if
          type(r["ram"].get("total_bytes")) is int and type(r["ram"].get("available_bytes")) is int]
    return {"sample_count":len(rows),"sampled_peak_vram_mib":maximum("gpu","used_mib"),
            "sampled_min_free_vram_mib":minimum("gpu","free_mib"),
            "sampled_peak_ram_used_bytes":max(used) if used else None,
            "sampled_min_ram_available_bytes":minimum("ram","available_bytes"),
            "sampled_peak_committed_bytes":maximum("ram","committed_bytes"),
            "sampled_peak_temperature_c":maximum("gpu","temperature_c"),
            "sampled_peak_power_draw_w":maximum("gpu","power_draw_w"),
            "sampled_peak_pages_input_per_second":maximum("ram","pages_input_per_second"),
            "swap_in_pages_delta":delta("swap_in_pages"),"swap_out_pages_delta":delta("swap_out_pages"),
            "major_faults_delta":delta("major_faults")}

def main(argv=None):
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--samples",type=int,default=120,choices=range(1,901),metavar="1..900")
    parser.add_argument("--interval",type=float,default=1,choices=(1,2,5))
    args=parser.parse_args(argv)
    rows=[]; reason=None; start=time.monotonic()
    try:
        for i in range(args.samples):
            row=sample()
            rows.append(row)
            reason=resource_guard(row)
            if reason:
                print("RESOURCE ALERT: "+reason+"; operator stop candidate and verify drain.", file=sys.stderr)
                break
            if i+1<args.samples:
                time.sleep(max(0,args.interval-(time.monotonic()-start-i*args.interval)))
    except KeyboardInterrupt:
        reason="operator-stopped-sampler"
    except Exception as exc:
        reason=type(exc).__name__
    result={"schema_version":1,"system":platform.system(),"elapsed_seconds":round(time.monotonic()-start,3),
            "requested_interval_seconds":args.interval,"status":reason or "complete",
            "metrics":summarize(rows),"note":"Sampling maxima not instantaneous hardware peaks. "
            "Linux/WSL observes its own memory scope, Windows hard-fault rate is not swap. "
            "Monitor cannot cancel inference; operator must verify drain."}
    print(json.dumps(result,indent=2))
    return 0 if reason is None else 1

if __name__=="__main__":
    raise SystemExit(main())

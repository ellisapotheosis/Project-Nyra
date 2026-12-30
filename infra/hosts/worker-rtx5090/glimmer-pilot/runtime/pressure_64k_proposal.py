"""Offline source reconstruction of reported Dec29 live WSL-aware policy.

Not imported by any launcher. No sensor reads, subprocesses, model load,
runtime switch or network. Exact reported thresholds, not live file bytes.
"""
from dataclasses import dataclass
import math
import re

MODEL = "Muse-Glimmer-1.5-30B-Abliterated-INT4-Q4_K"
# The reported 64K run retained the same pinned runtime/model and DirectIO.
ARGS_64K = ("--ctx-size", "65536", "--parallel", "1", "--cache-ram", "1024",
            "--fit", "on", "--fit-target", "2048", "--load-mode", "dio")
REPORTED_64K = {"prompt_tokens": 57800, "request_wall_seconds": 47.049, "prefill_seconds_approx": 43.76,
                "strict_recall_passed": False, "gpu_used_mib": 18088,
                "gpu_free_mib_approx": 6050, "peak_gpu_c_approx": 87}

def integer(value):
    return type(value) is int and value >= 0

def number(value):
    try:
        return type(value) in (int, float) and math.isfinite(value) and value >= 0
    except OverflowError:
        return False

def linux_memory(meminfo, psi):
    """Strict parser: ambiguity or absent/invalid telemetry is a denial."""
    rows = re.findall(r"^MemAvailable:\s+([0-9]+)\s+kB\s*$", meminfo, re.M)
    full = re.findall(r"^full\s+avg10=([0-9]+(?:\.[0-9]+)?)\s", psi, re.M)
    if len(rows) != 1 or len(full) != 1:
        raise ValueError("missing or ambiguous WSL memory telemetry")
    available = int(rows[0]) / 1024
    pressure = float(full[0])
    if not number(available) or not number(pressure) or pressure > 100:
        raise ValueError("invalid WSL memory telemetry")
    return available, pressure

@dataclass(frozen=True)
class Sample:
    windows_available_mib: int
    windows_committed_bytes: int
    windows_commit_limit_bytes: int
    windows_pages_input_per_sec: int
    windows_pages_output_per_sec: int
    wsl_available_mib: float
    wsl_full_avg10: float
    gpu_used_mib: float
    gpu_free_mib: float
    gpu_temp_c: float
    wsl_swap_changed: bool = False

@dataclass(frozen=True)
class Counts:
    input: int = 0
    output: int = 0
    psi: int = 0

def valid(s):
    return (type(s) is Sample and all(integer(v) for v in (
        s.windows_available_mib, s.windows_committed_bytes, s.windows_commit_limit_bytes,
        s.windows_pages_input_per_sec, s.windows_pages_output_per_sec))
        and all(number(v) for v in (s.wsl_available_mib, s.wsl_full_avg10,
             s.gpu_used_mib, s.gpu_free_mib, s.gpu_temp_c))
        and s.wsl_full_avg10 <= 100 and s.windows_commit_limit_bytes > 0
        and s.windows_committed_bytes <= s.windows_commit_limit_bytes
        and type(s.wsl_swap_changed) is bool)

def memory_reasons(s, *, initial):
    if not valid(s) or type(initial) is not bool:
        return ("invalid_telemetry",)
    reasons=[]
    if s.windows_available_mib < 1024: reasons.append("windows_emergency_ram")
    if s.windows_commit_limit_bytes-s.windows_committed_bytes < 4*2**30: reasons.append("windows_commit_headroom")
    if s.wsl_available_mib < (4096 if initial else 2048): reasons.append("wsl_available_ram")
    if initial and s.wsl_full_avg10 >= 5: reasons.append("wsl_initial_full_psi")
    return tuple(reasons)

def initial_reasons(s):
    if not valid(s): return ("invalid_telemetry",)
    reasons=list(memory_reasons(s, initial=True))
    if s.windows_pages_output_per_sec > 0: reasons.append("windows_page_output")
    if s.windows_available_mib < 2048 and s.windows_pages_input_per_sec > 2500: reasons.append("windows_pressure_page_input")
    if s.gpu_used_mib > 512 or s.gpu_free_mib < 23000: reasons.append("gpu_not_free")
    if s.gpu_temp_c >= 90: reasons.append("thermal_stop")
    return tuple(reasons)

def pressure_counts(previous, s):
    if (not valid(s) or type(previous) is not Counts
            or not all(integer(v) for v in (previous.input,previous.output,previous.psi))):
        raise ValueError("invalid pressure sample/counts")
    return Counts(previous.input+1 if s.windows_available_mib < 2048 and s.windows_pages_input_per_sec > 2500 else 0,
                  previous.output+1 if s.windows_pages_output_per_sec > 0 else 0,
                  previous.psi+1 if s.wsl_full_avg10 >= 5 else 0)

def runtime_reasons(s, counts):
    if (not valid(s) or type(counts) is not Counts
            or not all(integer(v) for v in (counts.input,counts.output,counts.psi))):
        return ("invalid_telemetry",)
    reasons=list(memory_reasons(s, initial=False))
    if counts.input >= 3: reasons.append("sustained_pressure_page_input")
    if counts.output >= 2: reasons.append("sustained_page_output")
    if counts.psi >= 3: reasons.append("sustained_wsl_full_psi")
    if s.wsl_swap_changed: reasons.append("wsl_swap_change")
    if s.gpu_free_mib < 2048: reasons.append("gpu_headroom")
    if s.gpu_temp_c >= 90: reasons.append("thermal_stop")
    return tuple(reasons)

def switch_candidate(*, context, explicit_owner, all_requests_drained,
                     exact_previous_stop_verified, creative_lease_absent,
                     gpu_recovery_verified, cooling_confirmed, sample):
    """Pure admission plan, not a launcher, API or scheduler.

    Only same exact approved Glimmer model, context preset switch. No auto
    fallback or new model ID. Conditions come from external trusted owner
    proofs, never request fields; this function does not authenticate them.
    """
    gates=(explicit_owner,all_requests_drained,exact_previous_stop_verified,
           creative_lease_absent,gpu_recovery_verified,cooling_confirmed)
    if any(gate is not True for gate in gates) or initial_reasons(sample):
        raise ValueError("switch blocked: owner, drain, recovery and resource proofs required")
    if type(context) is not int or context not in (8192,65536):
        raise ValueError("context preset not reviewed")
    # Only 8K and 64K have reported actual operation evidence. Return a plan
    # only. Never auto-publish readiness or claim 64K strict recall from it.
    return {"model": MODEL, "context":context, "cache_ram_mib":1024 if context==65536 else None,
            "parallel":1, "fit_target_mib":2048, "load_mode":"dio",
            "status":"plan_only_manual_activation_required"}

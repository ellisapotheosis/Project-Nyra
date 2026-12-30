"""Proposed offline-only admission policy; NOT imported by any live launcher.

The existing guard remains authoritative until a separately verified request
admission gate, serialized GPU lease, owner rearm and rollback are implemented.
A pause is a real denial of NEW requests, not permission to ignore pressure.
"""
from dataclasses import dataclass, replace
import math

@dataclass(frozen=True)
class Sample:
    windows_available_mib: int
    committed_bytes: int
    commit_limit_bytes: int
    pages_input_per_sec: int
    pages_output_per_sec: int
    wsl_swap_changed: bool
    wsl_psi_some_avg10: float
    wsl_psi_full_avg10: float
    gpu_used_mib: int
    gpu_free_mib: int
    gpu_temp_c: float
    creative_active: bool

@dataclass(frozen=True)
class State:
    stable_samples: int = 0
    pageout_streak: int = 0
    psi_streak: int = 0
    admission_latched: bool = True
    stopped: bool = False

@dataclass(frozen=True)
class Decision:
    action: str  # ALLOW, WAIT (not resident), PAUSE_ADMISSION, STOP
    reasons: tuple[str, ...]
    state: State

def valid_sample(s):
    if type(s) is not Sample:return False
    integral=(s.windows_available_mib,s.committed_bytes,s.commit_limit_bytes,s.pages_input_per_sec,s.pages_output_per_sec,s.gpu_used_mib,s.gpu_free_mib)
    numeric=(s.wsl_psi_some_avg10,s.wsl_psi_full_avg10,s.gpu_temp_c)
    return (all(type(x) is int and x>=0 for x in integral)
            and all(type(x) in (int,float) and math.isfinite(x) and x>=0 for x in numeric)
            and type(s.wsl_swap_changed) is bool and type(s.creative_active) is bool
            and s.commit_limit_bytes>0 and s.committed_bytes<=s.commit_limit_bytes)

def valid_state(state):
    return (type(state) is State and all(type(x) is int and x>=0 for x in (state.stable_samples,state.pageout_streak,state.psi_streak))
            and type(state.admission_latched) is bool and type(state.stopped) is bool)

def assess(sample, state, *, resident, owner_rearm=False):
    """Pure decision. Caller must use trusted current counters and actual task lease.

    On a verified pause, reject new requests before any backend connection;
    an already-running turn may complete only while hard pressure stays below
    limits. A STOP requests scoped graceful termination, not restart. No fallback.
    """
    # A previously latched hard STOP remains terminal even if telemetry
    # is invalid after the model unloads. Only explicit manual recovery
    # may create a new generation.
    if valid_state(state) and state.stopped:
        return Decision("WAIT" if resident is False else "STOP",("manual_recovery_required",),state)
    # Unknown residency is treated as potentially resident.
    if type(resident) is not bool or type(owner_rearm) is not bool or not valid_state(state) or not valid_sample(sample):
        return Decision("STOP" if resident is not False else "WAIT",("metrics_or_authority_invalid",),State(stopped=resident is not False))
    s=sample
    commit=s.committed_bytes/s.commit_limit_bytes
    # Candidate tightened thermal cutoff; owner review required before use.
    hard=[]
    if s.windows_available_mib<6144:hard.append("available_ram_below_6144_mib")
    if commit>=0.90:hard.append("commit_at_least_90_percent")
    if s.wsl_swap_changed:hard.append("wsl_swap_changed")
    if s.gpu_free_mib<2048:hard.append("gpu_headroom_below_2048_mib")
    if s.gpu_temp_c>=85:hard.append("candidate_thermal_cutoff_85c")
    if s.creative_active:hard.append("creative_reservation_active")
    # Preserve existing conservative two-sample page-out cutoff. PSI candidate
    # thresholds are proposed, not measured/reviewed live thresholds.
    pageout=state.pageout_streak+1 if s.pages_output_per_sec>0 else 0
    psi=state.psi_streak+1 if s.wsl_psi_some_avg10>=1.0 or s.wsl_psi_full_avg10>=0.1 else 0
    if pageout>=2:hard.append("sustained_page_output")
    if psi>=2:hard.append("sustained_wsl_memory_stall")
    if hard:
        return Decision("STOP" if resident else "WAIT",tuple(hard),State(0,pageout,psi,True,resident))
    pause=[]
    if s.pages_input_per_sec>2500:pause.append("hard_read_activity_not_proven_ram_exhaustion")
    if pageout:pause.append("page_output_observed")
    if psi:pause.append("wsl_memory_stall_observed")
    if s.windows_available_mib<8192:pause.append("startup_ram_reserve_below_8192_mib")
    if commit>=0.80:pause.append("commit_reserve_below_20_percent")
    if not resident and (s.gpu_used_mib>512 or s.gpu_free_mib<23000):pause.append("gpu_not_free_for_single_model")
    if pause:
        return Decision("PAUSE_ADMISSION" if resident else "WAIT",tuple(pause),State(0,pageout,psi,True,False))
    stable=min(state.stable_samples+1,4)
    if state.admission_latched and (stable<4 or not owner_rearm):
        return Decision("PAUSE_ADMISSION" if resident else "WAIT",("four_stable_samples_and_owner_rearm_required",),State(stable,0,0,True,False))
    return Decision("ALLOW",("stable_and_authorized",),State(stable,0,0,False,False))

"""Offline-only scorecard for sanitized timings, never sends audio or text.

Use same synthetic phrase and pinned model/settings on each qualified host.
This tool neither performs inference nor claims a timing is measured.
"""
import math
from statistics import median

FIELDS={"place","warm","audio_seconds","stt_seconds","llm_ttft_seconds",
        "llm_total_seconds","tts_first_audio_seconds","tts_total_seconds",
        "record_stop_to_first_playable_seconds","stt_exact","private_egress_verified",
        "pressure_safe","gpu_owner_unchanged","backend_receipt_verified"}
PLACES={"oracle_cpu","worker_cpu","worker_gpu_isolated"}
TIMES={"audio_seconds","stt_seconds","llm_ttft_seconds","llm_total_seconds",
       "tts_first_audio_seconds","tts_total_seconds","record_stop_to_first_playable_seconds"}
CHECKS={"warm","stt_exact","private_egress_verified","pressure_safe",
        "gpu_owner_unchanged","backend_receipt_verified"}

def finite(value):
    try:return type(value) in (int,float) and math.isfinite(value) and value>0
    except OverflowError:return False

def summarize(rows):
    """Gate actual submitted timing samples; require >=3 warm + 1 cold per lane.

    Time-to-first-playable is end-to-end client instrumentation, not inferred
    from audio synthesis time or HTTP headers. Return no prompt, audio or keys.
    Invalid or safety-failing samples are denied and not quietly averaged.
    """
    if type(rows) is not list or not rows:
        raise ValueError("no measurements")
    groups={}
    for row in rows:
        if type(row) is not dict or set(row)!=FIELDS or type(row["place"]) is not str or row["place"] not in PLACES:
            raise ValueError("invalid measurement schema")
        if any(type(row[k]) is not bool for k in CHECKS) or any(not finite(row[k]) for k in TIMES):
            raise ValueError("invalid timing or verification")
        if row["llm_ttft_seconds"]>row["llm_total_seconds"] or row["tts_first_audio_seconds"]>row["tts_total_seconds"]:
            raise ValueError("inconsistent component timings")
        if not all(row[k] for k in CHECKS-{"warm"}):
            raise ValueError("quality, privacy, resource, ownership or receipt gate failed")
        groups.setdefault((row["place"],row["warm"]),[]).append(row)
    report={}
    for place in sorted({p for p,_ in groups}):
        warm=groups.get((place,True),[])
        cold=groups.get((place,False),[])
        if len(warm)<3 or not cold:raise ValueError("need at least three warm and one cold sample per place")
        report[place]={"warm_samples":len(warm),"cold_samples":len(cold),
                       "warm_median_first_playable_seconds":median(r["record_stop_to_first_playable_seconds"] for r in warm),
                       "warm_median_stt_seconds":median(r["stt_seconds"] for r in warm),
                       "warm_median_tts_first_audio_seconds":median(r["tts_first_audio_seconds"] for r in warm),
                       "warm_median_tts_total_seconds":median(r["tts_total_seconds"] for r in warm),
                       "cold_first_playable_seconds":[r["record_stop_to_first_playable_seconds"] for r in cold]}
    return report

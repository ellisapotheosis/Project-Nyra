import unittest
from voice_latency_scorecard import summarize
ROW=dict(place="oracle_cpu",warm=True,audio_seconds=3,stt_seconds=1,
         llm_ttft_seconds=2,llm_total_seconds=4,tts_first_audio_seconds=1,
         tts_total_seconds=3,record_stop_to_first_playable_seconds=6,
         stt_exact=True,private_egress_verified=True,pressure_safe=True,
         gpu_owner_unchanged=True,backend_receipt_verified=True)

def samples(**kw):
    return [{**ROW,**kw,"warm":False}]+[{**ROW,**kw,"warm":True,"record_stop_to_first_playable_seconds":v} for v in (5,6,7)]

class VoiceTests(unittest.TestCase):
    def test_medians_separated_by_host(self):
        result=summarize(samples()+samples(place="worker_cpu"))
        self.assertEqual(result["oracle_cpu"]["warm_median_first_playable_seconds"],6)
        self.assertEqual(result["worker_cpu"]["warm_samples"],3)
    def test_no_fake_incomplete_stats(self):
        for rows in ([],samples()[:2],[ROW]*3):
            with self.assertRaises(ValueError):summarize(rows)
    def test_all_quality_privacy_ownership_gates(self):
        for key in ("stt_exact","private_egress_verified","pressure_safe","gpu_owner_unchanged","backend_receipt_verified"):
            with self.assertRaises(ValueError):summarize(samples(**{key:False}))
    def test_reject_invalid_timing_and_raw_text(self):
        for kw in ({"stt_seconds":float("nan")},{"tts_total_seconds":.5},
                   {"place":"external_cloud"},{"prompt":"private"}):
            with self.assertRaises(ValueError):summarize(samples(**kw))

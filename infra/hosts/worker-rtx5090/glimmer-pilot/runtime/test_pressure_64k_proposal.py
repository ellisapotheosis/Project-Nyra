import unittest
from dataclasses import replace
from pressure_64k_proposal import *

S = Sample(18000,65*2**30,155*2**30,0,0,10000,0,0,24137,45)
class PressureTests(unittest.TestCase):
    def test_linux_parser(self):
        self.assertEqual(linux_memory("MemAvailable: 4194304 kB\n","some avg10=7.0 avg60=0\nfull avg10=1.5 avg60=0\n"),(4096,1.5))
        for m,p in [("","full avg10=1.0 avg60=0"),("MemAvailable: 0 kB","full avg10=101 avg60=0"),("MemAvailable: 1 kB\nMemAvailable: 2 kB","full avg10=0 avg60=0")]:
            with self.assertRaises(ValueError):linux_memory(m,p)
    def test_high_reads_with_headroom_allowed_by_reported_policy(self):
        s=replace(S,windows_pages_input_per_sec=13040)
        self.assertEqual(initial_reasons(s),())
        self.assertEqual(pressure_counts(Counts(),s),Counts())
    def test_separate_windows_wsl_commit_thresholds(self):
        self.assertIn("windows_emergency_ram",initial_reasons(replace(S,windows_available_mib=1023)))
        self.assertIn("windows_commit_headroom",initial_reasons(replace(S,windows_committed_bytes=152*2**30)))
        self.assertIn("wsl_available_ram",initial_reasons(replace(S,wsl_available_mib=4095)))
        self.assertNotIn("wsl_available_ram",runtime_reasons(replace(S,wsl_available_mib=4095),Counts()))
        self.assertIn("wsl_available_ram",runtime_reasons(replace(S,wsl_available_mib=2047),Counts()))
    def test_input_streak_requires_low_windows_availability(self):
        s=replace(S,windows_available_mib=1500,windows_pages_input_per_sec=3000)
        c=Counts()
        for i in range(1,4):
            c=pressure_counts(c,s);self.assertEqual(c.input,i)
            self.assertEqual("sustained_pressure_page_input" in runtime_reasons(s,c),i==3)
        self.assertEqual(pressure_counts(c,S),Counts())
    def test_page_output_and_psi_streaks(self):
        s=replace(S,windows_pages_output_per_sec=1,wsl_full_avg10=5)
        self.assertIn("windows_page_output",initial_reasons(s));self.assertIn("wsl_initial_full_psi",initial_reasons(s))
        one=pressure_counts(Counts(),s);two=pressure_counts(one,s);three=pressure_counts(two,s)
        self.assertNotIn("sustained_page_output",runtime_reasons(s,one))
        self.assertIn("sustained_page_output",runtime_reasons(s,two))
        self.assertNotIn("sustained_wsl_full_psi",runtime_reasons(s,two))
        self.assertIn("sustained_wsl_full_psi",runtime_reasons(s,three))
    def test_gpu_temperature_swap(self):
        for s,reason in [(replace(S,gpu_temp_c=90),"thermal_stop"),(replace(S,gpu_free_mib=2047),"gpu_headroom"),(replace(S,wsl_swap_changed=True),"wsl_swap_change")]:
            self.assertIn(reason,runtime_reasons(s,Counts()))
        self.assertIn("gpu_not_free",initial_reasons(replace(S,gpu_used_mib=513)))
    def test_invalid_telemetry_fails_closed(self):
        for s in [None,replace(S,wsl_full_avg10=float('nan')),replace(S,windows_available_mib=True),replace(S,wsl_full_avg10=101)]:
            self.assertEqual(initial_reasons(s),("invalid_telemetry",));self.assertEqual(runtime_reasons(s,Counts()),("invalid_telemetry",))
            with self.assertRaises(ValueError):pressure_counts(Counts(),s)
    def test_switch_requires_all_independent_owner_gates(self):
        args=dict(context=65536,explicit_owner=True,all_requests_drained=True,
                  exact_previous_stop_verified=True,creative_lease_absent=True,
                  gpu_recovery_verified=True,cooling_confirmed=True,sample=S)
        self.assertEqual(switch_candidate(**args)["status"],"plan_only_manual_activation_required")
        for key in ("explicit_owner","all_requests_drained","exact_previous_stop_verified","creative_lease_absent","gpu_recovery_verified","cooling_confirmed"):
            with self.assertRaises(ValueError):switch_candidate(**{**args,key:False})
        for bad in (32768,131072,True,0):
            with self.assertRaises(ValueError):switch_candidate(**{**args,"context":bad})
        with self.assertRaises(ValueError):switch_candidate(**{**args,"sample":replace(S,gpu_temp_c=90)})
    def test_evidence_is_not_recall_success(self):
        self.assertFalse(REPORTED_64K["strict_recall_passed"])
        self.assertEqual(REPORTED_64K["prompt_tokens"],57800)

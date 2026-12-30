import unittest
from dataclasses import replace
from resource_guard_policy_proposal import Sample,State,assess
GOOD=Sample(18000,65_000_000_000,155_000_000_000,0,0,False,0.0,0.0,17336,6802,45.0,False)
RUNNING=State(stable_samples=4,admission_latched=False)
START=replace(GOOD,gpu_used_mib=0,gpu_free_mib=24137)
class GuardProposalTests(unittest.TestCase):
    def test_three_high_page_inputs_pause_not_false_unload(self):
        state=RUNNING
        for n in (12177,12598,13040):
            d=assess(replace(GOOD,pages_input_per_sec=n),state,resident=True)
            self.assertEqual(d.action,"PAUSE_ADMISSION")
            self.assertIn("hard_read_activity_not_proven_ram_exhaustion",d.reasons)
            self.assertFalse(d.state.stopped)
            state=d.state
    def test_high_read_start_never_loads(self):
        d=assess(replace(START,pages_input_per_sec=13040),State(),resident=False,owner_rearm=True)
        self.assertEqual(d.action,"WAIT")
    def test_latched_pause_needs_four_samples_and_owner(self):
        state=assess(replace(GOOD,pages_input_per_sec=50000),RUNNING,resident=True).state
        for i in range(4):
            d=assess(GOOD,state,resident=True,owner_rearm=False)
            self.assertEqual(d.action,"PAUSE_ADMISSION")
            state=d.state
        self.assertEqual(assess(GOOD,state,resident=True,owner_rearm=True).action,"ALLOW")
    def test_startup_requires_stable_and_explicit_rearm(self):
        state=State()
        for i in range(3):
            d=assess(START,state,resident=False,owner_rearm=True)
            self.assertEqual(d.action,"WAIT");state=d.state
        self.assertEqual(assess(START,state,resident=False,owner_rearm=True).action,"ALLOW")
        self.assertEqual(assess(replace(START,gpu_used_mib=800),state,resident=False,owner_rearm=True).action,"WAIT")
    def test_pageout_first_pauses_second_stops(self):
        s=replace(GOOD,pages_output_per_sec=1)
        one=assess(s,RUNNING,resident=True)
        self.assertEqual(one.action,"PAUSE_ADMISSION")
        two=assess(s,one.state,resident=True)
        self.assertEqual(two.action,"STOP")
        self.assertEqual(assess(GOOD,two.state,resident=False,owner_rearm=True).action,"WAIT")
    def test_actual_pressure_fails_closed_even_with_high_read(self):
        for bad in (replace(GOOD,windows_available_mib=6143),replace(GOOD,wsl_swap_changed=True),replace(GOOD,gpu_temp_c=85),replace(GOOD,gpu_free_mib=2047),replace(GOOD,committed_bytes=140_000_000_000),replace(GOOD,creative_active=True)):
            with self.subTest(bad=bad):
                d=assess(replace(bad,pages_input_per_sec=90000),RUNNING,resident=True)
                self.assertEqual(d.action,"STOP")
    def test_sustained_psi_stall_fails_closed(self):
        s=replace(GOOD,wsl_psi_full_avg10=.2)
        one=assess(s,RUNNING,resident=True)
        self.assertEqual(one.action,"PAUSE_ADMISSION")
        self.assertEqual(assess(s,one.state,resident=True).action,"STOP")
    def test_near_pressure_requires_pause_even_without_input(self):
        for s in (replace(GOOD,windows_available_mib=7000),replace(GOOD,committed_bytes=130_000_000_000)):
            self.assertEqual(assess(s,RUNNING,resident=True).action,"PAUSE_ADMISSION")
    def test_invalid_or_missing_counters_denied(self):
        for s in (None,replace(GOOD,windows_available_mib=True),replace(GOOD,gpu_temp_c=float("nan")),replace(GOOD,commit_limit_bytes=0)):
            self.assertEqual(assess(s,RUNNING,resident=True).action,"STOP")
            self.assertEqual(assess(s,State(),resident=False).action,"WAIT")
    def test_terminal_stop_survives_invalid_samples_after_unload(self):
        stopped=assess(replace(GOOD,gpu_temp_c=85),RUNNING,resident=True).state
        bad=assess(None,stopped,resident=False,owner_rearm=True)
        self.assertEqual(bad.action,"WAIT")
        self.assertTrue(bad.state.stopped)
        state=bad.state
        for _ in range(5):
            d=assess(START,state,resident=False,owner_rearm=True)
            self.assertEqual(d.action,"WAIT")
            self.assertTrue(d.state.stopped)
            state=d.state
if __name__=="__main__":unittest.main()

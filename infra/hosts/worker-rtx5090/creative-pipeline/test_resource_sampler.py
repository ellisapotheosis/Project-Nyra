import unittest
from resource_sampler import summarize, parse_gpu_sample, parse_vmstat, resource_guard

class SamplerTests(unittest.TestCase):
    def test_metrics_use_real_sample_peak_not_sum(self):
        rows=[{"gpu":{"used_mib":1200,"free_mib":10000,"temperature_c":60,"power_draw_w":40},
               "ram":{"total_bytes":100,"available_bytes":70,"committed_bytes":30,"commit_limit_bytes":100},
               "swap":{"swap_in_pages":3,"swap_out_pages":2}},
              {"gpu":{"used_mib":4400,"free_mib":8000,"temperature_c":74,"power_draw_w":90},
               "ram":{"total_bytes":100,"available_bytes":20,"committed_bytes":80,"commit_limit_bytes":100},
               "swap":{"swap_in_pages":10,"swap_out_pages":4}}]
        out=summarize(rows)
        self.assertEqual(out["sampled_peak_vram_mib"],4400)
        self.assertEqual(out["sampled_peak_ram_used_bytes"],80)
        self.assertEqual(out["swap_in_pages_delta"],7)
        self.assertEqual(out["sampled_peak_temperature_c"],74)
        self.assertEqual(out["sample_count"],2)

    def test_reject_missing_or_malformed_gpu(self):
        with self.assertRaises(ValueError): parse_gpu_sample("123, 456")
        row=parse_gpu_sample("1000, 23576, 24576, 55, N/A, 175")
        self.assertIsNone(row["power_draw_w"])

    def test_guard_blocks_insufficient_headroom(self):
        row={"gpu":{"free_mib":1500},"ram":{"available_bytes":16*2**30,
             "committed_bytes":10*2**30,"commit_limit_bytes":60*2**30}}
        self.assertEqual(resource_guard(row),"low-vram")
        row["gpu"]["free_mib"]=3000
        self.assertIsNone(resource_guard(row))
        row["ram"]["available_bytes"]=None
        self.assertEqual(resource_guard(row),"missing-budget")
        self.assertEqual(parse_vmstat("pswpin 42\npswpout 77\npgmajfault 123\n")["swap_in_pages"],42)

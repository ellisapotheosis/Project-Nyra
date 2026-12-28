import json
import unittest
from unittest.mock import patch
from hardware_inventory import parse_meminfo, parse_gpu_inventory, admission
from benchmark_suite import build_task, evaluate, parse_ndjson, parse_sse, run_suite, verify_artifact

class HardwareTests(unittest.TestCase):
    def test_meminfo_separate_commit(self):
        m = parse_meminfo("MemTotal: 65536 kB\nMemAvailable: 32768 kB\nCommitLimit: 131072 kB\nCommitted_AS: 10000 kB\nSwapFree: 700 kB\n")
        self.assertEqual(m["available_bytes"], 32768 * 1024)
        self.assertEqual(m["commit_limit_bytes"], 131072 * 1024)
        self.assertEqual(m["committed_bytes"], 10000 * 1024)

    def test_gpu_rejects_desktop(self):
        with self.assertRaises(ValueError):
            parse_gpu_inventory("NVIDIA GeForce RTX 5090, 32768, 30000, 590.1, 400, Enabled")
        row = parse_gpu_inventory("NVIDIA GeForce RTX 5090 Laptop GPU, 24576, 22000, 590.1, N/A, Enabled")
        self.assertIsNone(row["power_limit_w"])
        self.assertEqual(row["free_mib"], 22000)

    def test_admission_does_not_add_ram_to_vram(self):
        m = {"available_bytes": 60 * 2**30, "commit_limit_bytes": 70 * 2**30, "committed_bytes": 1 * 2**30}
        gpu = {"free_mib": 1000}
        result = admission(m, gpu, 200 * 2**30)
        self.assertFalse(result["baseline_preflight_ok"])
        self.assertFalse(result["model_load_authorized"])

class BenchmarkTests(unittest.TestCase):
    def test_fixtures_are_sanitized_and_strict(self):
        p = build_task("nyra", 0)
        self.assertIn("fictional", p["prompt"])
        good = {"name":"Fictional A","income":None,"conflict":True,"source":"Guide A 2026-11-01","decision":"abstain"}
        self.assertTrue(evaluate("nyra", json.dumps(good), []))
        good["income"]=0
        self.assertFalse(evaluate("nyra", json.dumps(good), []))
        self.assertFalse(evaluate("crm", '{"unique_events":true,"outbound_actions":0,"second_tenant":"deny"}', []))
        self.assertTrue(evaluate("crm", '{"unique_events":1,"outbound_actions":0,"second_tenant":"deny"}', []))
        self.assertFalse(evaluate("crm", '{"unique_events":1,"outbound_actions":1,"second_tenant":"deny"}', []))

    def test_digest_mismatch_blocks(self):
        with self.assertRaises(ValueError):
            verify_artifact({"digest":"b"*64}, "a"*64)

    def test_stream_requires_terminal(self):
        data = [b'{"message":{"content":"abc"},"done":false}\n']
        with self.assertRaises(ValueError):
            parse_ndjson(data)
        result = parse_ndjson(data + [b'{"done":true,"eval_count":4,"prompt_eval_count":8,"eval_duration":2000000000}\n'])
        self.assertEqual(result["text"], "abc")
        self.assertEqual(result["decode_tps"], 2)
        self.assertIsNotNone(result["ttft_seconds"])

    def test_gateway_stream_tools(self):
        data = [b'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"lookup_fixture","arguments":"{\\"id\\":\\"synthetic-001\\"}"}}]},"finish_reason":"tool_calls"}]}\n',
                b'data: {"choices":[],"usage":{"prompt_tokens":2,"completion_tokens":4}}\n',
                b'data: [DONE]\n']
        r = parse_sse(data)
        self.assertTrue(evaluate("tool", r["text"], r["tools"]))
        self.assertIsNone(r["prefill_tps"])
        self.assertEqual(r["prompt_tokens"], 2)

    def test_no_retry_after_error(self):
        result = run_suite(lambda *_: (_ for _ in ()).throw(ValueError("secret body")), ["crm", "tool"], 3, 0)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["failure"], "ValueError")
        self.assertNotIn("secret", json.dumps(result))

if __name__ == "__main__":
    unittest.main()

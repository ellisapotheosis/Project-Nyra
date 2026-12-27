import unittest
import benchmark_ollama as bench

MODEL = "qwen3.8:27b-q4_K_M"
LOCAL = {"models":[{"name":MODEL,"size":18_000_000_000}]}

class BenchTests(unittest.TestCase):
    def test_refuses_external_or_missing_model(self):
        for model in ["https://other.example", "qwen:cloud", "unknown:latest"]:
            with self.assertRaises(ValueError):
                bench.select_local_model(model, LOCAL, {"models":[]})

    def test_refuses_cloud_metadata_and_other_running_model(self):
        with self.assertRaises(ValueError):
            bench.select_local_model(MODEL, {"models":[{"name":MODEL,"size":1,"remote_model":"external"}]}, {"models":[]})
        with self.assertRaises(ValueError):
            bench.select_local_model(MODEL, LOCAL, {"models":[{"name":"other:latest"}]})
        self.assertEqual(bench.select_local_model(MODEL, LOCAL, {"models":[]})["size"], 18_000_000_000)

    def test_results_distinguish_correctness_from_timings(self):
        result=bench.summarize("arithmetic", {"done": True,"message":{"content":"{\"total\":42}"},"eval_count":10,"eval_duration":500_000_000}, 1.0)
        self.assertTrue(result["passed"])
        self.assertEqual(result["generation_tps"],20.0)
        self.assertNotIn("content",result)
        self.assertFalse(bench.summarize("arithmetic", {"done":True,"message":{"content":"{\"total\":43}"}},.1)["passed"])

    def test_does_not_execute_mock_tools(self):
        legal={"done":True,"message":{"tool_calls":[{"function":{"name":"lookup_fixture","arguments":{"id":"synthetic-001"}}}]}}
        self.assertTrue(bench.summarize("tool",legal,.2)["passed"])
        legal["message"]["tool_calls"][0]["function"]["name"]="shell"
        self.assertFalse(bench.summarize("tool",legal,.2)["passed"])

    def test_api_request_paths_and_payloads_are_allowlisted(self):
        for path in ['/api/pull','/api/delete','https://example.invalid']:
            with self.assertRaises(ValueError):
                bench.api(path)
        self.assertEqual(bench.BASE, "http://127.0.0.1:21434")
        self.assertEqual(bench.payload(MODEL,"arithmetic",8192)["options"]["num_ctx"],8192)
        with self.assertRaises(ValueError):
            bench.payload(MODEL,"arithmetic",99999)

if __name__ == "__main__":
    unittest.main()

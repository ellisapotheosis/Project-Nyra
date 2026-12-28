"""Static contract for the inactive, independent private inference candidate."""
import json
import unittest
from pathlib import Path
import yaml

HOST = Path(__file__).resolve().parents[1]


class PrivateContractTests(unittest.TestCase):
    def test_isolated_and_inactive(self):
        compose = yaml.safe_load((HOST / 'docker-compose.private-pilot.yml').read_text())
        self.assertEqual(compose['name'], 'nyra-private-worker-pilot')
        self.assertEqual(set(compose['services']), {'private-ollama', 'private-gateway'})
        self.assertEqual(compose['networks'], {'private-pilot': {'internal': True, 'enable_ipv6': False}})
        for service in compose['services'].values():
            self.assertEqual(service['profiles'], ['private-pilot'])
            self.assertEqual(service['networks'], ['private-pilot'])
            self.assertEqual(service['pull_policy'], 'never')
            self.assertEqual(service['restart'], 'no')
            self.assertIn('@sha256:', service['image'])
            self.assertEqual(service['dns'], ['127.0.0.1'])
            self.assertNotIn('env_file', service)
            self.assertNotIn('privileged', service)
        ollama, gateway = (compose['services'][k] for k in ('private-ollama', 'private-gateway'))
        self.assertNotIn('ports', ollama)
        self.assertEqual(ollama['mem_limit'], '40g')
        self.assertEqual(ollama['environment']['OLLAMA_NO_CLOUD'], '1')
        self.assertEqual(ollama['environment']['OLLAMA_MAX_LOADED_MODELS'], '1')
        self.assertEqual(ollama['environment']['OLLAMA_NUM_PARALLEL'], '1')
        self.assertEqual(gateway['ports'], ['127.0.0.1:14002:4000'])
        self.assertEqual(set(gateway['environment']), {'LITELLM_MASTER_KEY', 'NYRA_PRIVATE_MODEL', 'LITELLM_TELEMETRY'})
        self.assertEqual(set(compose['volumes']), {'private-models'})

    def test_exact_local_route_and_no_fallback(self):
        cfg = json.loads((HOST / 'private-pilot' / 'litellm.json').read_text())
        self.assertEqual(cfg['model_list'], [{'model_name':'nyra-private-pilot','litellm_params':{'model':'os.environ/NYRA_PRIVATE_MODEL','api_base':'http://private-ollama:11434/v1','api_key':'local-only-unused'}}])
        self.assertEqual(cfg['mcp_servers'], {})
        self.assertFalse(cfg['general_settings']['allow_client_side_credentials'])
        self.assertFalse(cfg['general_settings']['store_prompts_in_spend_logs'])
        self.assertFalse(cfg['litellm_settings']['telemetry'])
        self.assertTrue(cfg['litellm_settings']['turn_off_message_logging'])
        self.assertEqual(cfg['router_settings'], {'num_retries':0,'fallbacks':[],'context_window_fallbacks':[],'content_policy_fallbacks':[],'default_fallbacks':[]})

if __name__ == '__main__':
    unittest.main()

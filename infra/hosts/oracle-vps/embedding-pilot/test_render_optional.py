import copy
import unittest
from render_optional import ALIAS, BASE_MODELS, extend_config

class Contract(unittest.TestCase):
    def base(self):
        return {'general_settings': {'store_model_in_db': False, 'allow_client_side_credentials': False},
                'router_settings': {'num_retries': 0, 'fallbacks': []},
                'litellm_settings': {'callbacks': ['free_policy.proxy_handler_instance', 'horde_policy.proxy_handler_instance']},
                'model_list': [{'model_name': n} for n in sorted(BASE_MODELS)]}
    def test_exact_append_preserves_others(self):
        base=self.base(); fixed=extend_config(base)
        self.assertEqual(fixed['model_list'][:-1], base['model_list'])
        self.assertEqual(fixed['litellm_settings'],base['litellm_settings'])
        self.assertEqual(fixed['general_settings'],base['general_settings'])
        self.assertEqual(fixed['router_settings'],base['router_settings'])
        entry=fixed['model_list'][-1]
        self.assertEqual(entry['model_name'],ALIAS)
        self.assertEqual(entry['litellm_params']['api_key'],'os.environ/NYRA_EMBEDDING_RELAY_KEY')
        self.assertEqual(entry['litellm_params']['max_retries'],0)
        self.assertEqual(entry['model_info']['output_vector_size'],768)
        self.assertEqual(len(base['model_list']),5)
    def test_unsafe_base_refused(self):
        for change in ('fallback','retry','wildcard','extra','duplicate','dynamic','caller','context_window_fallbacks','content_policy_fallbacks'):
            base=self.base()
            if change=='fallback':base['router_settings']['fallbacks']=[{'any':'paid'}]
            elif change=='retry':base['router_settings']['num_retries']=2
            elif change=='wildcard':base['model_list'][0]['model_name']='*'
            elif change=='extra':base['model_list'].append({'model_name':'extra'})
            elif change=='duplicate':base['model_list'][0]=copy.deepcopy(base['model_list'][1])
            elif change=='dynamic':base['general_settings']['store_model_in_db']=True
            elif change=='caller':base['general_settings']['allow_client_side_credentials']=True
            else:base['router_settings'][change]=['paid']
            with self.subTest(change=change),self.assertRaises(ValueError):extend_config(base)

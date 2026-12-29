"""Pure, opt-in extension for the already-validated local DEV routing config.
No environment reads, credentials, I/O, deployment or inference. Caller owns
review of the base configuration and actual key/egress/role enforcement.
"""
from copy import deepcopy

ALIAS = 'nyra-embed-bge-mean-int8-v1'
BASE_MODELS = {'nyra-local', 'local-glimmer', 'nyra-voice-tts', 'nyra-free', 'nyra-free-horde'}

def extend_config(base):
    if type(base) is not dict:
        raise ValueError('Expected reviewed combined DEV configuration')
    general, routing, models = (base.get('general_settings'), base.get('router_settings'), base.get('model_list'))
    if type(general) is not dict or general.get('store_model_in_db') is not False or general.get('allow_client_side_credentials') is not False:
        raise ValueError('Dynamic or caller-supplied provider configuration is forbidden')
    if type(routing) is not dict or type(routing.get('num_retries')) is not int or routing['num_retries'] != 0 or routing.get('fallbacks') != [] or routing.get('context_window_fallbacks') or routing.get('content_policy_fallbacks'):
        raise ValueError('Expected no retries or fallback')
    if type(models) is not list or any(type(x) is not dict or type(x.get('model_name')) is not str for x in models):
        raise ValueError('Invalid model catalog')
    names = [x['model_name'] for x in models]
    if len(names) != len(BASE_MODELS) or set(names) != BASE_MODELS:
        raise ValueError('Expected exact qualified existing private DEV catalog')
    result = deepcopy(base)
    result['model_list'].append({
        'model_name': ALIAS,
        'litellm_params': {'model': 'openai/' + ALIAS, 'api_base': 'http://oracle-embedding-relay:18081/v1',
                           'api_key': 'os.environ/NYRA_EMBEDDING_RELAY_KEY', 'timeout': 15, 'max_retries': 0},
        'model_info': {'mode': 'embedding', 'input_cost_per_token': 0, 'output_cost_per_token': 0, 'output_vector_size': 768},
    })
    return result

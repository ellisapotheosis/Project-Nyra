"""Extend only an already-reviewed DEV runtime config. No key values or calls."""
import argparse,json,os,copy
from horde_gateway_guard import ALIAS,MODEL
CALLBACK='horde_policy.proxy_handler_instance'
def extend_config(cfg):
 c=copy.deepcopy(cfg);g=c['general_settings'];r=c['router_settings'];ls=c['litellm_settings'];models=c['model_list']
 if g.get('store_model_in_db') is not False or g.get('allow_client_side_credentials') is not False or r.get('num_retries')!=0 or r.get('fallbacks')!=[] or ls.get('callbacks')!=['free_policy.proxy_handler_instance']:raise ValueError('baseline safeguards differ')
 if any(m.get('model_name')==ALIAS for m in models):raise ValueError('duplicate alias')
 models.append({'model_name':ALIAS,'litellm_params':{'model':'openai/'+MODEL,'api_base':'http://horde-guard:18080/v1','api_key':'os.environ/NYRA_HORDE_GUARD_KEY','max_retries':0,'timeout':145,'drop_params':False},'model_info':{'mode':'chat','input_cost_per_token':0,'output_cost_per_token':0}})
 ls['callbacks'].append(CALLBACK);return c
def key_contract():return {'key_alias':'nyra-public-horde-lease','models':[ALIAS],'allowed_routes':['/v1/chat/completions'],'max_parallel_requests':1,'rpm_limit':1,'object_permission':{'mcp_servers':['no-mcp-servers'],'mcp_tool_permissions':{},'agents':[],'agent_access_groups':[],'skills':[]}}
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('source');p.add_argument('target');a=p.parse_args();c=extend_config(json.load(open(a.source)));fd=os.open(a.target,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600);os.write(fd,(json.dumps(c,indent=2)+'\n').encode());os.close(fd);print('Optional Horde lease configuration rendered; no gateway mutation or model calls.')

import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
import unittest,types,sys,copy
from dev_horde_gateway import extend_config,key_contract
for mod in ['litellm','litellm.integrations','litellm.integrations.custom_logger','litellm.litellm_core_utils','litellm.litellm_core_utils.litellm_logging','fastapi']:
 sys.modules.setdefault(mod,types.ModuleType(mod))
sys.modules['litellm.integrations.custom_logger'].CustomLogger=object;sys.modules['fastapi'].HTTPException=Exception;sys.modules['litellm.litellm_core_utils.litellm_logging'].Logging=type('Logging',(),{})
from horde_policy import authorize,Denied,ALIAS,KEY_ALIAS
class Tests(unittest.TestCase):
 def base(self):return {'general_settings':{'store_model_in_db':False,'allow_client_side_credentials':False,'plugins':['preserve']},'router_settings':{'num_retries':0,'fallbacks':[]},'litellm_settings':{'callbacks':['free_policy.proxy_handler_instance']},'model_list':[{'model_name':'nyra-local'},{'model_name':'nyra-voice-tts'},{'model_name':'nyra-free'}]}
 def test_preserve(self):
  b=self.base();c=extend_config(b);self.assertEqual(c['model_list'][:-1],b['model_list']);self.assertEqual(c['general_settings'],b['general_settings']);self.assertEqual(c['router_settings'],b['router_settings']);self.assertEqual(len(b['model_list']),3);self.assertEqual(c['model_list'][-1]['model_name'],ALIAS);self.assertEqual(key_contract()['models'],[ALIAS])
 def test_unsafe_baseline(self):
  b=self.base();b['router_settings']['num_retries']=1;self.assertRaises(ValueError,extend_config,b)
 def test_callback(self):
  x={'model':ALIAS,'messages':[{'role':'user','content':'public'}],'max_tokens':16,'stream':False};k=types.SimpleNamespace(key_alias=KEY_ALIAS,models=[ALIAS]);md={'requester_metadata':{'headers':{'content-type':'application/json'},'used_client_oauth_token':False},'server_enriched':True};snap={**x,'metadata':md};d={**x,'metadata':md,'proxy_server_request':{'body':snap,'headers':{'content-type':'application/json'},'credential_fields':[],'caller_credential_fields':[]}};authorize(d,k,'acompletion')
  self.assertRaises(Denied,authorize,{**d,'proxy_server_request':{**d['proxy_server_request'],'body':{**snap,'tools':[]}}},k,'acompletion')
  self.assertRaises(Denied,authorize,{**d,'metadata':{'requester_metadata':{**md['requester_metadata'],'client':'x'}}},k,'acompletion')
  self.assertRaises(Denied,authorize,{**d,'proxy_server_request':{**d['proxy_server_request'],'body':{**snap,'litellm_metadata':{}}}},k,'acompletion')
  self.assertRaises(Denied,authorize,d,types.SimpleNamespace(key_alias='admin',models=[ALIAS]),'acompletion');self.assertRaises(Denied,authorize,d,k,'aresponse')

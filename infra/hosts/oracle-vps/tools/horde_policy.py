from litellm.integrations.custom_logger import CustomLogger
from fastapi import HTTPException
from litellm.litellm_core_utils.litellm_logging import Logging
from horde_gateway_guard import ALIAS,MODEL,Denied,request_body
KEY_ALIAS="nyra-public-horde-lease"
CORE={"model","messages","max_tokens","stream"}
FORBIDDEN={"models","provider","api_base","base_url","api_key","custom_llm_provider","extra_body","extra_headers","headers","tools","tool_choice","functions","function_call","plugins","web_search_options","fallbacks","context_window_fallbacks","content_policy_fallbacks","router_settings_override","reasoning","route","service_tier","modalities","audio","n","response_format","stream_options","preset","transforms","mock_response","cache_control","caching","logit_bias","parallel_tool_calls","temperature","top_p","stop","seed","frequency_penalty","presence_penalty","logprobs","top_logprobs","max_completion_tokens"}
def authorize(data,key,call_type):
 alias=getattr(key,'key_alias',None);model=data.get('model');active=model in (ALIAS,MODEL,'openai/'+MODEL) or alias==KEY_ALIAS
 if not active:return
 if alias!=KEY_ALIAS or getattr(key,'models',None)!=[ALIAS] or call_type!='acompletion' or model!=ALIAS:raise Denied('scope')
 provenance=data.get('proxy_server_request',{});snap=provenance.get('body',{})
 # Pinned LiteLLM snapshot is taken after server metadata enrichment, not raw input.
 # Explicit overrides must be absent in both snapshots; compare exact four-field core.
 # The independently isolated backend rejects any translated extras, and host broker
 # verifies the entire reconstructed body against the owner-approved immutable lease.
 if not isinstance(snap,dict) or FORBIDDEN.intersection(data) or FORBIDDEN.intersection(snap):raise Denied('override')
 if set(snap)!=CORE|{'metadata'} or not set(data)<=CORE|{'metadata','proxy_server_request','secret_fields','litellm_call_id','litellm_logging_obj'}:raise Denied('unexpected root fields')
 # Actual pinned preprocessor evidence: clean requester_metadata consists only
 # of overwritten logging-safe headers and `used_client_oauth_token` false.
 # Any client metadata addition survives this snapshot, except stripped/overwritten
 # reserved server fields that cannot affect the outgoing request.
 if 'litellm_logging_obj' in data and not isinstance(data['litellm_logging_obj'],Logging):raise Denied('invalid server logging provenance')
 if 'litellm_call_id' in data and (type(data['litellm_call_id']) is not str or 'x-litellm-call-id' in provenance.get('headers',{})):raise Denied('caller trace override')
 md=data.get('metadata');sm=snap.get('metadata')
 if not isinstance(md,dict) or not isinstance(sm,dict):raise Denied('metadata provenance')
 requester=md.get('requester_metadata')
 if not isinstance(requester,dict) or set(requester)!={'headers','used_client_oauth_token'} or requester.get('used_client_oauth_token') is not False or requester.get('headers')!=provenance.get('headers'):raise Denied('caller metadata or credentials')
 if provenance.get('credential_fields') or provenance.get('caller_credential_fields'):raise Denied('caller credentials')
 snapshot={k:snap[k] for k in CORE if k in snap};request_body(snapshot,ALIAS)
 candidate={k:data[k] for k in CORE if k in data};request_body(candidate,ALIAS)
 if candidate!=snapshot:raise Denied('translation changed request')
class HordePolicy(CustomLogger):
 enforces_request_content=True
 async def async_pre_call_hook(self,user_api_key_dict,cache,data,call_type):
  try:authorize(data,user_api_key_dict,call_type)
  except (Denied,TypeError,AttributeError):raise HTTPException(status_code=403,detail='Owner public lease denied') from None
  return data
proxy_handler_instance=HordePolicy()

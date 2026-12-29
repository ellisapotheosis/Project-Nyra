"""LiteLLM v1.115.1 optional callback, in front of the independent protocol gate."""
from litellm.integrations.custom_logger import CustomLogger
from fastapi import HTTPException
from free_guard import ALIAS, MODEL, MESSAGES, LIMIT, Denied, validate_fixture

KEY_ALIAS = "nyra-public-free-fixture"
FORBIDDEN = {"models","provider","api_base","base_url","api_key","custom_llm_provider",
             "extra_body","extra_headers","headers","tools","tool_choice","functions","function_call",
             "plugins","web_search_options","fallbacks","context_window_fallbacks",
             "content_policy_fallbacks","router_settings_override","reasoning","route","service_tier",
             "modalities","audio","user","n","response_format","stream_options","preset","transforms",
             "mock_response","cache_control","caching","logit_bias","parallel_tool_calls","metadata"}

def authorize(data, key, call_type):
    # Model and key roles are server-authenticated; key alias is admin-owned.
    alias=getattr(key,"key_alias",None)
    model=data.get("model")
    active = model in (ALIAS,MODEL,"openai/"+MODEL) or alias==KEY_ALIAS
    if not active: return
    if alias!=KEY_ALIAS or getattr(key,"models",None)!=[ALIAS] or call_type!="acompletion" or model!=ALIAS:
        raise Denied("free alias/key mismatch")
    # The hook runs after normal LiteLLM request enrichment, which may inject
    # metadata fields. Existing auth validation rejects credentials, and the
    # independent backend rejects any extras that survive translation.
    forbidden=FORBIDDEN-{"metadata","user"}
    if forbidden.intersection(data): raise Denied("forbidden request override")
    snapshot=data.get("proxy_server_request",{})
    if not isinstance(snapshot,dict) or not isinstance(snapshot.get("body"),dict):
        raise Denied("request snapshot unavailable")
    if forbidden.intersection(snapshot["body"]): raise Denied("forbidden snapshot override")
    fixture={k:data[k] for k in ("model","messages","max_tokens","temperature","stream") if k in data}
    validate_fixture(fixture,ALIAS)

class FreePolicy(CustomLogger):
    enforces_request_content=True
    async def async_pre_call_hook(self,user_api_key_dict,cache,data,call_type):
        try:authorize(data,user_api_key_dict,call_type)
        except (Denied,TypeError):raise HTTPException(status_code=403,detail="Free fixture denied") from None
        return data

proxy_handler_instance=FreePolicy()

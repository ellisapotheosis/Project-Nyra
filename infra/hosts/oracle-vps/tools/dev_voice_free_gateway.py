"""Optional merged local + voice + one-shot free pilot: one config, no calls."""
import argparse,json,os
from dev_gateway import ROOT,ENV_FILE,read_env,create_new
import dev_voice_gateway as voice
import dev_free_gateway as free
from free_guard import ALIAS
CONFIG=".env.dev-voice-free-config.local"
def build_combined_config(base,voice_key,free_env,nexus_loopback=False):
    voice_cfg=voice.build_voice_config(base,voice_key)
    if voice_key.removeprefix("sk-") in {free_env.get("NYRA_FREE_GUARD_KEY","").removeprefix("sk-"),free_env.get("NYRA_DEV_OR_FREE_KEY","").removeprefix("sk-")}:
        raise ValueError("Independent voice and free credentials required.")
    free_cfg=free.build_free_config(base,free_env)
    free_models=[m for m in free_cfg["model_list"] if m["model_name"]==ALIAS]
    if len(free_models)!=1 or any(m["model_name"]==ALIAS for m in voice_cfg["model_list"]):
        raise ValueError("Cannot merge distinct model lanes")
    voice_cfg["model_list"].extend(free_models)
    if voice_cfg["litellm_settings"].get("callbacks"):
        raise ValueError("Existing callbacks require separate review")
    voice_cfg["litellm_settings"]["callbacks"]=free_cfg["litellm_settings"]["callbacks"]
    voice_cfg["general_settings"]["artifacts_enabled"]=False
    voice_cfg["general_settings"]["enable_new_chat_ui"]=True
    if nexus_loopback:
        voice_cfg["general_settings"]["plugins"]=[{"name":"nyra-nexus","display_name":"Nyra Nexus","url":"http://127.0.0.1:13016"}]
    assert voice_cfg["general_settings"]["store_model_in_db"] is False
    assert voice_cfg["general_settings"]["allow_client_side_credentials"] is False
    assert voice_cfg["router_settings"]["num_retries"]==0 and voice_cfg["router_settings"]["fallbacks"]==[]
    return voice_cfg
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("action",choices=["render","check"]);p.add_argument("--nexus-loopback",action="store_true");a=p.parse_args()
    try:
        cfg=json.dumps(build_combined_config(read_env(ROOT/ENV_FILE),voice.read_voice_key(ROOT/voice.VOICE_ENV),free.read_private(ROOT/free.ENV),a.nexus_loopback),indent=2)+"\n"
        target=ROOT/CONFIG
        if a.action=="render":create_new(target,cfg,0o600)
        elif target.is_symlink() or target.read_text()!=cfg:raise ValueError("Combined config differs")
        print("Combined voice/free configuration checked; no inference calls")
    except (OSError,ValueError):p.exit(1,"Combined config denied; no values displayed\n")
if __name__=="__main__":main()

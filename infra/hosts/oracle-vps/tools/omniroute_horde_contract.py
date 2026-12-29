"""Offline OmniRoute one-model contract; no HTTP, credentials or actual provider test."""
import json
import argparse
MODEL="aihorde/koboldcpp/Llama-3.2-3B-Instruct"
PROVIDER="https://oai.aihorde.net/v1"
FIXTURE="Public synthetic triage: Classify the non-customer sentence 'the test printer is offline' as infrastructure or billing. Reply with one word."
SETTINGS={"freeAccessPolicy":"strict","excludeTosAvoid":True,"hidePaidModels":True,"requireLogin":True,"cloudEnabled":False}
def key_contract(model,verified):
    if verified is not True or model!=MODEL:raise ValueError("Exact installed model alias not verified")
    return {"name":"nyra-horde-public-fixture","modelAccessMode":"restricted","allowedModels":[MODEL],
            "allowedCombos":[],"noLog":True,"allowUsageCommand":False,"scopes":[],
            "usageLimitEnabled":True,"dailyUsageLimitUsd":0,"weeklyUsageLimitUsd":0,"fiveHourUsageLimitUsd":0}
def verified_key(key):
    return (key.get("modelAccessMode")=="restricted" and key.get("allowedModels")==[MODEL] and
            key.get("allowedCombos")==[] and key.get("noLog") is True and
            set(key.get("scopes",[])) <= {"self:usage"} and key.get("allowUsageCommand") is False and
            key.get("usageLimitEnabled") is True and all(type(key.get(x)) in (int,float) and key[x]==0 for x in ("dailyUsageLimitUsd","weeklyUsageLimitUsd","fiveHourUsageLimitUsd")))
class MockLane:
    def __init__(self,settings,connections,key,backend):
        self.enabled=(all(settings.get(k)==v for k,v in SETTINGS.items()) and connections==[] and verified_key(key))
        self.backend=backend
        self.used=False
    def review(self,path,method,body):
        if not self.enabled or self.used or path!="/v1/chat/completions" or method!="POST":raise ValueError("Denied")
        if body!={"model":MODEL,"messages":[{"role":"user","content":FIXTURE}],"max_tokens":16,"stream":False}:raise ValueError("Denied")
        self.used=True
        return self.backend(PROVIDER+"/chat/completions",{"model":"koboldcpp/Llama-3.2-3B-Instruct","messages":body["messages"],"max_tokens":16,"stream":False},"0000000000")
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("action",choices=["settings","key-template","fixture"]);p.add_argument("--verified-alias");a=p.parse_args()
    if a.action=="settings":out=SETTINGS
    elif a.action=="key-template":out=key_contract(a.verified_alias,a.verified_alias==MODEL)
    else:out={"model":MODEL,"messages":[{"role":"user","content":FIXTURE}],"max_tokens":16,"stream":False}
    print(json.dumps(out,indent=2))
if __name__=="__main__":main()

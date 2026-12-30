"""Static source qualification only. No gateway, subprocess, auth or network."""
from dataclasses import dataclass
import json

CONFIG={
 "forced_login_method":"chatgpt","model_provider":"openai","approval_policy":"on-request",
 "sandbox_mode":"workspace-write","web_search":"disabled","mcp_servers":{},
 "sandbox_workspace_write":{"network_access":False,"writable_roots":[],
   "exclude_tmpdir_env_var":True,"exclude_slash_tmp":True},
 "shell_environment_policy":{"inherit":"none"},
 "features":{"shell_tool":True,"shell_snapshot":False,"apps":False,"plugins":False,
    "computer_use":False,"multi_agent":False,"multi_agent_v2":False,
    "remote_plugin":False,"skill_mcp_dependency_install":False},
 "agents":{"max_concurrent_threads_per_session":1,"max_depth":1}}
REQUIREMENTS={"allowed_sandbox_modes":["read-only","workspace-write"],
 "allowed_approval_policies":["on-request"],"allowed_approvals_reviewers":["user"]}
CLEAR=["ANTHROPIC_API_KEY","AWS_ACCESS_KEY_ID","AWS_SECRET_ACCESS_KEY","AWS_SESSION_TOKEN","AZURE_OPENAI_API_KEY","CODEX_ACCESS_TOKEN","CODEX_API_KEY","GH_TOKEN","GITHUB_TOKEN","LITELLM_MASTER_KEY","NYRA_OPENCLAW_NATIVE_TOKEN","NYRA_OPENCLAW_NATIVE_LOCAL_KEY","OPENAI_API_KEY","OPENAI_API_BASE","OPENAI_BASE_URL","OPENROUTER_API_KEY","SSH_AUTH_SOCK","DOCKER_HOST","KUBECONFIG","INFISICAL_TOKEN"]
ARGS=["app-server","--strict-config","--forced-login-method","chatgpt","--listen","stdio://",
 "-c",'sandbox_mode="workspace-write"',"-c",'approval_policy="on-request"',
 "-c","sandbox_workspace_write.network_access=false","-c",'web_search="disabled"',
 "-c","mcp_servers={}","-c","features.shell_tool=true","-c","features.apps=false",
 "-c","features.plugins=false","-c","features.multi_agent=false","-c","features.multi_agent_v2=false",
 "-c","features.computer_use=false"]
SERVER={"transport":"stdio","command":"/guard/codex-developer-fixed","homeScope":"agent",
 "mode":"guardian","approvalPolicy":"on-request","approvalsReviewer":"user",
 "sandbox":"workspace-write","serviceTier":None,"cyberFailover":{"mode":"off"},
 "enableUltrafast":False,"clearEnv":CLEAR,"args":ARGS}
OPENCLAW={"tools":{"profile":"minimal","deny":["*"],"exec":{"mode":"ask"},"elevated":{"enabled":False}},
 "acp":{"enabled":False},"mcp":{"servers":{}},
 "plugins":{"allow":["openai","codex"],"slots":{"memory":"none"},"entries":{"codex":{"enabled":True,
 "config":{"appServer":SERVER,**{k:{"enabled":False} for k in
 ("discovery","sessionCatalog","supervision","codexPlugins","computerUse")}}}}}}
def exact(a,b):
 return json.dumps(a,sort_keys=True,separators=(",",":"))==json.dumps(b,sort_keys=True,separators=(",",":"))
def validate(config,requirements,fragment):
 if not all(exact(a,b) for a,b in [(config,CONFIG),(requirements,REQUIREMENTS),(fragment,OPENCLAW)]):
  raise ValueError("unexpected coding profile or permission scope")

@dataclass(frozen=True)
class IsolationReceipt:
 owner_only_session:bool
 isolated_uid_and_home:bool
 only_approved_worktree_mounted:bool
 no_host_sockets_or_credentials:bool
 pinned_binary_config_requirements:bool
 actual_workspace_sandbox_test_passed:bool
 subscription_account_no_paid_fallback:bool
 independent_network_denial_test_passed:bool
 single_lifecycle_owner:bool

def validate_receipt(receipt):
 if type(receipt) is not IsolationReceipt or any(v is not True for v in vars(receipt).values()):
  raise ValueError("isolation qualification missing")

def cli_plan(config,receipt):
 if not exact(config,CONFIG):raise ValueError("profile differs")
 validate_receipt(receipt)
 return {"cwd":"/work","argv":["/opt/codex/bin/codex","-C","/work","--sandbox","workspace-write","--ask-for-approval","on-request"],
         "environment":{"HOME":"/home/developer","CODEX_HOME":"/home/developer/.codex","PATH":"/usr/bin:/bin","LANG":"C.UTF-8"},
         "authorized_to_launch":False}

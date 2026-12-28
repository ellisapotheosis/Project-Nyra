# Nyra agent command centre: isolated development pilot

**Staged, not deployed.** This is a secret-free, opt-in package for the current two-host AIO.
It requires the separately reviewed Oracle development gateway candidate on port 14001.
Nothing here is included by Compose, installed automatically, or selected by root Make targets.
The laptop's working tree and both runtime hosts must be reconciled before any startup.

The existing Oracle AIO gateway on 14000 remains unchanged. The revised pilot
keeps the local gateway only; free mode is not available for this trial. It has one local alias and
a master key; do not give that key to agents, enable the historical multi-host stacks,
or use the old direct router configuration. This pilot is for synthetic/public development
context only: the revised DEV gateway cannot provision a free-cloud provider. **No mortgage/CRM data, live
customer records, personal desktop images, character art or source secrets** are permitted
in this shared canary. Private processing requires a separate, exclusively local gateway,
scoped key, explicit model allowlist and a verified outbound network boundary.

**Current operator entrypoint:** [HANDOFF.md](HANDOFF.md) and the [revised
operation ledger](../../../../docs/ai-orchestration/REVISED_AGENT_PILOT.md).
The older experiments below are retained for reference only; do not follow any
conflicting native-mixed, free-lane, shared-scheduler or PC-control steps.

## Ownership and topology

| Role | Host | Owns | Must not own |
|---|---|---|---|
| LiteLLM | Oracle VPS | Model routing, model/MCP keys, accounting, private admin UI | Job lifecycle; desktop permissions |
| Codex | worker for coding | Decomposition, integration, final review, native children | Shared account tokens; unrestricted shell |
| OpenCode V2 | worker/Oracle, one isolated OS identity per lane | Bounded local worker task (free deferred) | Additional credentials, public/private context switching, nested orchestration |
| OpenHarness | optional worker alternative | One bounded execution process | A second owner of the same OpenCode/Codex job |
| Orca | worker desktop or Oracle headless, not both on one host | Sessions, worktrees, human supervision | Gateway keys or independent job dispatch |
| ClawTeam | only an explicit team project | Team-board/task coordination for its own jobs | Native-Codex child lifecycle or GPU queue |
| OpenClaw | Oracle gateway; Windows Hub on worker | Operational assistant after private route acceptance | Global engineering orchestration, broad PC control |
| Creative pipeline | worker | One heavy GPU job at a time, asset validation | Model routing or development authorization |

```mermaid
flowchart LR
  owner[Owner / phone pairing pending] -->|Private session| orca[Orca sessions]
  owner -->|SSH port forward + separate admin key| ui[LiteLLM UI]
  orca --> codex[Codex owner session]
  codex -->|One bounded synthetic task| workers[Isolated OpenCode]
  codex -.->|Native mixed experiment deferred| llm[Oracle dev LiteLLM :14001]
  workers -->|lane-scoped virtual key| llm
  ui --> llm
  llm -->|nyra-local| ollama[Worker authenticated model edge]
  free[Free-only route disabled]
  private[Future independent egress-tested local gateway] --> ollama
  claw[OpenClaw private pilot] -.->|future private key; no fallback| private
  hub[Windows Hub / HCU isolated desktop] -.->|future allowlisted and approved tools| claw
```

Nexus is the higher-level Nyra readiness portal and should link to or carefully
integrate role-appropriate authenticated consoles. It must not expose internal
origins, gateway admin keys or unverified green status on Cloudflare Pages. LiteLLM
is not a desktop agent/worktree lifecycle manager. Prefer Orca for sessions rather
than a duplicate custom command center. Do not expose any UI or MCP endpoint to the
public internet.

## Offline validation (safe now)

From repository root (Linux, WSL or Python 3.11+ on Windows):

```bash
python3 infra/hosts/worker-rtx5090/agent-pilot/preflight.py
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s infra/hosts/worker-rtx5090/agent-pilot/tests -v
```

The preflight reads only the example files, checks the expected safety contract,
and lists whether known program names are on this machine's PATH; it does not
invoke them. It will fail on newly introduced routes, credentials, extra provider
configuration, fallback, or tool/bind widening. It is **not** a vendor schema check,
daemon probe or proof that a runtime enforces these settings.

There is a separate approval gate before installing/upgrading anything, starting
any host process, forwarding a service or creating real keys. The instructions
below are the proposed manual acceptance sequence for the actual hosts only.

## Historical candidate procedures (not active)

Use HANDOFF.md for the current implementation. These earlier procedures are
kept for comparison; the revised source guard refuses subscription-free mode,
and the native mixed model route fails the local-only catalog-loss gate.

### 1. Dev gateway and scoped credentials (approval required)

Use [the gateway staging runbook](../../oracle-vps/DEV-GATEWAY.md) and verify bind, DB migrations, image digest,
actual host architecture and worker model readiness first. Confirm that 14001 is
free. The worker, Oracle and paired device are on the private tailnet; LAN/public
listeners remain disabled. On a local shell needing the dev gateway, an owner can
forward the independently identified Oracle host over an already approved SSH
connection. Substitute the actual authorized SSH alias; do not guess server identity:

```bash
ssh -N -o ExitOnForwardFailure=yes -o StrictHostKeyChecking=yes \
  -L 127.0.0.1:14001:127.0.0.1:14001 YOUR_VERIFIED_ORACLE_SSH_ALIAS
```

Never forward a random service on this port. Check host identity, private
route and gateway health in the gateway's own acceptance procedure before
sending native auth. On Oracle itself the canary can be reached via loopback
only. Keep the tunnel foreground and close it when finished.

Issue distinct least-privilege virtual keys to the respective isolated process
environments or secret store; no generated key here, no master key, no plaintext
credentials in the repo or shell history.

| Environment variable (secret value supplied privately) | Scope |
|---|---|
| `LITELLM_API_KEY` | Codex owner: exact permitted native ChatGPT model(s), `nyra-local`; no paid model, no free cloud model for this pilot |
| `NYRA_LOCAL_WORKER_KEY` | OpenCode/OpenHarness synthetic local lane only, `nyra-local` |
| `NYRA_FREE_WORKER_KEY` | Optional sanitized public lane, `nyra-free` only |
| `NYRA_OPENCLAW_CANARY_KEY` | Isolated OpenClaw synthetic model canary, `nyra-local` only |
| `NYRA_OPENCLAW_CANARY_TOKEN` | Independent owner-only OpenClaw gateway token |

Use bounded request/token rate limits, no retry cascades and no cross-lane
fallback. Credentials permitting billing must be absent from the free lane.
Do not enable `nyra-free` until exact `:free` SKU, account, exhaustion-denial and
cost checks pass. The [OmniRoute v3.8.56 release notes](https://github.com/cheaper-inference/OmniRoute/releases/tag/v3.8.56)
document a limitation under which strict free settings can still pick a paid
candidate; do not trust UI filtering as a billing boundary.

## 2. Codex principal, owner-signed subscription (approval required)

Start with the official native login in the separate `codex.native.config.toml.example` profile,
not the gateway profile. The first real handoff is a separate OpenCode process.
Follow [the synthetic handoff runbook](HANDOFF.md); mixed native child trials are
optional after the separate process succeeds, not a prerequisite.

[Official Codex configuration](https://learn.chatgpt.com/docs/config-file/config-advanced)
and [LiteLLM subscription setup](https://docs.litellm.ai/docs/tutorials/openai_codex_byok)
document native subscription routing. The candidate uses the latter's native
`/backend-api/codex` route and distinct gateway header. It does not copy the
owner's auth file or use an alternate account login, paid API credentials or a
shared gateway-owned subscription. The current consumer plan and client
compatibility still need owner-local validation; keep the official login flow.

The checked-in repository's existing .codex/config.toml is **not** a safe
pilot baseline: it sets no-approval, danger-full-access, enabled network
access and broad/direct MCPs. Do not trust it for this test. A profile alone
does not override all trusted project layers. Use an empty synthetic workspace
outside the repository and a fresh, owner-only private CODEX_HOME; never copy
a live home. Review the profile with `preflight.py` before copying. Install or
upgrade to a supported stable Codex CLI only after separate approval.

Only for the later mixed-model trial, use this example on Bash/WSL; choose a new, nonexistent pilot path under your private
Linux filesystem (not a Windows shared drive, OneDrive or Git checkout):
```bash
PILOT="$PWD/infra/hosts/worker-rtx5090/agent-pilot"
umask 077
PILOT_HOME="$HOME/.nyra-codex-pilot-1"
mkdir "$PILOT_HOME" || exit 1     # refuse reuse/overwrite
mkdir "$PILOT_HOME/agents" "$PILOT_HOME/workspace"
cp "$PILOT/codex.subscription.config.toml.example" "$PILOT_HOME/config.toml"
cp "$PILOT/codex.local-reviewer.toml.example" "$PILOT_HOME/agents/nyra-local-reviewer.toml"
export CODEX_HOME="$PILOT_HOME"
cd "$PILOT_HOME/workspace"
codex mcp list --json            # expect []
codex features list              # apps, plugins and computer_use must be off
```

No credentials are created by the setup commands. The owner signs in through
official `codex login` before issuing a real request; never read or transfer
the auth file or let other agents inspect it. Supply the dev virtual key as
`LITELLM_API_KEY` from the approved local secret mechanism. Do not run these
commands as a child process with production credential variables inherited.

After owner approval and gateway-auth acceptance, start
`codex --strict-config --sandbox read-only --ask-for-approval on-request`.
Choose a currently subscription-entitled native model from the actual catalog
rather than hard-coding an unverified model. On a synthetic prompt instruct
Codex to delegate one brief dummy review to `nyra_local_reviewer` once;
check the actual child/model in LiteLLM's developer logs (not the token/body).
Verify local model outage is a hard denial, native quota exhaustion does not
reach a paid model, and an unlisted model is rejected. Stop if any test fails.

[Codex subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents)
inherit session provider, permissions and MCPs. This custom reviewer specifies
an exact model alias, **not** its own provider or security boundary. Do not
delegate real PC/customer context to free children in the principal session;
the separate worker below accepts only a deliberately sanitized handoff.
Do not start ClawTeam for the same Codex-native child. Keep at most one actual
local inference turn in flight until the laptop's VRAM/queue is measured.
Any repository write pilot comes later with explicit worktree isolation,
approved effective permissions, no direct provider/MCP bypass, and owner-reviewed
write scope. Codex remains final acceptance authority.

## 3. Model-agnostic workers and narrow handoff (approval required)

Start with the reviewed OpenCode V2 **2.6.6** release candidate (requires separately
approved installation, actual artifact checksum and security review; see
[official release](https://github.com/anomalyco/opencode/releases/tag/v2.6.6)).
Versions before 2.2.6 ignore the web-search deny. A custom provider is itself
an integration under V2 policy; the exact `nyra` exception is required after
the default deny. The separate gateway key still allows only its exact alias.
See [the synthetic handoff runbook](HANDOFF.md).
The local and free example files are mutually exclusive. They designate the
only provider, one exact model alias, conservative synthetic context/output
limits, no tool execution, no external integration and no unreviewed plugin or
MCP. OpenCode's policies need an independently configured OS/network sandbox;
client permissions are not a guarantee of egress, and older clients ignore
some policy actions. See [provider configuration](https://opencode.ai/docs/models),
[policies](https://opencode.ai/docs/policies) and
[permissions](https://opencode.ai/docs/permissions).

For one worker lane, use a fresh non-admin OS user, separate state/config,
no credentials inherited from the owner or another lane, no real repository,
read-only files and outbound access only to the approved dev gateway.
Do not connect OpenCode Console or other providers. Copy exactly one example
to that user's isolated synthetic project's `opencode.json`; verify no
broader inherited project/global config. Inject only that lane's virtual key.
Start OpenCode normally in that disposable project after approving one
synthetic prompt; confirm actual model and key attribution on LiteLLM, denied
unlisted model, and refused shell/MCP/other providers. The free lane is inactive during this revision: do not execute the retained
example or mint a key until a separate gateway qualification and approval. No tool access is
enabled by design; this is a first, read-only inference worker, not a coding
executor. Later approve a narrower worktree-specific worker permissions file
and test it independently. Do not replace these locked templates in place.

A task handoff must include the bounded objective, unique task ID, owner,
data classification, exact route/model, expected output, deadline, one attempt,
allowed inputs and acceptance checks; no automatically copied parent transcript.
If the route is unavailable, mark it blocked; do not retry through another
provider or escalate to a paid route. Return proposed edits/evidence to Codex,
not a commit/push/deploy.

If existing OpenHarness provides required unique functionality, test its
[custom compatible profiles](https://github.com/HKUDS/OpenHarness/blob/main/README.md)
instead of OpenCode; examples of the verified profile command for a fresh
worker user:

```bash
oh provider add nyra-local --label "Nyra local" --provider openai \
    --api-format openai --auth-source openai_api_key \
    --model nyra-local --base-url http://127.0.0.1:14001/v1
oh provider use nyra-local
```

This changes only that fresh user's OpenHarness configuration; bind the
profile-scoped gateway virtual key via its supported credential flow, not a
real OpenAI API key or owner subscription bridge. Read its effective tool
policy, disable direct search/vision providers and enforce gateway-only
egress before running any prompt. Do not assume the historical Nyra interop
guide reflects current upstream APIs. Keep it experimental if policy/route
denials cannot be proven.

## 4. Dashboards, remote supervision and ClawTeam

Recommended:
- **LiteLLM UI** (Oracle): model catalog, keys, usage, private MCP tools and
  skills. Only the owner/admin key may reach admin functions. Agents receive
  narrow keys; do not publish private skills or grant access by default.
  Test membership access in an isolated workspace before publishing anything.
- **Orca** (worker desktop + optional Oracle headless runtime): worktree sessions,
  terminal history, approval requests and iPhone supervision. Tailscale only.
  [Upstream headless docs](https://github.com/stablyai/orca/blob/main/docs/site/content/docs/remote-servers.mdx)
  confirm Linux x64/arm64 server-only builds and the Linux executable
  `orca-ide` (not the GNOME screen reader `orca`). Pin a reviewed release archive,
  verify expected hash and actual architecture, install as unprivileged owner
  only after approval. Do not start a second runtime on a host already sharing
  its desktop. For first desktop SSH-forwarded pilot, verify port 6768 is free:
  ```bash
  ORCA_TERMINAL_MEMORY_MAX=2G ORCA_TERMINAL_MEMORY_SWAP_MAX=0 \
    orca-ide serve --bind 127.0.0.1 --pairing-address 127.0.0.1 --port 6768 --refuse-public
  ```
  The memory limits above require actual systemd user scopes/cgroup v2;
  measure before treating them as enforced. Pair from an authorized desktop
  through a loopback SSH tunnel. Never share the pairing code in chat/Git.
  Headless server-only install does not include browser panes or paired web
  client. For iPhone use a separately approved Tailscale-only bind and ACL,
  then `orca-ide pair --mobile --address VERIFIED_TAILSCALE_ADDRESS`; do not
  bind 0.0.0.0, enable public access or pay for a relay. Prove reconnect, revocation
  and laptop-offline behavior before service install. Avoid Orca Cloud accounts
  or native managed Codex login imports if they would replace the reviewed
  gateway profile; run the approved Codex CLI inside an Orca terminal instead.
- **ClawTeam:** the [upstream README](https://github.com/HKUDS/ClawTeam)
  actually includes a terminal board, tmux panes and a Web UI.
  Use only for separately identified tasks with ClawTeam as the single
  lifecycle owner. Native Codex children stay in Codex.
  `clawteam board show TEAM` / `clawteam board live TEAM` are the first
  private CLI board options. The upstream Web UI command is
  `clawteam board serve --port 8080`; do NOT run it until that exact
  version's bind/auth arguments are inspected and a loopback-only or
  private isolated namespace is verified. Proxying an unauthenticated
  public listener is not a security boundary. Review of existing ClawTeam
  task metadata can proceed without starting the Web UI.
- **Nexus**: higher-level status/links for these consoles, not a replacement
  for separate authenticated admin and operator controls. No new competing
  orchestrator or privileged Docker socket.

## 5. OpenClaw and Windows computer-use (separate approval required)

The included `openclaw.local.json.example` models an **isolated synthetic,
text-only canary** on Oracle loopback 19189. Check all derived ports, not just
the main port. It has no fallback, channel, memory, paired node, uploads,
terminal, CLI agents, exec, tool grants or plugin other than the local-model
provider. It uses the dev gateway for synthetic text only. Do not connect
Windows Hub or send real desktop content to this dev canary. It is not a
replacement for the existing OpenClaw installation or the legacy plugin
configuration; don't reuse its state. Model provider [docs](https://docs.openclaw.ai/providers/litellm),
[tool policy](https://docs.openclaw.ai/gateway/config-tools/tool-policy)
and [multiple gateways](https://docs.openclaw.ai/gateway/multiple-gateways)
describe the relevant supported settings.

On the verified Oracle host, select an approved OpenClaw release and verify
the image/executable digest. Use a fresh private state/home with no discoverable
existing config or credentials. Copy the example (mode 0600) to the operator's
new state config path, supply the two independent private token/key variables
via the secret store, and use `OPENCLAW_CONFIG_PATH`,
`OPENCLAW_STATE_DIR` and `OPENCLAW_CONFIG_READONLY=1` for an isolated
`openclaw config validate` first. This validates vendor syntax only. Do not
install plugins or run doctor --fix to make a failed validation pass. If the
version doesn't recognize the fields, keep it disabled. Explicitly approve
a separate foreground launch only after egress, sandbox runtime, no-provider
fallback and invalid-auth tests. The initial canary must not pair any node.

The next stage, separately reviewed, should move the assistant to a dedicated
local-only model gateway/address, with no cloud credentials, no remote fallback,
and egress denials validated for IPv4 and IPv6. Keep operation available on
Oracle when the laptop sleeps; pause local-inference work and surface
unavailable state rather than route externally.

For PC control, use Windows Hub only after a separate private local-only route
is proven and user approves the node pairing/security boundary. Upstream
[Windows companion](https://github.com/openclaw/openclaw-windows-node) supports
declared node capabilities, paired identity, command approval and local sandbox
policy, but unsupported Windows versions can fall back to uncontained execution.
Do not use that fallback. Disable system tools, broad file read/write,
browser/session credential access, camera, microphone, clipboard and any
arbitrary shell tool. Verify rejected unapproved capability and revocation
before enabling a bounded command. The official
[Windows packaging notes](https://github.com/openclaw/openclaw-windows-packaging/blob/main/docs/troubleshooting.md)
say Hub does not implement `computer.act`; do not claim full GUI automation
from node pairing. The interactive npm workaround is not supported.
For full UI exploration, evaluate [Microsoft Hybrid Computer Use](https://github.com/microsoft/Hybrid-Computer-Use)
in a dedicated disposable Windows desktop/user or VM with only dummy files;
never grant access to the owner's ordinary sessions. HCU MCP is stdio and
controls an already-running desktop; don't expose it directly on a public MCP
URL. An egress-restricted authenticated narrow tool wrapper may later expose
only approved actions, not the raw shell/GUI interface. Require on-device
approval for every real-world action or irreversible operation. Use local
vision-capability benchmark first; no screenshots/chat attachments to free
providers. Prefer deterministic Blender/Comfy asset tools over general desktop
automation. Creative jobs must use the separate worker GPU queue/lease protocol.

## Acceptance and rollback

Proceed in order, stop after the first denial/ambiguity:

1. Offline checks; gateway acceptance; host identity, architecture and headroom.
2. Owner Codex login and native synthetic request; exact child model evidence,
   private auth rejection, zero billed fallback.
3. One scoped worker synthetic task; tool and alternate model/provider denials.
4. Private Orca supervision, pair/revoke, reconnect; no additional supervisor.
5. OpenClaw text-only canary; local-model outage and no external egress.
6. Only after separate approval: secure private route and limited node surface,
   then approved workstation/repository/creative tasks.

For rollback stop only these new foreground processes using their own terminal,
close the SSH tunnel, revoke only named canary keys and pairings through the
approved operator console, and preserve isolated state for review. Do not
delete prior worktrees, auth homes, databases, Docker volumes, old config or
existing services. No live gateway, key generation, provider calls, node
pairing, login, installation or deployment was performed in this offline task.

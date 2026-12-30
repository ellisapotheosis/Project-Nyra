# ClawTeam vs AutoSwarm: bounded development decision

Review baseline Project-Nyra main `578896c0544220d583b2d0d012fcae845c9c8486`.
No services, provider requests, secret access, installations or host changes.
Current owner-handoff source and developer profile exist; the independently
qualified real E17 fixture is not a generic dispatcher. The general runner
still has no live isolation verifier, credential broker or transport.

## Decision

| Component | Role | Decision |
|---|---|---|
| Native ChatGPT Codex | Task ownership, decomposition, edits, build/test and final review in a dedicated owner-approved worktree/identity | Retain |
| Orca / Nerve | Separate owner supervision/session UI; Nerve text-only default stays private and guarded | Retain |
| Existing owner lease / OpenCode V2 / LiteLLM | One explicit reviewed public-sanitized child turn, pinned alias, separate worker identity/key, no paid fallback | Finish and qualify the existing bridge |
| HKUDS/AutoSwarm | Cross-CLI call, permission relay, cancellation and resume; local records/UI | Experimental challenger when cross-CLI friction is measured |
| HKUDS/ClawTeam | Team task/dependency board, worktree/tmux/subprocess workers, file/P2P messaging | Defer to independent patch-team pilot |

Both upstream projects are MIT. Exact reviewed source:
* [ClawTeam 0.3.0, main 0119833](https://github.com/HKUDS/ClawTeam/tree/01198332ef9270c32c5460b8a178f964fc0df451)
* [AutoSwarm 2.0.0.dev0, main 3a4c82a](https://github.com/HKUDS/AutoSwarm/tree/3a4c82ac165545f077322126bb4aa7081b3858de)

These are source snapshots, not release recommendations or deployed versions.
Neither is itself a model gateway, a guarantee of ChatGPT subscription
authentication, or proof of zero billing. Neither should be granted access
to a parent auth file, broad host tools, private history or model defaults.

## Actual security-relevant source observations

ClawTeam: [config](https://github.com/HKUDS/ClawTeam/blob/01198332ef9270c32c5460b8a178f964fc0df451/clawteam/config.py)
defaults skip_permissions true; [adapter](https://github.com/HKUDS/ClawTeam/blob/01198332ef9270c32c5460b8a178f964fc0df451/clawteam/spawn/adapters.py)
adds Codex sandbox/approval bypass and OpenCode yolo for that setting.
[Profile test](https://github.com/HKUDS/ClawTeam/blob/01198332ef9270c32c5460b8a178f964fc0df451/clawteam/cli/commands.py)
still passes skip_permissions=True directly. Do not invoke it with real CLI
or credentials. Main subprocess backend copies os.environ before applying
agent settings. Worktrees isolate diffs, not credentials, filesystem or
network. Board serve declares loopback 127.0.0.1:8080 by default, not proof
of authentication; keep it disabled. No legacy host overlay activation.

AutoSwarm: [permission mapping](https://github.com/HKUDS/AutoSwarm/blob/3a4c82ac165545f077322126bb4aa7081b3858de/src/autoswarm/permissions.py)
Follow passes no flags, preserving native permissions. The explicit Codex
ask mode is workspace-write/on-request/user; full-access is
danger-full-access/never. OpenCode allow sets OPENCODE_PERMISSION.
[Runner](https://github.com/HKUDS/AutoSwarm/blob/3a4c82ac165545f077322126bb4aa7081b3858de/src/autoswarm/runner.py)
starts from the caller environment, removes selected caller identity
variables, launches at the requested workspace and opens stdout/stderr logs.
[Engine](https://github.com/HKUDS/AutoSwarm/blob/3a4c82ac165545f077322126bb4aa7081b3858de/src/autoswarm/engine.py)
writes task records including prompt, supports native sessions and attachments,
and correctly refuses some cross-account launch scenarios. Its own
[architecture](https://github.com/HKUDS/AutoSwarm/blob/3a4c82ac165545f077322126bb4aa7081b3858de/docs/architecture.md)
documents native permission relay and non-retrying requests.
[Capture](https://github.com/HKUDS/AutoSwarm/blob/3a4c82ac165545f077322126bb4aa7081b3858de/src/autoswarm/capture.py)
can still read native sessions or persist live/event files, even with
ordinary event capture disabled. Desk discovers existing local projects and
can access native conversation records; no real account discovery during trial.

## Practical operator workflow: do not install either challenger yet

1. Use one verified owner Codex ChatGPT session in Orca, or the future
   separately qualified Nerve developer runtime. Workspace write/build/test;
   no unrestricted host permissions or inherited auth. Codex is sole task owner.
2. Codex proposes one bounded public-sanitized local review. Owner reviews
   the exact text/scope using the optional Nerve export (when qualified) or
   trusted CLI; import into the existing owner ledger and separately approve
   the exact digest. Do not grant Nerve browser or model output authority.
3. One disposable OpenCode worker, separate UID, network-none, fixed sole
   relay and dedicated expiring local-only key. No repo mount for ordinary
   reviewer, tools, MCP, plugins, nested agents, alternate providers, or
   parent transcript. One request and no replay; revoke key on every path.
   Existing SOCKET-PILOT.md proves the fixed E17 fixture only; no arbitrary
   browser text in that runner. The general source contract remains offline
   until its real trusted verifier/relay/key broker passes acceptance.
4. Return owner-reviewed findings to Codex. Codex independently accepts
   actual tests on its own worktree. Preserve a single task owner; never
   attach the same job to ClawTeam, AutoSwarm or native children. GPU work
   serial; fail closed if unavailable. Keep both optional free lanes out of
   this dispatcher until exact free lease/cost/isolation qualification.

## Challenger acceptance if a real bottleneck remains

Cross-CLI friction: trial AutoSwarm CLI first, no Desk, one synthetic child,
fresh isolated OS identity/home and no host credential environment or transcript
discovery. Explicit pinned native conservative policy, actual child argv
and effective permission verification. The source observed a Follow default,
which is not safety. Require one approved response and deny unrelated history,
secret canaries, arbitrary tools/provider switches, paid fallback, retries,
expired request, nested agent, duplicate task and cross-project records.
Native approval relay does not authorize external actions.

Parallel patch dependency friction: trial ClawTeam locally only, on one
disposable synthetic repository, separate worker process identities and
private homes/network. Explicit CLAWTEAM_SKIP_PERMISSIONS=false and
--no-skip-permissions, no real profile-test, verify harmless recorder output
before any agent. Two distinct branches/worktrees, terminal board read-only
from the owner; no web or MCP management tools. Verify timeout/cancel,
dependency completion, isolated state and no restart/replay.
No native children or AutoSwarm dispatcher on that same job.

Compare each candidate to one direct handoff and a three-step dependency
fixture (two independent patch sets + integration). Measure accepted patches/
hour, elapsed time incl tests, approval misses, context leaks, interventions,
recovery time, VRAM and RAM use. Fail immediately on any privacy/permission/
cost violation; adopt only if benefit reproducible. Neither trial is activated.

## Reproducible exact-source checks performed

In fresh detached checkouts of the above exact commits (no package installation,
agent execution, or real login), pure functions verified:
* ClawTeam NativeCliAdapter.prepare_command([codex], skip_permissions=True)
  contains --dangerously-bypass-approvals-and-sandbox; with False it does not.
  2/2 assertions.
* AutoSwarm permissions.launch returns no options for Follow; Codex ask returns
  workspace-write/on-request/user; full-access returns danger-full-access;
  OpenCode allow sets OPENCODE_PERMISSION=allow. 4/4 assertions.
* Project-Nyra current owner-handoff unittest suite: 26/26 passed.
  These are offline tests, not an operational orchestration result.

No new dispatcher/daemon is needed now. Finish the already scoped general
handoff path first. Retain AutoSwarm and ClawTeam as mutually exclusive
measured challengers, not additional default service layers.

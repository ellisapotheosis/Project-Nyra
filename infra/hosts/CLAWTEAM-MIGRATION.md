# Legacy ClawTeam: disabled for the revised reversible pilot

**Decision (2026-12-28):** Codex owns development tasks; Orca supervises;
the separate, scoped OpenCode process is the first provider handoff. Neither
ClawTeam nor AutoSwarm is a standing service. Do not attach one task to two
schedulers or enable either to bypass native approvals.

## Source audit against main d42c7b02

The two active-host `docker-compose.clawteam.yml` files are historical
overlays. Their original contents and the old image recipe are preserved
beside them as `*.historical.txt`; these are not deployable runbooks.

| Original source issue | Consequence / decision |
| --- | --- |
| Oracle primary declares a retired RTX3090Ti worker and a fallback replica | Invented availability/routing; not part of the current two-host AIO. |
| Worker overlay points to an obsolete direct Nexus router and legacy host-gateway LiteLLM port | Bypasses the intended isolated gateway policy. No stale endpoint in the disabled overlay. |
| Both publish unrestricted host ports, use restart unless-stopped, and assume HTTP `/health` | Risk of unreviewed board and automatic daemon startup. Health contract not established. |
| Dockerfile clones mutable upstream, installs editable, deletes cloned source, uses root, binds board to all interfaces | No reproducible source pin, potentially broken editable CLI and unsafe board availability. |
| Historical persistent volume names | Never attach, migrate, rename, or remove those volumes in this pilot. |

The revised compatibility paths cannot be used as a normal Compose service:
a disabled profile excludes implicit starts; unset guard variable blocks
Compose interpolation by design; even if supplied, explicit service selection
uses a refusing entrypoint, no published ports or mounted state, no network,
read-only filesystem, capabilities dropped and no restart. The image recipe is
intentionally unbuildable using scratch (no upstream installation or base pull).
A previously cached image is also denied by the Compose entrypoint. The
historical text copies preserve the old files for inspection, not execution.

**Never apply the disabled overlays to any existing live Compose project.**
Even changed source can cause recreation when applied to an old service label.
Do not set the guard variable to bypass the historical-path warning, run
`up`, run `down`, build, remove an image, change a volume or restart a daemon.
Current root Make/AIO entrypoints do not reference either old overlay; source
guard changes alone have no effect on any running daemon. To review original
files use a text viewer or Git history, not Compose.

## Upstream facts checked for the future narrow trial

- [HKUDS ClawTeam main at 01198332](https://github.com/HKUDS/ClawTeam/tree/01198332ef9270c32c5460b8a178f964fc0df451)
  (API-observed head, May 9 2026, MIT): this is the upstream orchestration
  project, not another project using the ClawTeam name.
- [Config](https://github.com/HKUDS/ClawTeam/blob/01198332ef9270c32c5460b8a178f964fc0df451/clawteam/config.py):
  permission skipping defaults on; the environment override is
  `CLAWTEAM_SKIP_PERMISSIONS`. [CLI adapter](https://github.com/HKUDS/ClawTeam/blob/01198332ef9270c32c5460b8a178f964fc0df451/clawteam/spawn/adapters.py):
  skip mode can append the Codex sandbox/approval bypass flag. A normal
  ClawTeam worktree does not provide OS, credential or network isolation.
  The [upstream README](https://github.com/HKUDS/ClawTeam/blob/01198332ef9270c32c5460b8a178f964fc0df451/README.md)
  documents file transport, subprocess backend, terminal board and
  `--no-skip-permissions`; do not assume actual arguments match the docs.
- [Board MCP tools](https://github.com/HKUDS/ClawTeam/blob/01198332ef9270c32c5460b8a178f964fc0df451/clawteam/mcp/tools/board.py):
  `board_overview` and `board_team` exist in source. Their installed
  registry and cross-project isolation remain unverified. Web board
  bind/auth/read/write routes are not qualified, so leave it off. Do not
  attempt a real built-in profile test until its permission behavior has
  been reviewed again.
- [HKUDS AutoSwarm main at d18c6ce](https://github.com/HKUDS/AutoSwarm/tree/d18c6ce975a17a32c4aef0b35ce945f9af1453fa)
  (API-observed head, Dec 24 2026): its
  [architecture](https://github.com/HKUDS/AutoSwarm/blob/main/docs/architecture.md)
  describes native agent delegation and potentially needing an escalation
  out of the Codex Windows sandbox. Its
  [workspace inventory](https://github.com/HKUDS/AutoSwarm/blob/main/docs/agent-workspaces.md)
  discovers registered native sessions. This overlaps with supervision and
  risks unrelated history. No escalation or history sharing to make it work.
  Cross-CLI handoff must first be demonstrated with the simple OpenCode path.
  A separate AutoSwarm trial is justified only by a measured bottleneck.

These are source observations, not installed versions, validated web
authorization, or a real delegation benchmark.

## Optional future migration gate (not an installation instruction)

1. Establish one owner and one disposable synthetic WSL2/Linux project.
   Snapshot current active process/ports, Git status, available CPU/RAM,
   and existing state without reading credential contents. No new scheduler
   if the baseline works and no measured gap exists.
2. Separately approve a pinned reviewed CLI build (including dependency
   hashes), disposable restricted OS users and fresh private per-project state
   with no host credentials, provider keys, old state or Docker sockets.
   Enforce gateway-only egress by OS policy; never trust a worktree for that.
3. Test with a fixed harmless subprocess recorder, not a genuine native agent.
   Set `CLAWTEAM_SKIP_PERMISSIONS=false`, pass `--no-skip-permissions` on
   supported spawn paths, explicitly select file transport/private state,
   and inspect actual effective child argv and sanitized environment.
   Deny all approval/sandbox bypasses, automatic trust, nested spawn and
   arbitrary executable discovery. No real CLI is launched until this passes.
4. Use a bounded, one-attempt three-step fixture: two independent patches,
   one parent integration test. Use different branches/worktrees and restricted
   process identities. Verify dependency gating, timeouts, cancellation,
   approvals and preserved failed diffs. Keep terminal board read-only.
   One GPU inference request at a time. Record accepted patches/hour,
   missed approvals, leaks, interventions, recovery time and compute/VRAM.
   Compare to the simple baseline below; keep Codex/Orca unless the
   challenger reproducibly improves outcomes without loss of isolation.
5. If AutoSwarm is warranted first, repeat with fabricated native histories in
   a separate user/home, explicit low-authority settings, no automatic
   cross-session sharing, no UI auto-discovery and identical acceptance tests.
   Stop if unrelated histories appear or approval/expiry/cancellation cannot
   be enforced. Desk/board and MCP integrations remain off by default.
6. Rollback by stopping only trial-owned foreground processes, revoking only
   trial keys and pairing, preserving diffs/state, and closing private tunnels.
   Revert the repository guard with a reviewed reverse patch only if the
   owner explicitly approves. Do not use an old daemon/project or delete
   persistent state as rollback.

## Offline tests now

From the root:

```bash
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s infra/hosts/worker-rtx5090/agent-pilot/tests -v
```

The historical-overlay regressions check the profile/interpolation gates,
entrypoint, no state/network/ports, non-buildable Dockerfile and lack of
references from canonical AIO/Make defaults. A trusted deterministic baseline
uses a fresh temporary Git repo with two distinct branches/worktrees, scoped
patches and parent-only cherry-pick/integration. A separate failed/cancelled
fixture keeps a failed diff and leaves integration unchanged. It is not a
real agent, scheduler, subprocess-identity or timeout/cancellation benchmark.
No model calls, daemon, installation, service, key, paid expense (observed
additional service/model spend: $0), or real host operation was involved.

# Separate owner-only Codex developer profile (inactive source candidate)

Codex is the primary development intelligence. Within an isolated, approved
development workspace it may read, edit, build and test without asking for
each routine operation. Outside that workspace the existing approval
boundary remains. Do not select OpenClaw's full/YOLO mode, which maps to
`danger-full-access` / `never`, not simply permission to edit the repo.

This is a source-only **fragment**, not a deployable OpenClaw gateway or
launcher. It intentionally references an unimplemented dedicated argv guard.
Do not append it to the existing native sanitized/read-only runtime. No port,
service, gateway token, real auth profile, deployment or model was created.

## Reviewed version and evidence

OpenClaw v2026.12.23 tag commit
`f21b3e01ff2dac6ced8f08fdf6cff23bbc95c108`, @openclaw/codex 2026.12.23
declares @openai/codex 0.180.0. Pinned source verifies the appServer enums
`workspace-write`, `on-request`, `guardian`, `user`, `agent` and stdio.
Its session permission mapping uses workspace-write for workspace/guarded
and danger-full-access for full. The vendor warns HOME is not isolated by
CODEX_HOME; inherited shell credentials and local plugins are a separate
risk. Current Nyra native fixed argv explicitly allows read-only and disables
shell_tool. Preserve that existing safety contract.

Primary sources:
- [Tagged Codex plugin schema](https://github.com/openclaw/openclaw/blob/f21b3e01ff2dac6ced8f08fdf6cff23bbc95c108/extensions/codex/openclaw.plugin.json)
- [Tagged sandbox/approval guidance](https://github.com/openclaw/openclaw/blob/f21b3e01ff2dac6ced8f08fdf6cff23bbc95c108/docs/plugins/codex-harness/approval-and-sandbox.md)
- [Tagged authentication and HOME isolation](https://github.com/openclaw/openclaw/blob/f21b3e01ff2dac6ced8f08fdf6cff23bbc95c108/docs/plugins/codex-harness/auth.md)
- [Tagged session permission mapping](https://github.com/openclaw/openclaw/blob/f21b3e01ff2dac6ced8f08fdf6cff23bbc95c108/extensions/codex/src/app-server/session-permission-policy.ts)
- [Official Codex sandbox guidance](https://developers.openai.com/docs/sandboxing)
- [Official Codex authentication](https://developers.openai.com/codex/auth)

## Target developer runtime (not deployed)

Use a new owner-only nonroot OS identity/container, separate HOME and
CODEX_HOME, dedicated worktree or clean clone approved for subscription data
handling (no borrowers, confidential code, secrets, Nyra art or actual
production records). Mount only the reviewed workspace and pinned build/test
tools; no parent home, SSH agent, Docker socket, host filesystem, privileged
network, secrets or production data. A normal linked Git worktree's .git
pointer can lead to shared repository metadata: do not mount parent Git
storage into the container. Prefer an isolated clean clone, or qualify a
separate disposable repository/worktree pair with self-contained metadata.
Use owner-reviewed offline dependency caches; dependency/network/production
changes remain separately authorized. Preserve actual sandbox enforcement;
do not weaken Docker/WSL/kernel/AppArmor in order to make startup succeed.

Use the exact independently qualified Codex 0.180.0 binary for the native
gateway candidate (pin artifact hash, architecture and immutable mount before
activation), and root-controlled candidate config and requirements file inside
that separate runtime. The requirements file is only for the isolated runtime
/etc/codex/requirements.toml, never the host. Verify actual effective sandbox
and reviewer at both thread/start and turn/start/resume; reject a session
request for full. The fragment specifies a separate fixed stdio launcher
that must enforce flags, working directory, immutable config/requirements,
sanitized process environment and exact model catalog. It is **not present**
and the fragment cannot start. Verify native shell_tool and sandbox
compatibility on a disposable repository; vendor's doctor documents
Bubblewrap/userns failure modes. Do not weaken sandbox on failure.

Use official ChatGPT login directly in that dedicated identity: native
Codex login/status in the dedicated CLI home (Orca), or supported OpenClaw
owner login in the distinct developer gateway's owner-only auth context.
Do not copy existing OAuth/auth.json from Native Nerve or a personal
computer. No API key/provider override, no extra subscription profile
fallback, no paid credits; verify exact account type, current model catalog,
available included quota and deny exhausted subscription. Login is the
owner's approval step. Keep only necessary auth-host proxy connectivity;
ordinary build/test subprocesses cannot reach network. Check actual IPv4,
IPv6, direct and proxy bypass and denied host files with synthetic markers.
Mount caches read-only or isolated scratch. Do not infer isolation from
configuration or a typed receipt object.

## How to use Nerve vs Orca

**Existing Nerve** dropdown selects which agent answers in an existing
guarded session. It does not grant development tools or coordinate other
models. Keep the private local and subscription sanitized text-only
profiles as-is. The optional owner handoff preview/export remains inactive.

**Orca / direct Codex** is the simpler initial coding workflow: open a new
session in the approved isolated worktree, use native ChatGPT sign-in, verify
the exact account/model, and run the fixed workspace-write/on-request profile.
The static plan uses the official CLI flags; the owner invokes only after
real isolation qualification. Normal source editing and build/test commands
stay within the workspace. Approvals outside the worktree remain separate.
Do not treat shared parent transcript or private files as sanitized data.

**Future Nerve Developer** is a separate owner-only private origin/gateway,
not another default global scheduler or dropdown model. A separate
authenticated gateway binds one exact owner session key to the developer
runtime and sole permitted workspace; no public routes, no broad ACP,
OpenClaw host shell, plugin or computer-use tools. Its session owns one
development task. Only the native Codex shell is proposed; actual
OpenClaw/Codex sandbox/approval behavior must be proven on the pinned build,
and if the deny-all gateway tool profile blocks it, do not loosen the
existing gateway. Use Orca instead until the narrowly scoped surface is
verified. No transcript import or concurrent writes to Orca's thread.
Use native auth catalog, not an arbitrary model ID from the browser.

For local delegation, Codex proposes explicit reviewed public-sanitized
bounded tasks. The source-only owner-handoff ledger/import/runner remains
the sole task authority, and worker gets only its dedicated expiring
LiteLLM key permitting nyra-local and /v1/chat/completions, RPM1, parallel1,
no repo/files/tools/MCP/provider choice or parent history. Local model is
not primary orchestration; GPU requests run serially. General live runner
is still blocked pending independent isolation/credential/health
qualification; the actual E17 handoff was fixture-specific. Keep
OpenRouter and OmniRoute disabled for this developer broker until exact
free-provider admission, zero billing, explicit lease scope and negative
tests are independently verified. Never select paid fallback when Glimmer
is offline; owner may continue with native Codex within included quota.

## Acceptance before activation

1. Real nonroot owner runtime with isolated mounts, no host credentials,
   independently pinned executable; inspect effective args/config.
2. Owner login and account/model quota verified; denied API fallback.
3. Synthetic code fixture: read/write/build/test within worktree; deny host
   canary read/write, alternate cwd, symlink traversal, shell-network
   direct/proxy bypass, arbitrary MCP, root escalation, native full mode.
4. Owner-approved separate Nerve session/origin and auth negatives; exact
   private connection and role, no secret/transcript disclosure, idle/cancel
   and restart proof. Stop only dedicated development trial on failure.
5. One synthetic bounded local handoff, exact backend receipt, owner review,
   deterministic independent acceptance, mandatory revocation and zero
   paid attempts. Do not require live workers for continued native coding.

`PYTHONDONTWRITEBYTECODE=1 python3 -m unittest -v` tests the exact templates,
rejects overrides (danger-full-access, never, API auth, extra model, network,
alternate writable roots, ACP) and validates mock receipt fields. It does
not launch anything or prove actual isolation. No real model, auth, host,
GPU, endpoint or paid request was used.

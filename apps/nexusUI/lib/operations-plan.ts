/**
 * Intended operating responsibilities, not live observations.
 * Never derive readiness for these systems from the LiteLLM readiness probe.
 */
export const operationsPlan = [
  {
    id: "codex",
    name: "Codex",
    role: "Principal development intelligence",
    placement: "Owner workstation / approved remote session",
    state: "unverified",
    boundary: "Official personal subscription sign-in; no shared login or extracted credentials.",
    acceptance: "Verify mixed-model delegation with a synthetic task and separate gateway authorization.",
  },
  {
    id: "litellm",
    name: "LiteLLM Admin",
    role: "Model, MCP and skill policy",
    placement: "Oracle VPS · private admin UI",
    state: "unverified",
    boundary: "Admin keys remain with the operator; virtual keys scoped by role. No paid fallback.",
    acceptance: "Verify database-backed configuration, least-privilege keys, tool restrictions, and fail-closed routing.",
  },
  {
    id: "orca",
    name: "Orca",
    role: "Human supervision",
    placement: "Desktop / mobile; optional private remote runtime",
    state: "unverified",
    boundary: "Owner-access sessions only. Prefer private connectivity; no new global scheduler.",
    acceptance: "Confirm remote sessions, worktrees, mobile approval and target architecture compatibility.",
  },
  {
    id: "clawteam",
    name: "ClawTeam / OpenHarness",
    role: "Bounded team execution",
    placement: "Development worker; task board on private interface",
    state: "unverified",
    boundary: "One task lifecycle owner, isolated worktrees and local/free worker credentials.",
    acceptance: "Test a bounded synthetic task, cancellation, timeout, and private board visibility.",
  },
  {
    id: "openclaw",
    name: "OpenClaw",
    role: "Persistent operational assistant",
    placement: "Oracle gateway; optional paired laptop node",
    state: "unverified",
    boundary: "Private local inference only for screenshots or PC files; no unrestricted computer access.",
    acceptance: "Prove scoped tool permissions, owner confirmations and denial when laptop inference is unavailable.",
  },
  {
    id: "worker",
    name: "Ollama worker",
    role: "Shared local inference",
    placement: "RTX 5090 Laptop",
    state: "unverified",
    boundary: "One resident model; measured VRAM headroom; no cloud fallback for private workloads.",
    acceptance: "Measure load, context, tool calls, concurrent behavior and offline recovery.",
  },
  {
    id: "creative",
    name: "Nyra creative pipeline",
    role: "Character reconstruction and motion",
    placement: "RTX 5090 Laptop · local assets",
    state: "unverified",
    boundary: "Private sheets, one GPU-intensive reservation at a time; no paid or cloud asset generation.",
    acceptance: "Verify mesh, rig, animation, GLB validation and mobile rendering before homepage swap.",
  },
] as const;

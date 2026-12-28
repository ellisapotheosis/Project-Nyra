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
    acceptance: "Verify native subscription sign-in, one sanitized separate OpenCode handoff, and parent-run tests.",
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
    id: "opencode",
    name: "OpenCode V2",
    role: "Isolated bounded model handoff",
    placement: "Development worker; separate identity and gateway-only egress",
    state: "unverified",
    boundary: "Synthetic allowed input only, one scoped model key, no nested agents or inherited tools.",
    acceptance: "Prove one real agent review, verified backend selection, timeout and independent Codex tests.",
  },
  {
    id: "openclaw",
    name: "OpenClaw",
    role: "Persistent operational assistant",
    placement: "Oracle gateway · text-only private canary",
    state: "unverified",
    boundary: "Dedicated local-only key; text-only synthetic testing, no node pairing or PC tools.",
    acceptance: "Prove private session isolation, key revocation and denial when laptop inference is unavailable.",
  },
  {
    id: "worker",
    name: "Local inference worker",
    role: "Shared local inference",
    placement: "RTX 5090 Laptop",
    state: "unverified",
    boundary: "One resident model; measured VRAM headroom; no cloud fallback for private workloads.",
    acceptance: "Measure Ollama first; compare a pinned candidate only after drain and rollback checks.",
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

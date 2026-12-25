# Nyra recovery: first app candidate and PR decisions

Use GitHub main for this candidate and compare with the authoritative laptop checkout before deploying. The repository is public. No real credentials belong in commits or preview builds.

## App placements

| Surface | Staged placement |
| --- | --- |
| Nyra classic marketing | `apps/projectnyra-landing` at `projectnyra.com/`; main content is prerendered instead of waiting for hydration. |
| Nyra spatial marketing | `apps/projectnyra-landing` at `projectnyra.com/3d`; CSS perspective plus the four portraits preserved from [#936](https://github.com/ellisapotheosis/Project-Nyra/pull/936). This is not a WebGL scene. |
| RateHunter classic | `apps/ratehunter` at `ratehunter.net`; a visible link leads to the existing spatial branch. |
| RateHunter spatial | `apps/ratehunter-3d` at `3d.ratehunter.net`; existing return link stays. |
| Broker app | `apps/projectnyra` at `app.projectnyra.com`; do not replace its auth or routes with a marketing donor. |
| Gateway operations | `apps/nexusUI` is read-only status and inventory. Configuration and credentials belong in the separate private LiteLLM Admin UI. |

GitHub exposed 85 branch refs during intake. The strongest donors inspected were
`feat/3d-landings` at `6c957d8` (partial source tree, Neonblade dependencies),
[#936](https://github.com/ellisapotheosis/Project-Nyra/pull/936) at `57f7811`
(selective landing/artwork donor; do not import its unrelated lock), and
`codex/webapp-guidance-proxy-cleanup` at `42f38a5` (historical cockpit;
evaluate isolated broker/ops features before carrying old auth or packages).
No wholesale donor merges, no new asset sent to an external renderer, and no
claim that every branch's content is useful. Real-time 3D and broker visual
restoration need a second preview with agreed design and reviewed asset licenses.
This candidate does not add any private application or operational links to public pages.

## PR disposition

- #940, #943, #945: Windows path portability, local fonts, archive/docs; merged independently.
- #941: tested lock repair; merging also triggers the Project Nyra Pages release. Hold until that deployment is approved or independently gated.
- #936: selective donor; replace unsafe lock carryover rather than merging as-is.
- #937: conflicting, 282-file Skills Hub/Oracle change; has migrations and publication, not a wholesale merge. Do not republish or alter the live DB to reconcile it.
- #938 and #939: one-line Lighthouse/Wrangler upgrades in production deployment definitions, which can trigger their respective Pages jobs on merge. Group with tested deployment changes; not routine no-impact merges.
- #942: Python fixes can be separated from the failing OpenClaw build and Pages changes; do not bypass plugin trust.
- #944: validated staging split, but an image build matrix is not fully green and neither host is connected.
- #839: older composite routing and secret-sidecar design; its Secret scan failed and it overlaps current routing. Do not merge wholesale.

## Upstream candidates, not deployed

- [LiteLLM v1.114.0](https://github.com/BerriAI/litellm/releases/tag/v1.114.0): current stable candidate. Verify the image and architecture, backup/rollback of the state database, UI auth and a least-privilege key before enabling. Keep [MCP allowlists](https://docs.litellm.ai/docs/mcp_control) private and validate a no-grant denial. [Skills Hub](https://docs.litellm.ai/docs/skills_gateway/access) publication is public by default; validate private access and migrations before importing. Route private work only to an authorized local backend with no cloud fallback.
- [OpenClaw v2026.12.13](https://github.com/openclaw/openclaw/releases/tag/v2026.12.13): current stable candidate. Keep the gateway private; test policy and node-local approvals before pairing the worker. The existing memory plugin trust failure is not solved by a newer version number.
- [ClawTeam](https://github.com/HKUDS/ClawTeam): CLI coordinates tasks; the upstream board is a monitoring UI, not the Nyra Nexus console. Verify the board exists and binds privately in the exact installed version before using it.
- [Qwen4-35B-A3B](https://huggingface.co/ggml-org/Qwen4-35B-A3B-GGUF): approximately 32.9 GB for Q4_K_M on disk, before runtime memory; Q2_K is still roughly 27.9 GB. Do not flip the default route. Evaluate text-only llama.cpp hybrid placement, 4K then 8K context, concurrency one, and compare with the baseline using actual VRAM/RAM, first token, generation rate, tool-call round trip, stability, and recovery. A [reported auto-fit interaction](https://github.com/ggml-org/llama.cpp/issues/33908) warrants checking actual placement and runtime revision. No laptop measurements in this review.

## Local checks

The Nyra marketing, RateHunter, and Nexus Next builds ran using already installed dependencies from the repaired-lock checkout; this was not a new frozen installation of main. Nexus build completed but reported the existing TypeScript 7/ESLint incompatibility. Local tests cover route links, artwork presence, and mock gateway probe denial/redirects; run `node --test tests/landing/*.test.mjs`. Do not consider local builds proof of domain, auth, deployment, or live gateway behavior.

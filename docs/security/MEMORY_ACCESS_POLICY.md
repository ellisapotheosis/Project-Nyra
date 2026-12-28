# Memory access policy

> **Revised development pilot (2026-12-28):** general agents are read-only plus candidate submission, never approve/update/forget, raw datastore access or cross-purpose handoff writes. Authenticated owner and the existing verified policy writer alone authorize approved, low-risk preferences. No route is eligible until server-side tenant/user/purpose/role identity, current consent, expiry, correction and deletion checks are verified. Keep memory tools disabled in the initial agent pilot. See [the memory pilot audit](../ai-orchestration/MEMORY_PILOT.md). The historical policy below does not grant these capabilities to the revised pilot.

General agents receive only curated memory operations: `search`, `get_context`, `add_candidate`, `approve`, `update`, `forget`, `entities`, `graph`, `handoff.get`, `handoff.write`, and `project_context`.

They do not receive raw Redis/FalkorDB commands, Qdrant administration, Postgres access, Mem0 configuration mutation, Letta agent creation, or OpenMemory administrative credentials. Writes are classified for privacy, deduplicated, assigned importance, and attributed to project/user/agent scope before Mem0 persistence.

All services are private-network-only. Public access, if needed, terminates at Cloudflare Access/Portal and uses least-privilege policies. Secrets are references only and follow `/hosts/shared`, `/hosts/<host>`, or `/shared` taxonomy without committing values.

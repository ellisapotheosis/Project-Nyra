# Edge-only synthetic vLLM pilot (not deployed)

The observed Windows/WSL vLLM endpoint at port 8000 is already reachable from
a worker Docker container through host.docker.internal. This candidate
reuses that endpoint without creating, stopping, restarting, or managing any
model process. The existing Ollama AIO is unchanged. Do not activate the
candidate while port 21435 is occupied or when Docker daemon ownership is
unresolved. No image pulls, model downloads, Tailscale or ACL changes are
authorized by this document. The pin matches the existing AIO image lock.

The candidate binds host loopback 21435 only, allows authenticated
GET /v1/models and POST /v1/chat/completions only, bounds request bodies,
strips common gateway/provider credential headers, and uses one fixed
upstream without retry or alternate fallback. The default is the observed
vLLM endpoint, host.docker.internal:8000. The alternate override selects
host.docker.internal:21436 for a future separately approved Glimmer runtime.
It does not run or switch Glimmer. Only one candidate edge should be present;
neither configuration starts a model. Use exact model ID from the catalog,
not a guessed model name.

This is not a private or customer-data qualified route. Docker host mapping
and loopback publishing do not prove egress isolation or exclusivity of the
upstream. Keep it synthetic-only until separate live transport, device,
auth, egress, and data-boundary approval. Neither credential forwarding to a
cloud nor native Codex mixed-catalog is needed here. Verify the expected
backend is the process actually listening on the chosen host port. Use existing
private AIO token injection, not a new secret exchange or printed key.

## Offline checks

From the repository root:
```bash
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s infra/hosts/worker-rtx5090-aio/tools -p test_vllm_edge.py -v
# For actual local mock HTTP tests only, use a checksum-verified Caddy 2.11.9:
NYRA_AIO_CADDY_BIN=/verified/cloud/test-only/caddy PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s infra/hosts/worker-rtx5090-aio/tools -p test_vllm_edge.py -v
```

## Conditional runtime acceptance

First resolve ownership of the running daemon and existing model; independently
verify intended context/host, port availability, cached image digest, model
identity and resources. Do not run startup without separate approval.
Render with the existing ignored private worker environment in a trusted
context, using `config --quiet` only. Never print resolved Compose or secrets.

```bash
cd infra/hosts/worker-rtx5090
docker --context VERIFIED_CONTEXT compose --env-file .env.aio.local -f docker-compose.vllm-edge-pilot.yml --profile vllm-edge-pilot config --quiet
# Only with the separate edge-pilot approval and verified daemon:
docker --context VERIFIED_CONTEXT compose --env-file .env.aio.local -f docker-compose.vllm-edge-pilot.yml --profile vllm-edge-pilot up -d --no-deps --pull never inference-edge
```

Use accepted private operator probes: unauthenticated and invalid keys denied,
all nonallowlisted paths denied, authorized catalog matches the actual
vLLM model ID, synthetic bounded one-request chat returns, no provider or
gateway credential headers reach the backend. Test backend unavailability
using an isolated mock first; no deliberate stop of the live model. Test
streaming, cancellation and controlled worker loss only when approved.
A 404 on an unauthorized route is intentional. No public DNS or Tailscale
Serve registration in this phase.

For the alternate, only after a separately approved serial model switch and
verified rollback process, add
`-f docker-compose.glimmer-edge-pilot.override.yml` after the base file.
Verify the new backend is directly reachable on the controlled 21436 port,
has exact expected identity and passes its own benchmarks. Do not run both
models concurrently. Keep the previous Caddy config as rollback; changing
the candidate edge requires separate deployment approval.

For rollback stop only the approved candidate project's inference-edge service
using the same explicit context and manifest(s); no broad down or volume
operation. Original model process, baseline AIO, and Oracle gateway remain
unmodified.

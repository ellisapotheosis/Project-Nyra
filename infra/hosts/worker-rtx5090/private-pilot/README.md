# Laptop-only isolated inference candidate (inactive)

This is a separate test profile, not a replacement for the working 21434/21435
worker. No production volumes, user home, host sockets, external routes or
provider credentials are mounted. It publishes only loopback 14002; the raw
Ollama port remains unpublished. Both containers attach only to the internal
bridge; IPv6 is disabled in its definition. **Compose isolation and disabled
IPv6 are not measured egress enforcement**. Do not use sensitive data or start
this profile on any host before qualification. The gateway has no database or
member-key management; it is owner-only synthetic test traffic. It must not be
attached to hosted Codex/Orca, the Oracle control plane, or an externally
accessible network. No chat history or memory service is enabled.

Preflight before requesting approval:

- Measure GPU/host/disk using the creative pipeline's inventory. Confirm the
  verified host/daemon identity, local Docker Engine and published-port behavior,
  and vacant 14002. Inspect exact reviewed image digests and platform signature.
- Confirm baseline GPU service and creative jobs can be drained safely during a
  separately approved window. A cooperative ledger reservation alone cannot stop
  an unrelated process from reloading a model. Check active inference and GPU
  processes, then keep the baseline stopped throughout this test; no GPU sharing.
- Prepare a separate ignored mode-0600 `.env.private-pilot.local` from the
  template, with a new independently generated owner-only synthetic key and exact
  `openai/<installed-local-model-tag>` from a verified artifact. No cloud tag,
  URL, model wildcard, external API key or inherited credential. Use only the
  dedicated test volume, staged separately after disk and artifact review; do
  not copy the entire live home or move its volumes.
- Verify IPv4/IPv6 and DNS denial with synthetic endpoints from both containers;
  verify the Docker daemon/host cannot be reached via the bridge gateway or
  published services. If loopback publication is inaccessible on this engine,
  do not broaden the bind or network. Establish a tested private alternative.

After explicit owner approval, from the actual worker checkout (not cloud):

```bash
cd infra/hosts/worker-rtx5090
# The exact-model argument is from the separately verified installed inventory:
git check-ignore --quiet .env.private-pilot.local
python3 private-pilot/private_preflight.py --env-file .env.private-pilot.local \
  --expected-model openai/VERIFIED_LOCAL_MODEL_TAG
# Do not print the resolved config or any environment values.
docker compose --env-file .env.private-pilot.local \
  -f docker-compose.private-pilot.yml --profile private-pilot config --quiet
# Only after verifying model volume, baseline drain and external egress gates:
docker compose --env-file .env.private-pilot.local \
  -f docker-compose.private-pilot.yml --profile private-pilot up -d --pull never
```

Check unauthenticated/bad-token rejection and exact model catalog. Send one
synthetic, bounded known-answer request; prove the actual backend and verify
no unexpected URLs, credentials, inference callbacks or persistence. Test
attempted override, private canary leakage, timeout and worker absence with no
replay. Even after a successful smoke, no real private data until independently
verified isolation, member-level scope and deletion/retention acceptance.

Rollback only this project (with the same verified Docker context):

```bash
docker compose --env-file .env.private-pilot.local \
  -f docker-compose.private-pilot.yml --profile private-pilot stop
```

Close the private client and retain the new test volume until disposal approved;
restore the known-good baseline only after GPU memory recovery. No `down -v`,
no model or live volume deletion. Images are reused immutable AIO pins; `pull_policy:
never` ensures missing images fail instead of fetching. Model transfer and any
baseline pause are separate approval items, not automated commands.

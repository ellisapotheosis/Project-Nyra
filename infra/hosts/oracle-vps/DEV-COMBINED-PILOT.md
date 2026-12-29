# Isolated DEV gateway: local + voice + scoped free trial
This is an opt-in, reversible pilot, not the existing control-plane gateway or production deployment. Do not select it from default Make targets. No production DB, volumes, keys, public DNS, Pages, or legacy router are changed.

## Verified scope
- The worker's authenticated private HTTPS OpenAI-compatible endpoint is the only generative local backend. Obtain its actual model catalog and independently verify TLS, bad credentials and a synthetic completion before rendering. `NYRA_DEV_LOCAL_ALIAS=local-glimmer` is optional and uses the same exact worker, not another resident model.
- Local aliases and the speech lane do not share virtual keys. The local agent key uses `models:["nyra-local"]`, explicit `allowed_routes` for required completion/model-list routes only, `object_permission.mcp_servers:["no-mcp-servers"]`, no agents, skills, or other capabilities, bounded duration/RPM/concurrency, and revocation. For voice use the narrow separate speech key contract in DEV-VOICE.md.
- The optional free lane is deliberately not a generic inference service. The fixed public synthetic fixture has one exact provider/model/endpoint and strict guard. A prior authorized trial was refused by the provider, with no usable response, no new spend, and no retry. The relay is disarmed. Do not retry, purchase credits, arm the relay, enable fallback or enable a general provider until the account, exact current endpoint pricing, and policy are independently approved. The default renderer does not configure free cloud.
- The DEV DB is independent. Persistent Chat is deliberately enabled only by this isolated combined renderer to test synthetic retention/deletion. Artifacts publication is disabled explicitly. The pinned gateway advertises a built-in artifacts MCP metadata entry when connected to its DB, even disabled; deny ordinary agent MCP with `no-mcp-servers` and narrow route grants. A fixture key must explicitly allow only its synthetic tool and block artifact tools, and prove that no unexpected tool is listed before a call.
- Nexus is a private read-only UI plugin, distinct browser origin. `--nexus-loopback` deliberately makes the registration file-owned and exact: `http://127.0.0.1:13016`, parent gateway `http://127.0.0.1:14001`. Without this flag no plugin is configured. A tested live database registry update did NOT survive recreation, so file-owned registration is necessary. No cloud proxy or public Pages changes. Use the verified owner ID from an authenticated admin UI session; owner ID and scoped key stay in ignored env, never in source. See NEXUS-PLUGIN.md.

## Operator setup and recovery
Use an approved local checkout, Docker context verified for Oracle, and owner-only files. Confirm no in-flight requests, active GPU job, or pending user task before a pilot recreate. Do not start production services or change production DB. Copy example templates only when the destination is absent; fill credentials through the user's private on-host process, never put them in source or paste in chat.

```bash
cd infra/hosts/oracle-vps
umask 077
python3 tools/dev_gateway.py check
python3 tools/dev_voice_free_gateway.py render --nexus-loopback  # fresh file only
python3 tools/dev_voice_free_gateway.py check --nexus-loopback
```

The authoritative generated combined file is ignored and mode0600. On the pinned image the model process is nonroot; a host mode0600 owner file is not directly readable by that container UID. Keep the original private; use a byte-identical mode0644 **copy of nonsecret environment references/source only** inside an owner0700 runtime directory. Never copy an actual .env or key. Verify the content contains only config references, not any secret values; verify exact hashes. A portable local binding overlay replaces the single config mount and makes callback source files readable without broad filesystem permissions:

```bash
runtime="$HOME/nyra-dev-pilot-runtime"  # new, owner-only directory
install -d -m 700 "$runtime"
install -m 644 .env.dev-voice-free-config.local "$runtime/config.yaml"
install -m 644 tools/free_guard.py "$runtime/free_guard.py"
install -m 644 tools/free_policy.py "$runtime/free_policy.py"
cmp .env.dev-voice-free-config.local "$runtime/config.yaml"
cat > "$runtime/binding.yml" <<EOF
services:
  model-gateway:
    volumes:
      - type: bind
        source: $runtime/config.yaml
        target: /app/nyra-dev-litellm.yaml
        read_only: true
        bind: {create_host_path: false}
      - type: bind
        source: $runtime/free_guard.py
        target: /app/free_guard.py
        read_only: true
        bind: {create_host_path: false}
      - type: bind
        source: $runtime/free_policy.py
        target: /app/free_policy.py
        read_only: true
        bind: {create_host_path: false}
EOF
chmod 600 "$runtime/binding.yml"
```

The assistant-private external network must already be verified as internal and dedicated to this pilot; do not create it on a different host or attach unrelated services. The free relay directory is owner0700, guard socket can be absent (fail closed); never arm a relay as a startup step. The guard is one shot and not a route for real workloads.

```bash
relay="$HOME/nyra-free-relay" # verified separate owner0700 directory, no armed relay
dc() {
  env -i HOME="$HOME" PATH="$PATH" NYRA_FREE_RELAY_DIR="$relay" \
    docker --context default compose \
    --env-file .env.dev-gateway.local --env-file .env.dev-voice.local \
    --env-file .env.dev-free.local \
    -f docker-compose.dev-gateway.yml -f docker-compose.dev-voice.yml \
    -f docker-compose.dev-assistant.yml -f docker-compose.dev-voice-free.yml \
    -f "$runtime/binding.yml" "$@"
}
dc config --quiet
# Inspect the effective structure in a private process: exactly one config mount,
# only loopback gateway14001, no sidecar ports, DB/voice/free internal networks,
# assistant-private external+internal, OpenRouter key in guard only. Never print config.
# For approved maintenance of existing pilot (DB/voice/guard stay running):
dc up -d --no-deps --force-recreate model-gateway
dc ps
```

Use the exact previously verified binding path if recovering an existing pilot. Keep previous config bytes and binding for rollback; recreate only model-gateway with that known-good binding, never delete volumes. Stop the optional pilot without removing volumes or unrelated networks. To remove an isolated trial fixture, revoke exact keys, unregister only the fixture, stop its container and detach only its trial network.

## Private owner UI and tests

From the owner's device, use a verified SSH host alias and strictly checked host key:

```bash
ssh -N -o ExitOnForwardFailure=yes -o StrictHostKeyChecking=yes \
  -L 127.0.0.1:14001:127.0.0.1:14001 \
  -L 127.0.0.1:13016:127.0.0.1:13016 "$NYRA_VERIFIED_ORACLE_SSH_ALIAS"
```

Visit `http://127.0.0.1:14001/ui` in owner browser, sign in with the verified private DEV account, then select Nyra Nexus. Direct Nexus visits must present only the sign-in shell; genuine owner claim is short lived and accepted, nonowner/expired/tampered claims rejected. A custom Tailnet HTTPS port can be used only after actual end-to-end private TLS + authorization. A prior two-port test timed out despite registered private listeners; exact Serve config was restored, so do not infer remote iPhone access or widen ACLs from that test.

Use nonadmin separate local-only UI identities for synthetic Chat; never give agent the admin key. Verify exact model allowlist, new Chat create/list/read/delete, owner-vs-second-user isolation, actual synthetic turn, stored history and cascade deletion. Do not enable durable real borrower chat or remote/public sharing. Skill Hub private draft only: pinned standard `1.115.1` admin upload defaults to enabled/public, cannot atomically create private catalog entry; use nonadmin draft submission, owner-only archive retrieval, second user denial, public catalog absence and withdraw. Do not approve/publicize or use import/scan providers.

```bash
(cd tools && PYTHONDONTWRITEBYTECODE=1 python3 -m unittest -v \
  test_dev_gateway test_dev_voice_gateway test_dev_free_gateway \
  test_dev_voice_free_gateway test_free_guard test_fixed_connect)
(cd tools && PYTHONDONTWRITEBYTECODE=1 python3 -m unittest -v \
  test_mcp_pilot_fixture test_mcp_pilot_probe)
```

For actual MCP use a dedicated fixture-only internal network, no published port, separate upstream bearer token, no direct agent connectivity. SDK 1.x and 2.x compatibility is explicit; the pinned gateway image contains SDK 2.3.0. Aggregate REST denial in this release can wrap a 403 in HTTP200 error JSON; the probe accepts only the exact legacy access-denied response in conjunction with an independent single-server HTTP403 access_denied. Generic empty/error responses are never authorization proof.

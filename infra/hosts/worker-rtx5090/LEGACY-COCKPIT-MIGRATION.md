# Historical worker cockpit and model-switcher overlays

The active temporary topology is the private Oracle Nerve/OpenClaw control
plane, authenticated DEV LiteLLM gateway, and worker-local Glimmer runtime.
Codex remains the development task owner. Do not activate duplicate Nerve,
OpenClaw, model gateway, model switcher or memory writer on the worker.

The following old paths are compatibility tombstones, not deployment inputs:

- `docker-compose.nerve-local.yml` and `docker-compose.nerve.yml`: obsolete
  routing addresses and/or aliases, broad binds, mutable images, privileged
  master-key fallbacks, and conflicting assumptions about OpenClaw memory.
- `docker-compose.model-switcher.yml`: legacy endpoint changes a JSON
  selection rather than loading and qualifying a model. The server has no
  meaningful authentication boundary, and the old Compose fallback could
  serve a static directory. It is not a production model lifecycle owner.

The exact originals are preserved in adjacent `.historical.txt` files.
Repository consumers of these Compose paths were historical documentation
and the archived distributed-host layout, not the active temporary AIO launch
targets. Do not merge the tombstones into a running Compose project: the
required diagnostic interpolation stops normal startup; even an explicit
service selection has no real workload, no pull, no access mounts,
no published endpoints, no credentials, no network, and a non-existent
entrypoint. No environment value is requested for the disabled path.

For a future distributed restoration or an approved switcher trial, prepare
a new reviewed host-specific overlay; inspect the original only as historical
evidence. Use the current isolated private gateway, role-specific scoped keys,
and the operator-authorized drain/stop/recovery/admission procedure in
[VOICE-CONTEXT-SWITCHER-PROPOSAL](glimmer-pilot/VOICE-CONTEXT-SWITCHER-PROPOSAL.md).
A Tailscale-only UI is not authority to load a model, select paid fallback,
or start a competing agent scheduler.

These are source-only safeguards. No running containers or persistent data
have been removed. The historical files and underlying implementation are
retained; actual host listeners and service inventory still require an
independent live audit. Do not manually launch the archived switcher server.

Compose references: [required interpolation](https://docs.docker.com/reference/compose-file/interpolation),
[profile activation and explicit targeting](https://docs.docker.com/reference/compose-file/profiles/).
The static tests verify exact history hashes and the inert manifest structure;
Docker runtime enforcement has not been verified on an accessible host.

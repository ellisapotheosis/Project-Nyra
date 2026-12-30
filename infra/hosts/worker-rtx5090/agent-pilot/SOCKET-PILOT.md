# Socket-isolated OpenCode local pilot (opt-in, no paid providers)

Current upstream stable was v2.6.7 at review; this canary stays on the independently
reviewed immutable **v2.6.6** release commit `bd15a6c20e7fc1af357e209f5627f184e644c40c` (MIT).
Official GitHub release metadata: ARM64 archive 128178443 bytes/SHA256
`503b9673ef2d38ff0ac9253388b9eb51a239d7d11af2fc8388d9872e0a67bba2`;
x64 130344867 bytes/SHA256
`66c939505a2f03124afbe472501be419ab12c41458563ae09932c8bc6aa5072e`.
Publisher SHA256SUMS asset itself SHA256
`be863e60797a7e161b3f9432f0fb9d896fe3cea6feae67027934fb1437f507e6`.
Archive checksum verifies integrity; commit is unsigned, no signature attestation claimed.
Download from official immutable tag only; require single regular archive member
`opencode`, no symlink, device, paths or extra files; calculate actual extracted
binary SHA256 separately and protect via root ownership and read-only bind.
Relevant reviewed advisories: GHSA-6rrh-crf8-pfvx fixed 2.2.6 (affected 2.x);
GHSA-632h-h47v-g4x4 patched 1.18.22 and older 1.x GHSA-c83v-7274-4vgp,
GHSA-vxw4-wv6m-9hhh. Do not expose HTTP UI/server or enable npm updater.

Actual x64 CLI synthetic local mock verified exact `opencode v2.6.6` version,
`--standalone run --format json --model nyra/nyra-local --archived --title TASK`.
Without a fixed title, the tool made **two** POSTs including title generation.
Explicit title gives one POST and one NDJSON step in the mock. The strict parser
rejects retry, tool, background wait, unexpected event, session/message mismatch,
non-stop finish, duplicate JSON keys and unaccepted fixture output. This does not
prove live provider output or cost.

Host actual Oracle DEV gateway is still governed by its own approval and
verification; use only the independently scoped virtual key, no master key.
The gate runs as owner in a new 0700 directory, reserves a lease in a new
0600 attempt.ndjson, and accepts only Unix peer UID10001. It accepts precisely
one actual pinned CLI request shape containing the exact synthetic E17 prompt,
reconstructs the system and user messages from the reviewed synthetic fixture,
sets the token ceiling/low reasoning, and sends the gateway bearer to
`127.0.0.1:14001/v1/chat/completions`. No network access or new listener on
host TCP ports. The absolute per-connection deadline is capped by the overall
160-second lease, including incomplete headers/bodies and upstream reads.
Relay stop cancels outstanding sockets before reaping. Response streamed by
gateway is bounded and forwarded through
the socket; no retries, provider/model overrides, tools, or arbitrary destinations.
No model request in this file is executed automatically.

## Actual container gate

Use the pinned official Python ARM64 image
`docker.io/library/python@sha256:251373b7c475f5f42f495b820558fab766b6fda7965d759d25db2f27ebbcc617`
(Python 3.13.18 slim-bookworm, 43,840,189 compressed layer bytes, digest verified
against official registry). Only activate with available RAM/disk, actual
verified Docker context, no overlapping checkout or host service.

Create a fresh owner-only root outside the repository (mode0700). Under that
root, create a separate source-only `$PILOT` directory (mode0755) containing
only the reviewed `handoff.py`, `worker_runner.py`, `preflight.py`,
`socket_pilot.py` and `opencode.local.json.example` files (mode0444). The parent
remains mode0700, but bind-mounting the source directory itself allows the
container UID10001 to traverse/read it without gaining access to the parent.
Never bind the owner-only root or include `.git`, logs, user data, auth, lease,
key files, or unrelated files in `$PILOT`. Root-install one
checksum-verified executable into a new location (mode0555), no package scripts.
Use an owner-only dedicated gateway key file and an isolated 0400 copy owned
numeric UID10001 for container mounted credential. No real key in arguments,
Docker environment or logs. The key must permit ONLY model nyra-local and
/v1/chat/completions, no admin/MCP/A2A/skills, expiry ~30m, rpm1, parallel1.
Create dedicated passwd/group mapping for container UID, not the host passwd
or group files. Neither is a host account or source of passwords.

Prepare a one-use container with actual flags (operator fills reviewed paths):
```bash
# In the owner-only non-Git pilot directory (first terminal):
TASK=crm-e17-actual1
# Every path below verified canonical exact, no symlink. No other mounts.
python3 "$PILOT/socket_pilot.py" host "$TASK" --socket "$GATE/socket" --key-file "$OWNER_KEY"
# Run above in one foreground owner terminal; second terminal creates container:
TASK=crm-e17-actual1
docker create --name nyra-opencode-e17-canary --network none --read-only \
  --user 10001:10001 --cap-drop ALL --security-opt no-new-privileges \
  --cpus 1 --memory 1536m --memory-swap 1536m --pids-limit 128 \
  --ipc private --tmpfs /work:rw,nosuid,nodev,noexec,size=128m,uid=10001,gid=10001,mode=0700 \
  --tmpfs /tmp:rw,nosuid,nodev,size=64m,uid=10001,gid=10001,mode=0700 \
  --mount "type=bind,src=$PILOT,dst=/pilot,readonly" \
  --mount "type=bind,src=$VERIFIED_BINARY,dst=/opt/nyra/opencode,readonly" \
  --mount "type=bind,src=$GATE/socket,dst=/run/nyra/gateway.sock,readonly" \
  --mount "type=bind,src=$WORKER_KEY,dst=/run/nyra/key,readonly" \
  --mount "type=bind,src=$PASSWD,dst=/etc/passwd,readonly" \
  --mount "type=bind,src=$GROUP,dst=/etc/group,readonly" \
  --entrypoint /usr/local/bin/python3 \
  docker.io/library/python@sha256:251373b7c475f5f42f495b820558fab766b6fda7965d759d25db2f27ebbcc617 \
  -B /pilot/socket_pilot.py container "$TASK" --socket /run/nyra/gateway.sock \
  --key-file /run/nyra/key --sha256 "$VERIFIED_BINARY_SHA"
# Independently inspect only security metadata, exact mounts, image architecture,
# network none, no ports, CPU/memory/pid caps, no extra env/host sockets.
# Run offline container probe first in separate ephemeral container:
# only lo, no IPv4/IPv6 routes, root read-only, UID=10001, caps0/NNP1,
# no parent files, no DNS/alternate provider connectivity.
# Then start exactly once and preserve exit status, redacted report, host lease.
docker start -a nyra-opencode-e17-canary
```

The host relay refuses all extra requests even after gateway denial; never
automatically replay on failure. Container use of private network and mounts
must be independently inspected **before** starting. No Docker host network,
host SSH key, Windows drive, Codex auth or MCP configuration. Never use the
master key. The container response is constrained validated synthetic findings
only; host separately runs deterministic handoff reference and compares
actual gateway/provider request counters and model backend receipt. Key revoke
after one task; stop only own gate/one container, preserve evidence. A valid
OpenCode subprocess proves worker path, not a native Codex parent login.

Sources: https://github.com/anomalyco/opencode/releases/tag/v2.6.6
https://github.com/anomalyco/opencode/blob/bd15a6c20e7fc1af357e209f5627f184e644c40c/packages/cli/src/run/noninteractive.ts
https://opencode.ai/docs/policies
https://opencode.ai/docs/cli/commands
https://github.com/anomalyco/opencode/security/advisories

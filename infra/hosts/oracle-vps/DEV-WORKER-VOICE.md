# Optional worker CPU speech with Oracle fallback (source candidate)

The owner-approved live pilot on Dec 30 used pinned Kokoro CPU on the RTX5090
worker, private HTTPS Tailscale Serve, and a private Oracle relay. Authenticated
Nerve MP3 completed in 2.43s (recheck 2.34s); scoped LiteLLM WAV completed in
3.07s, Oracle fallback in 5.89s after deliberately stopping only the worker
speech edge, then recovery in 3.42s. Existing Glimmer and its 64K context were
unchanged. The Oracle baseline remains the fallback; transcription is unchanged.
These are actual synthetic requests from that pilot, **not** a deployment of
these source files or end-to-end iPhone microphone/playback timings.

This opt-in candidate reconstructs the tested topology with stricter request
validation, TLS errors fail closed, separate protected credentials and exact
undo steps. Neither Compose file is included in default host launch. No new
gateway, DB, cloud provider, GPU workload or paid account. Deployment requires
explicit owner authorization and a fresh private preflight. No automatic
container replacement: existing manually created pilot containers may already
own the endpoint/network names. Inspect and retain them rather than starting a
duplicate. This is a fresh-install/maintenance recipe, not a live migration.

## Worker (WSL2, verified local amd64 Docker)

1. Verify local daemon/context, idle pressure and cached immutable images
   from `../worker-rtx5090/docker-compose.cpu-voice.yml`. No automatic pulls.
   Dedicated CPU service is capped at one CPU/2GiB; no GPU flag. Model container
   has internal-only network, no published port, no persistent mounts. Only
   the narrow, fixed-path Caddy edge publishes 127.0.0.1:21437; health discloses
   readiness only and synthesis requires the dedicated bearer at Kokoro.
2. Copy `.env.cpu-voice.example` to ignored `.env.cpu-voice.local` mode 0600
   in the worker host directory. Set a new 48+ character URL-safe random
   worker speech key. Never print, commit, or reuse the model gateway key.
   Do not render secrets to terminal; with synthetic values, run
   `docker compose --env-file .env.cpu-voice.local -f docker-compose.cpu-voice.yml config --quiet`.
   Verify 21437 unused and no running pilot service before authorized start:
   `docker compose --env-file .env.cpu-voice.local -f docker-compose.cpu-voice.yml up -d --pull never`.
   Confirm denied missing/bad bearer, known synthetic audio, no alternate
   route (404), no external traffic from Kokoro, and no GPU/pressure increase.
3. Windows Tailscale must be logged in, not Funnel. Save current owner-local
   Serve status privately; verify existing root route maps to inference on
   21435. Add only `tailscale serve --bg --https=443 --set-path=/voice http://127.0.0.1:21437`.
   Verify existing root route unchanged, /voice points to 21437, TLS validates
   on Oracle and public Funnel is absent. If existing path differs, stop and
   review rather than overwrite. Windows loopback forwarding to WSL is a
   prerequisite and should be tested. Hostname is the exact owner-verified
   Windows tailnet DNS name; no raw IP, plain HTTP, or arbitrary user-selected
   origin.

## Oracle (verified ARM64 Docker, existing DEV gateway)

1. Ensure current pinned DEV gateway is healthy on loopback 14001, existing
   internal voice-private and gateway-egress networks exist under the exact DEV
   project, Oracle Kokoro remains healthy at `http://kokoro:8880/v1`, DB healthy,
   and existing alias `nyra-voice-tts` targets that local fallback. Verify DNS
   and TLS for the approved worker host. Keep current Oracle and Nerve services
   running. No new port exposure; relay joins only existing DEV networks.
2. Copy `.env.dev-worker-voice-relay.example` to the ignored
   `.env.dev-worker-voice-relay.local` mode 0600. Set verified worker hostname
   (format host.tailnet.ts.net), separate worker key from above, and existing
   route-specific Oracle Kokoro bearer. Keep key roles separate; do not use
   LiteLLM administrator or Nerve key. With synthetic placeholders validate:
   `docker compose --env-file .env.dev-worker-voice-relay.local -f docker-compose.dev-worker-voice-relay.yml config --quiet`.
   Confirm no duplicate relay name/alias and authorized service startup:
   `docker compose --env-file .env.dev-worker-voice-relay.local -f docker-compose.dev-worker-voice-relay.yml up -d --pull never`.
3. Test from current DEV gateway container with synthetic input, Oracle speech
   bearer (not printed), fixed relay alias at port 8080. Validate primary
   metadata, 401 for missing/wrong bearer, 404 for any other path, no arbitrary
   provider/URL, no forwarded inbound headers, audio size limit, and
   fallback only on worker connectivity loss/502/503/504. TLS verification
   failure, redirect, authentication rejection, malformed audio and bad payload
   fail closed; other cloud providers are never called. Existing live pilot
   predates stricter source-candidate validation; requalify before cutover.
4. Prepare a **new** candidate using the current effective gateway JSON config,
   not an old template. Read the current actual bind path using container
   mount metadata, then from owner-only workspace:
   `python3 tools/worker_voice_relay.py --candidate CURRENT_JSON NEW_PRIVATE_JSON`.
   It refuses an existing output path or unexpected baseline, alters only
   nyra-voice-tts URL to http://nyra-worker-voice-relay:8080/v1 and timeout to
   65s. Compare the parsed objects and review any router-level fallback policy:
   no paid/unverified fallback. Save a timestamped owner-only backup of exact
   original contents. After separate approval for a private gateway restart,
   copy candidate contents **into** the current bind-mounted file without
   replacing inode, preserve owner/mode, restart only the exact DEV model
   gateway, and verify /health/liveliness and PostgreSQL ready; if failure,
   restore original backup as below. The candidate helper never mutates or
   restarts live services. Do not apply to legacy wildcard router.
5. Test exact scoped LiteLLM speech alias (temporary speech-only key, revoke)
   and existing Nerve owner-authenticated synthetic MP3. While idle, test
   authorized stop of only worker voice edge: Oracle should return audio, then
   start edge and verify primary recovers. No GPU service restart. Proof must
   include unauthorized provider rejection, exact backend observation and
   scoped key revocation; do not infer from health alone. No real borrower
   data. Nerve client currently times out after 30s even though the gateway
   route allows 65s and each relay upstream has a 30s socket timeout.
   A slow or stalled worker can therefore exceed client budget before Oracle
   fallback completes; use short text, no retries, measure actual latency,
   and do not claim guaranteed fallback for all timeouts.

## Non-destructive rollback

- Preserve the worker and Oracle env files and all DB/model volumes.
- Confirm exact running gateway bind source and the timestamped baseline
  backup; restore contents into the existing bound file (same inode; owner
  permissions unchanged), restart **only** the authorized DEV gateway container,
  check PostgreSQL and original Oracle-only voice before changing relay.
- Stop only the new relay using its verified project/service identity and
  its explicit Compose file (`stop nyra-worker-voice-relay`); leave all shared
  external networks untouched. If a live manual pilot exists, use its exact
  independently verified container identity instead of Compose names.
- Windows: after validating saved mapping, remove only /voice via
  `tailscale serve --https=443 --set-path=/voice off`, never Serve reset or
  Funnel. Confirm root remains 21435. If version syntax differs, stop and
  check help. Then stop only explicit worker CPU voice project services
  (`docker compose --env-file .env.cpu-voice.local -f docker-compose.cpu-voice.yml stop voice-edge nyra-worker-cpu-voice`).
  No broad down, rm, prune, volume deletion, or other service change.
- Verify Nerve synthetic MP3 returns Oracle baseline and Glimmer remains
  authenticated/healthy. Retain exact rollback backup and record metadata
  only. No credential rotation needed for routine rollback unless compromised.

## Offline checks

`(cd infra/hosts/oracle-vps/tools && PYTHONDONTWRITEBYTECODE=1 python3 -m unittest -v test_worker_voice_relay)`

Compose config rendering with synthetic URL-safe placeholder keys validates
topology only. Existing CPU trial remains separate; it is not the live service.

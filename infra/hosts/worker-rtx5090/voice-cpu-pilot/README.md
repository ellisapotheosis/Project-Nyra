# Optional worker CPU speech challenger — no service activation by default

Purpose: independently compare Kokoro TTS on the Alienware WSL CPU with the existing Oracle ARM64 CPU baseline, without use of the laptop GPU or Nerve/LiteLLM changes. This is a one-shot synthetic benchmark in a new container, not a standing speech endpoint.

## Verified public image metadata

Official registry tag v0.11.0 index SHA256 e4a6c05b7d751236a71c00d14d9345e27e0dcae599d28de557dd6a80d4c5cd49, linux/amd64 child SHA256 152d704bd90d0e9ad72209be4b5cf777e95b80357b63e04afe695c1a2d62a1cf, config hash SHA256 71465de0a84d610aa4b466582a81ca2307cd4bc185fce51cd867ab19172984bc. Child manifest bytes and config hashes independently checked via public anonymous GHCR metadata; 16 compressed layers total 1,511,559,007 bytes (~1.51GB). Config confirms Linux amd64, v0.11.0, source revision 38426e128e7cd3282ebd25e37bbe213304785256, Apache-2.0. Same OCI index includes the prior reviewed Oracle ARM64 child 81e497ecaefa006ed04977d32bf8d405611cb4182512d7d9bbd9f746f073b3ed. No image layer downloaded or actual runtime tested for amd64. Verify current advisories/registry signature and cached image on the real worker before any activation. [Official release](https://github.com/remsky/Kokoro-FastAPI/releases/tag/v0.11.0), [exact upstream app](https://github.com/remsky/Kokoro-FastAPI/blob/38426e128e7cd3282ebd25e37bbe213304785256/api/src/main.py) confirms /health and protected /v1 router, [weights](https://huggingface.co/hexgrad/Kokoro-82M). Source config and image provenance are not proof that actual runtime is healthy.

## Plan, owner gates and commands

Run from this directory. Default is plan only:
    python3 -B kokoro_cpu_trial.py --threads 1

Before actual trial, separately approve any image acquisition (compressed layer size above plus extraction disk), verify CPU-only image digest, actual local Linux amd64 Docker daemon context on worker, enough WSL memory (6GiB available minimum, including 2GiB cap), Windows/WSL pressure, no active GPU task or creative reservation and cooling clearance. Existing worker guard is authoritative. Run one trial at a time; do not start/reload Glimmer automatically or compete with its active turn. The helper intentionally uses --pull never, and if exact cached image/digest is absent it denies instead of downloading. On verified owner-only WSL filesystem create a dedicated random key outside the repo in a new private directory using umask 077, mode0700 directory and 0600 single-link regular file ending .local. Never use the existing LiteLLM/worker tokens. For example, in a **new** owner directory after approval:

    umask 077
    mkdir "$HOME/nyra-voice-cpu-trial-keys"
    python3 -c 'import os,secrets,pathlib; p=pathlib.Path.home()/"nyra-voice-cpu-trial-keys"/"kokoro.local"; fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600); os.write(fd,secrets.token_hex(32).encode()); os.close(fd)'

Use exact verified local context/daemon name. Independently ensure no inherited pressure, daemon is really worker (not a remote context), and no concurrent job before confirming flags:

    python3 -B kokoro_cpu_trial.py --run --threads 1 --context VERIFIED_LOCAL_CONTEXT --daemon VERIFIED_DAEMON_NAME --key-file "$HOME/nyra-voice-cpu-trial-keys/kokoro.local" --confirm-idle --confirm-local-daemon

Repeat manually with --threads 2 then 4 only if the preceding trial completes, resource recovery verified and owner still approves. No automatic run loop or fallback. Docker context requires direct known local Unix socket and exact daemon name/platform; never SSH/TCP context. Confirm locally actual WSL guard before and after each run. One CPU process, thread env and CPU quota 1/2/4; actual thread utilization not measured here. GPU flags absent, CPU forced, network none, loopback-only 8880 inside container, no host mounts or published ports, readonly root, reviewed tmpfs, pids cap, 2GiB RAM/no swap, capabilities dropped, non-root, no restart/logging, no external download. The credential is injected via child environment, not argv or output; Docker administrators can see it, so it is dedicated trial-only and must never be reused. Only the trial's exact image digest, random label and returned full container ID are accepted; inspect before start, and same exact ID/label for stop/remove. If interrupted during create before an ID is returned, only a stopped uniquely labeled trial can remain; operator inspect exact label locally, remove verified trial object, never broad prune or stop unrelated containers. Ctrl-C/SIGTERM cleanup is scoped to exact returned ID.

The script polls fixed /health with a private deadline, rejects missing/wrong bearer on fixed speech route, performs four serial synthetic calls (one first post-start request + three warm). The upstream initializes/warmups before /health so the first request is **not** a cold model load; separately reported readiness elapsed includes container create/start/initialization. Metrics are first response body-byte, total body read, MP3 header/length check, not client first-playable or acoustic quality. Audio discarded; no borrower/private audio or data. No retries of speech; timeout stops trial. WSL memory pre/post checks are a secondary coarse gate, not a replacement for active owner Windows/WSL pressure monitor. If actual image health/auth/resource contract fails, abort, verify exact trial cleanup, retain Oracle baseline.

## STT comparison and acceptance (not implemented or measured)

Use prior verified Whisper base pin from [Oracle DEV-VOICE](../../oracle-vps/DEV-VOICE.md):
https://huggingface.co/ggerganov/whisper.cpp/resolve/0b364b566045a405be7225ee1e415a073e04da77/ggml-base.bin — 147,951,465 bytes, SHA256 60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe. Recheck exact official x86 CPU binary/build and model SHA, owner-local FFmpeg path, explicit 1/2/4 CPU threads, no network/container host mounts except separately vetted read-only public fixture/artifact transfer, no GPU, no raw recording retention. Use fixed public text/audio and actual transcription exactness. Compare actual client iPhone stop-recording→first playable audio using the existing synthetic scorecard only after proving worker CPU route access/egress, no cloud fallback, independent backend receipt and no unsafe pressure. Nerve's Oracle in-process Whisper addon does not automatically point to a remote worker; reviewed private adapter remains a separate requirement. Keep working Oracle voice until measured results justify manual private relocation.

Offline tests:
    PYTHONDONTWRITEBYTECODE=1 python3 -m unittest -v test_kokoro_cpu_trial

Eight deterministic tests; no Docker, actual benchmark, download, GPU or provider call executed. Existing Oracle TTS ~5.97 s single synthetic MP3 result is not end-to-end voice time. For fair host comparison later rerun exact same fixture/API settings with owner-approved Oracle synthetic test. No invented speedup.

## Standing speech candidate (separate opt-in)

See [worker CPU speech and Oracle fallback](../../oracle-vps/DEV-WORKER-VOICE.md) for the source reproduction of the later owner-approved private pilot. The one-shot trial above remains independent; do not start duplicate services.

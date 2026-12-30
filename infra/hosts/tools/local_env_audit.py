#!/usr/bin/env python3
"""Host-local metadata audit or explicit exclusive role env copy. No runtime actions."""
import argparse
import os
from pathlib import Path
import re
import stat
import subprocess
import sys

MAX_BYTES = 32768
SPECS = {
    "dev-gateway": ("oracle-vps", ".env.dev-gateway.local",
        "NYRA_DEV_MODE NYRA_DEV_MASTER_KEY NYRA_DEV_SALT_KEY NYRA_DEV_DB_PASSWORD NYRA_AIO_WORKER_FQDN NYRA_AIO_WORKER_API_BASE NYRA_AIO_WORKER_MODEL NYRA_AIO_EDGE_TOKEN",
        "NYRA_DEV_LOCAL_ALIAS NYRA_DEV_OR_FREE_MODEL NYRA_DEV_OR_FREE_KEY NYRA_DEV_OR_FREE_ACCOUNT_ATTESTATION"),
    "dev-voice": ("oracle-vps", ".env.dev-voice.local", "NYRA_KOKORO_BACKEND_KEY", ""),
    "nexus-plugin": ("oracle-vps", ".env.nexus-plugin.local",
        "NYRA_NEXUS_PLUGIN_MODE NYRA_NEXUS_PLUGIN_ORIGIN NYRA_NEXUS_PLUGIN_PARENT_ORIGIN NYRA_NEXUS_PLUGIN_OWNER_ID NYRA_NEXUS_PLUGIN_AUTH_KEY", ""),
    "worker-private-pilot": ("worker-rtx5090", ".env.private-pilot.local",
        "NYRA_PRIVATE_MASTER_KEY NYRA_PRIVATE_MODEL", ""),
}
NAME = re.compile(r"[A-Z_][A-Z0-9_]*\Z")
VALUE = re.compile(r"[A-Za-z0-9_./:@+=,%~\[\]-]*\Z")
PLACEHOLDER = re.compile(r"(?:^|[-_])(?:change.?me|replace.?me|placeholder|example|your.?key|todo|changethis|xxxx+)(?:$|[-_])", re.I)

class Denied(Exception):
    pass

def open_dir(path):
    """Traverse absolute path without following any symlinks."""
    if not path.is_absolute() or '..' in path.parts:
        raise Denied("canonical absolute path required")
    fd = os.open("/", os.O_RDONLY | os.O_DIRECTORY)
    try:
        for part in path.parts[1:]:
            nxt = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            os.close(fd)
            fd = nxt
        return fd
    except BaseException:
        os.close(fd)
        raise

def owned_dir(fd):
    s = os.fstat(fd)
    if s.st_uid != os.getuid() or s.st_mode & 0o022:
        raise Denied("directory must be owner-controlled")

def git(root, *args):
    return subprocess.run(["git", "-C", str(root), *args], stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, check=False,
                          env={k:v for k,v in os.environ.items() if not k.startswith("GIT_")})

def verify_target(root, relative):
    result = git(root, "rev-parse", "--show-toplevel")
    if result.returncode or result.stdout.decode().strip() != str(root):
        raise Denied("exact repository root required")
    tracked = git(root, "ls-files", "--error-unmatch", "--", str(relative))
    if tracked.returncode != 1:
        raise Denied("destination tracked or Git check failed")
    ignored = git(root, "check-ignore", "--quiet", "--", str(relative))
    if ignored.returncode:
        raise Denied("destination not confirmed Git-ignored")

def load_secret(fd, name):
    f = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
    with os.fdopen(f, "rb") as stream:
        s = os.fstat(stream.fileno())
        if not stat.S_ISREG(s.st_mode) or s.st_uid != os.getuid() or stat.S_IMODE(s.st_mode) != 0o600 or s.st_nlink != 1 or s.st_size > MAX_BYTES:
            raise Denied("file must be owner-only regular 0600, single link and bounded size")
        raw = stream.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise Denied("file too large")
    return raw

def parse(raw, role, validate_values):
    _, _, req, opt = SPECS[role]
    required, optional = set(req.split()), set(opt.split())
    try:
        text = raw.decode("utf-8", errors="strict")
    except UnicodeError:
        raise Denied("invalid UTF-8") from None
    entries = {}
    for line in text.split("\n"):
        if not line.strip() or line.startswith("#"):
            continue
        if "=" not in line:
            raise Denied("malformed assignment")
        key, value = line.split("=", 1)
        if not NAME.fullmatch(key) or key not in required | optional:
            raise Denied("unknown or malformed field name")
        if key in entries:
            raise Denied("duplicate field")
        entries[key] = value
    if required - entries.keys():
        raise Denied("required field names missing")
    if validate_values:
        for key, value in entries.items():
            if not VALUE.fullmatch(value):
                raise Denied("unsupported value syntax (only plain literal assignments)")
            if key in required and (not value or PLACEHOLDER.search(value) or re.search(r"(?:^|[/:.])(?:example\.(?:com|org|net)|[^/]+\.invalid)(?:$|[/:])", value, re.I) or value.lower() in {"secret", "password", "default", "none", "null", "test"}):
                raise Denied("required value missing or placeholder")
        if role == "dev-gateway":
            if entries["NYRA_DEV_MODE"] != "local" or any(entries.get(k) for k in optional if k.startswith("NYRA_DEV_OR_FREE_")):
                raise Denied("only local mode; free/paid credentials must be blank")
            if entries.get("NYRA_DEV_LOCAL_ALIAS", "") not in {"", "local-glimmer"}:
                raise Denied("unknown local alias")
        elif role == "nexus-plugin" and entries["NYRA_NEXUS_PLUGIN_MODE"] != "1":
            raise Denied("unsupported plugin mode")
    return sorted(entries)

def run(args):
    root = Path(args.repo_root)
    host, filename, _, _ = SPECS[args.role]
    rel = Path("infra/hosts") / host / filename
    verify_target(root, rel)
    with_owned = open_dir(root / rel.parent)
    try:
        owned_dir(with_owned)
        try:
            s = os.stat(filename, dir_fd=with_owned, follow_symlinks=False)
        except FileNotFoundError:
            s = None
        if not args.apply:
            if s is None:
                print(f"{args.role}: absent; Git-ignored destination confirmed")
                return
            raw = load_secret(with_owned, filename)
            names = parse(raw, args.role, False)
            print(f"{args.role}: owner-only regular 0600; Git-ignored; fields: {', '.join(names)}")
            return
        if s is not None:
            raise Denied("destination already exists; no overwrite")
        source = Path(args.source)
        src = open_dir(source.parent)
        try:
            owned_dir(src)
            raw = load_secret(src, source.name)
            names = parse(raw, args.role, True)
        finally:
            os.close(src)
        verify_target(root, rel)
        f = os.open(filename, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=with_owned)
        with os.fdopen(f, "wb") as stream:
            os.fchmod(stream.fileno(), 0o600)
            stream.write(raw)
            stream.flush()
            os.fsync(stream.fileno())
        os.fsync(with_owned)
        print(f"{args.role}: created owner-only 0600; fields: {', '.join(names)}")
    finally:
        os.close(with_owned)

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--repo-root", required=True)
    p.add_argument("--role", required=True, choices=SPECS)
    p.add_argument("--apply", action="store_true")
    p.add_argument("--source")
    a = p.parse_args()
    if a.apply != bool(a.source):
        p.error("--apply and --source must be supplied together")
    try:
        run(a)
    except Denied as ex:
        print("DENIED: " + str(ex), file=sys.stderr)
        return 1
    except (OSError, UnicodeError):
        print("DENIED: unsafe path or I/O failure; no secret output", file=sys.stderr)
        return 1
    return 0

if __name__ == "__main__":
    raise SystemExit(main())

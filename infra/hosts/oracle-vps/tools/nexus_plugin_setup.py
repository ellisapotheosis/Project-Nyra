"""Provision a scoped Nexus plugin claim key from the existing DEV gateway.

Produces only an ignored owner-only env file. Does not register or contact the
gateway, change active service state, or display the original or derived key.
"""
import argparse
import base64
import hashlib
import hmac
import os
import re
from urllib.parse import urlsplit

from dev_gateway import ROOT, ENV_FILE, read_env, ensure_ignored


def safe_origin(value):
    url = urlsplit(value)
    if (url.scheme not in {"https", "http"} or not url.hostname or url.username
            or url.password or value != f"{url.scheme}://{url.netloc}"
            or url.hostname != url.hostname.lower()
            or not re.fullmatch(r"[a-z0-9.-]+(?::[0-9]{1,5})?|\[::1\](?::[0-9]{1,5})?", url.netloc)
            or (url.scheme == "http" and url.hostname not in {"127.0.0.1", "localhost", "::1"})
            or url.port in ({"https": 443, "http": 80}[url.scheme], 0)):
        raise ValueError("Invalid origin.")
    return value


def make_plugin_env(salt, origin, parent, owner):
    if not re.fullmatch(r"[A-Za-z0-9_-]{48,128}", salt):
        raise ValueError("Invalid gateway salt.")
    origin, parent = safe_origin(origin), safe_origin(parent)
    if origin == parent or not re.fullmatch(r"[A-Za-z0-9_.@:-]{1,256}", owner):
        raise ValueError("Distinct plugin and gateway origins and an exact owner ID are required.")
    key = base64.urlsafe_b64encode(hmac.new(salt.encode(), b"nyra-nexus", hashlib.sha256).digest()).decode()
    return ("NYRA_NEXUS_PLUGIN_MODE=1\n"
            f"NYRA_NEXUS_PLUGIN_ORIGIN={origin}\n"
            f"NYRA_NEXUS_PLUGIN_PARENT_ORIGIN={parent}\n"
            f"NYRA_NEXUS_PLUGIN_OWNER_ID={owner}\n"
            f"NYRA_NEXUS_PLUGIN_AUTH_KEY={key}\n")


def write_private(path, value):
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as stream:
        os.fchmod(stream.fileno(), 0o600)
        stream.write(value)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin", required=True)
    parser.add_argument("--parent", required=True)
    parser.add_argument("--owner-id", required=True)
    args = parser.parse_args()
    path = ROOT / ".env.nexus-plugin.local"
    try:
        ensure_ignored(path)
        env = read_env(ROOT / ENV_FILE)
        write_private(path, make_plugin_env(env["NYRA_DEV_SALT_KEY"],args.origin,args.parent,args.owner_id))
    except (OSError, ValueError):
        parser.exit(1, "Plugin setup failed; check the private DEV env, origin and existing output. No values displayed.\n")
    print("Scoped plugin environment created; no services or registration changed.")


if __name__ == "__main__":
    main()

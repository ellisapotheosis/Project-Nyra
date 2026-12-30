"""Optional private CPU TTS relay; never route to a cloud speech provider."""
import argparse
import copy
import hmac
import json
import os
import re
import ssl
import threading
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PATH = "/v1/audio/speech"
FALLBACK = "http://kokoro:8880" + PATH
MAX_BODY = 32768
MAX_AUDIO = 16 * 1024 * 1024
ALLOWED = {"model", "input", "voice", "response_format", "speed", "stream"}


def validate_worker_host(host):
    label = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
    if not re.fullmatch(label + r"\." + label + r"\.ts\.net", host):
        raise ValueError("Require exact verified worker tailnet DNS hostname")
    return host


def validate_key(key):
    if not re.fullmatch(r"[A-Za-z0-9_-]{48,128}", key):
        raise ValueError("Require independent URL-safe speech key")
    return key


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def fixed_opener():
    return urllib.request.build_opener(
        urllib.request.ProxyHandler({}), NoRedirect(),
        urllib.request.HTTPSHandler(context=ssl.create_default_context()),
    )


def valid_body(raw):
    if not 0 < len(raw) <= MAX_BODY:
        return False
    try:
        body = json.loads(raw)
    except (ValueError, UnicodeError):
        return False
    return (
        isinstance(body, dict) and not set(body) - ALLOWED
        and body.get("model") == "tts-1"
        and isinstance(body.get("input"), str)
        and 0 < len(body["input"]) <= 16000
        and isinstance(body.get("voice", ""), str)
        and body.get("response_format", "mp3") in ("mp3", "wav", "opus", "flac", "aac", "pcm")
        and body.get("stream", False) is False
        and type(body.get("speed", 1)) in (int, float)
        and 0.25 <= body.get("speed", 1) <= 4
    )


class VoiceRelay:
    def __init__(self, host, key, worker_key, opener=None):
        self.primary = "https://" + validate_worker_host(host) + "/voice" + PATH
        self.key = validate_key(key)
        self.worker_key = validate_key(worker_key)
        if hmac.compare_digest(self.key, self.worker_key):
            raise ValueError("Separate worker and Oracle keys required")
        self.opener = opener or fixed_opener()
        self.lock = threading.BoundedSemaphore(1)

    def authorized(self, value):
        return hmac.compare_digest(value.encode(), ("Bearer " + self.key).encode())

    def synthesize(self, raw):
        def error(code):
            return code, b"", "application/json", None
        try:
            valid = valid_body(raw)
        except (TypeError, ValueError):
            valid = False
        if not valid:
            return error(400)
        if not self.lock.acquire(False):
            return error(503)
        try:
            for url, key, name in (
                (self.primary, self.worker_key, "worker-cpu"),
                (FALLBACK, self.key, "oracle-cpu"),
            ):
                try:
                    request = urllib.request.Request(
                        url, data=raw, headers={"Authorization": "Bearer " + key,
                                                "Content-Type": "application/json"})
                    with self.opener.open(request, timeout=30) as response:
                        ct = response.headers.get("Content-Type", "").split(";")[0]
                        data = response.read(MAX_AUDIO + 1)
                        if response.status != 200 or not ct.startswith("audio/") or not 0 < len(data) <= MAX_AUDIO:
                            return error(502)
                        return 200, data, ct, name
                except urllib.error.HTTPError as exc:
                    if name == "worker-cpu" and exc.code in (502, 503, 504):
                        continue
                    return error(exc.code if 400 <= exc.code < 500 else 502)
                except ssl.SSLError:
                    return error(502)
                except (OSError, TimeoutError, urllib.error.URLError) as exc:
                    if isinstance(getattr(exc, "reason", None), ssl.SSLError):
                        return error(502)
                    if name == "worker-cpu":
                        continue
                    return error(503)
            return error(503)
        finally:
            self.lock.release()


def handler_for(relay):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def send(self, code, data=b"", ctype="application/json", backend=None):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            if backend:
                self.send_header("X-Nyra-Voice-Backend", backend)
            self.end_headers()
            if data:
                self.wfile.write(data)

        def do_GET(self):
            if self.path != "/health":
                return self.send(404)
            if not relay.authorized(self.headers.get("Authorization", "")):
                return self.send(401)
            return self.send(200, b'{"ready":true}')

        def do_POST(self):
            if self.path != PATH:
                return self.send(404)
            if not relay.authorized(self.headers.get("Authorization", "")):
                return self.send(401)
            try:
                if self.headers.get("Transfer-Encoding") or len(self.headers.get_all("Content-Length", [])) != 1:
                    return self.send(400)
                n = int(self.headers["Content-Length"])
                if not 0 < n <= MAX_BODY:
                    return self.send(413)
                self.connection.settimeout(8)
                raw = self.rfile.read(n)
                if len(raw) != n:
                    return self.send(400)
            except (OSError, ValueError):
                return self.send(400)
            return self.send(*relay.synthesize(raw))
    return Handler


def candidate_config(source):
    """Return candidate JSON; require exact original voice route, leave others intact."""
    result = copy.deepcopy(source)
    models = [m for m in result["model_list"] if m.get("model_name") == "nyra-voice-tts"]
    if len(models) != 1:
        raise ValueError("Expected exactly one existing voice alias")
    params = models[0]["litellm_params"]
    if params.get("api_base") != "http://kokoro:8880/v1" or params.get("timeout") != 30:
        raise ValueError("Unexpected baseline route; inspect independently")
    params.update(api_base="http://nyra-worker-voice-relay:8080/v1", timeout=65)
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--candidate", nargs=2, metavar=("BASE_JSON", "NEW_JSON"))
    args = parser.parse_args()
    if args.candidate:
        src, target = map(Path, args.candidate)
        # Explicit new destination only: never edit the running mounted config.
        data = json.dumps(candidate_config(json.loads(src.read_text())), indent=2)
        fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w") as out:
            out.write(data + "\n")
        return
    relay = VoiceRelay(os.environ["WORKER_VOICE_HOST"], os.environ["ORACLE_VOICE_KEY"],
                       os.environ["WORKER_VOICE_KEY"])
    ThreadingHTTPServer(("0.0.0.0", 8080), handler_for(relay)).serve_forever()


if __name__ == "__main__":
    main()

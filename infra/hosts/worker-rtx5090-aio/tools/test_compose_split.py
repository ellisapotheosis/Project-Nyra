import copy
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import unittest

from compose_split import FIXTURE, ROLES, IMAGE_FIELDS, locked_images, manifest, validate_render, verify_daemon, verify_worker_peer


class ComposeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        standalone = os.environ.get("NYRA_AIO_COMPOSE_BIN")
        docker = shutil.which("docker")
        if not standalone and not docker:
            raise unittest.SkipTest("No Compose binary for rendered contract mutations.")
        cli = [standalone] if standalone else [docker, "compose"]
        cls.specs = {}
        for role, (_, project, _) in ROLES.items():
            cls.specs[role] = []
            for compat in (False, True):
                r = subprocess.run(cli + [
                    "--project-name", project, "--env-file", str(FIXTURE),
                    "-f", str(manifest(role, compat)), "config", "--no-env-resolution", "--format", "json",
                ], check=True, capture_output=True, timeout=15, text=True,
                    env={k: os.environ[k] for k in ("PATH", "HOME", "SystemRoot") if k in os.environ})
                cls.specs[role].append(json.loads(r.stdout))

    def test_includes_render_same_staged_services(self):
        for role, (native, adapter) in self.specs.items():
            validate_render(role, native)
            validate_render(role, adapter)
            self.assertEqual(native, adapter)

    def test_deny_public_publish(self):
        spec = copy.deepcopy(self.specs["worker"][0])
        spec["services"]["inference-edge"]["ports"][0]["host_ip"] = "0.0.0.0"
        with self.assertRaises(ValueError):
            validate_render("worker", spec)

    def test_deny_tags_and_fixture_launch(self):
        spec = copy.deepcopy(self.specs["worker"][0])
        with self.assertRaises(ValueError):
            validate_render("worker", spec, real=True)
        spec["services"]["ollama"]["image"] = "ollama/ollama:latest"
        with self.assertRaises(ValueError):
            validate_render("worker", spec)

    def test_deny_worker_bind_mount(self):
        spec = copy.deepcopy(self.specs["worker"][0])
        spec["services"]["ollama"]["volumes"].append({"type": "bind", "source": "/home", "target": "/mnt"})
        with self.assertRaises(ValueError):
            validate_render("worker", spec)

    def test_deny_telemetry_and_wrong_endpoint(self):
        for key, val in (("LITELLM_TELEMETRY", "True"),
                         ("NYRA_AIO_WORKER_API_BASE", "https://other.different-tailnet.ts.net/v1")):
            spec = copy.deepcopy(self.specs["oracle"][0])
            spec["services"]["model-gateway"]["environment"][key] = val
            with self.subTest(key=key), self.assertRaises(ValueError):
                validate_render("oracle", spec)

    def test_deny_extra_provider_credentials(self):
        spec = copy.deepcopy(self.specs["oracle"][0])
        spec["services"]["model-gateway"]["environment"]["OPENAI_API_KEY"] = "not-a-real-key"
        with self.assertRaises(ValueError):
            validate_render("oracle", spec)

    def test_real_pin_contract_with_synthetic_tokens(self):
        for role, (native, _) in self.specs.items():
            spec = copy.deepcopy(native)
            for name, svc in spec["services"].items():
                svc["image"] = locked_images()[IMAGE_FIELDS[name]]
                for field in ("LITELLM_MASTER_KEY", "NYRA_AIO_EDGE_TOKEN"):
                    if field in svc["environment"]:
                        svc["environment"][field] = "sk-" + "a" * 48 if field.startswith("LITELLM") else "b" * 48
            validate_render(role, spec, real=True)
            name = next(iter(spec["services"]))
            spec["services"][name]["image"] = spec["services"][name]["image"].split("@")[0] + "@sha256:" + "a" * 64
            with self.assertRaises(ValueError):
                validate_render(role, spec, real=True)

    def test_deny_unreviewed_runtime_settings(self):
        for field, value in (("privileged", True), ("mem_limit", "1"), ("command", ["unexpected"])):
            spec = copy.deepcopy(self.specs["worker"][0])
            spec["services"]["ollama"][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                validate_render("worker", spec)
        spec = copy.deepcopy(self.specs["oracle"][0])
        spec["services"]["model-gateway"]["environment"]["NYRA_AIO_WORKER_MODEL"] = "openai/qwen:cloud"
        with self.assertRaises(ValueError):
            validate_render("oracle", spec)

    def test_daemon_and_tailnet_identity(self):
        verify_daemon("fixture|linux|aarch64", "oracle", "fixture", "linux/arm64")
        for raw, role, name, platform in (
            ("fixture|linux|aarch64", "worker", "fixture", "linux/arm64"),
            ("other|linux|x86_64", "worker", "fixture", "linux/amd64"),
            ("fixture|windows|amd64", "worker", "fixture", "linux/amd64"),
        ):
            with self.assertRaises(ValueError):
                verify_daemon(raw, role, name, platform)
        peer = "worker.fixture.ts.net"
        status = {"BackendState": "Running", "Peer": {"x": {"DNSName": peer + ".", "Online": False}, "bad": {"DNSName": None}}}
        verify_worker_peer(json.dumps(status), peer)
        for raw in ({}, [], {"BackendState": "Running", "Self": {"DNSName": peer}}, {"BackendState": "Running", "Peer": {"x": {"DNSName": None}}}):
            with self.assertRaises(ValueError):
                verify_worker_peer(json.dumps(raw), peer)

    def test_up_and_remote_default_guard_before_docker(self):
        tool = str(Path(__file__).with_name("compose_split.py"))
        for args, expected in (
            (["up", "worker", "--context", "default"], "non-default"),
            (["up", "worker", "--context", "named"], "--confirm"),
            (["status", "oracle", "--context", "named", "--expected-hostname", "different-fixture-host"],
             "hostname"),
        ):
            result = subprocess.run([sys.executable, tool, *args], capture_output=True, text=True, timeout=5)
            self.assertEqual(result.returncode, 2)
            self.assertIn(expected, result.stderr)


if __name__ == "__main__":
    unittest.main()

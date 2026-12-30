import contextlib
import io
from pathlib import Path
import socket
import stat
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from init_aio_env import bootstrap, main
from compose_split import locked_images, IMAGE_LOCK

HOST = socket.gethostname()
DEST = ".env.aio.local"


class BootstrapTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        subprocess.run(["git", "init", "--quiet", str(self.root)], check=True)
        (self.root / ".gitignore").write_text(".env.aio.local\n")
        lock = self.root / "worker-rtx5090-aio" / "image-lock.aio.json"
        lock.parent.mkdir()
        lock.write_bytes(IMAGE_LOCK.read_bytes())
        for role in ("oracle-vps", "worker-rtx5090"):
            path = self.root / role
            path.mkdir()
            (path / ".env.aio.example").write_bytes(
                (Path(__file__).resolve().parents[2] / role / ".env.aio.example").read_bytes()
            )

    def env(self, role):
        return self.root / role / DEST

    def test_role_separation_permissions_and_empty_shared_token(self):
        for role in ("oracle-vps", "worker-rtx5090"):
            with patch("init_aio_env.secrets.token_hex", return_value="fixture-not-a-key"):
                bootstrap(self.root, role, HOST)
            output = self.env(role).read_text()
            self.assertIn("NYRA_AIO_EDGE_TOKEN=\n", output)
            self.assertEqual("NYRA_AIO_WORKER_MODEL=\n" in output, role == "oracle-vps")
            self.assertEqual(stat.S_IMODE(self.env(role).stat().st_mode), 0o600)
            self.assertEqual("sk-fixture-not-a-key" in output, role == "oracle-vps")
            for key, ref in locked_images().items():
                self.assertEqual(f"{key}={ref}" in output, (key == "NYRA_AIO_LITELLM_IMAGE") == (role == "oracle-vps"))

    def test_root_aio_schema_template_requires_explicit_model(self):
        template = Path(__file__).resolve().parents[1] / ".env.aio.example"
        rows = [line for line in template.read_text().splitlines()
                if line.startswith("NYRA_AIO_WORKER_MODEL=")]
        self.assertEqual(rows, ["NYRA_AIO_WORKER_MODEL="])

    def test_retired_prefilled_model_template_rejected(self):
        template = self.root / "oracle-vps" / ".env.aio.example"
        template.write_text(template.read_text().replace(
            "NYRA_AIO_WORKER_MODEL=\n", "NYRA_AIO_WORKER_MODEL=openai/qwen3.8:27b\n"))
        with self.assertRaises(ValueError):
            bootstrap(self.root, "oracle-vps", HOST)
        self.assertFalse(self.env("oracle-vps").exists())

    def test_tampered_or_symlink_template_rejected(self):
        template = self.root / "oracle-vps" / ".env.aio.example"
        template.write_text(template.read_text().replace("sha256:", "sha256:0"))
        with self.assertRaises(ValueError):
            bootstrap(self.root, "oracle-vps", HOST)
        template.unlink()
        template.symlink_to(IMAGE_LOCK)
        with self.assertRaises(ValueError):
            bootstrap(self.root, "oracle-vps", HOST)
        self.assertFalse(self.env("oracle-vps").exists())

    def test_wrong_host_and_no_ignore_never_write(self):
        with self.assertRaises(ValueError):
            bootstrap(self.root, "oracle-vps", HOST + "-other")
        (self.root / ".gitignore").write_text("")
        with self.assertRaises(ValueError):
            bootstrap(self.root, "oracle-vps", HOST)
        self.assertFalse(self.env("oracle-vps").exists())

    def test_does_not_overwrite_existing_file_or_follow_symlink(self):
        dest = self.env("oracle-vps")
        dest.write_text("preserve")
        with self.assertRaises(FileExistsError):
            bootstrap(self.root, "oracle-vps", HOST)
        self.assertEqual(dest.read_text(), "preserve")
        other = self.env("worker-rtx5090")
        other.symlink_to(dest)
        with self.assertRaises(FileExistsError):
            bootstrap(self.root, "worker-rtx5090", HOST)
        self.assertEqual(dest.read_text(), "preserve")

    def test_user_output_never_includes_key(self):
        stdout = io.StringIO()
        with (
            patch("init_aio_env.HOSTS", self.root),
            patch("init_aio_env.secrets.token_hex", return_value="fixture-not-a-key"),
            contextlib.redirect_stdout(stdout),
        ):
            main(["--role", "oracle-vps", "--on-host", HOST])
        self.assertNotIn("fixture-not-a-key", stdout.getvalue())
        self.assertIn("Created", stdout.getvalue())

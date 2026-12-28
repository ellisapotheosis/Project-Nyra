"""Regression checks: historical ClawTeam overlays cannot become a daemon."""
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[5]


class LegacyClawTeamTests(unittest.TestCase):
    def test_both_legacy_overlays_fail_closed(self):
        for host in ("oracle-vps", "worker-rtx5090"):
            with self.subTest(host=host):
                text = (ROOT / "infra/hosts" / host / "docker-compose.clawteam.yml").read_text()
                self.assertIn('profiles: ["legacy-clawteam-disabled"]', text)
                self.assertIn('NYRA_LEGACY_CLAWTEAM_ACK: ${NYRA_LEGACY_CLAWTEAM_ACK:?History only; see CLAWTEAM-MIGRATION.md}', text)
                self.assertRegex(text, r'(?m)^    restart: "no"$')
                self.assertRegex(text, r'(?m)^    entrypoint: \["python", "-c", "raise SystemExit\(.+\)"\]$')
                # Explicit service selection bypasses profiles, so startup must still fail.
                self.assertIn('CLAWTEAM_SKIP_PERMISSIONS: "false"', text)
                self.assertNotRegex(text, r'(?m)^      - "(?!127\.0\.0\.1:)\S+:8080"$')
                self.assertNotIn('worker-rtx3090ti', text)
                self.assertNotIn('NEXUS_ROUTER_URL', text)
                self.assertNotIn('/health', text)
                self.assertIn("network_mode: none", text)
                self.assertIn("read_only: true", text)
                self.assertNotIn("ports:", text)
                self.assertNotIn("volumes:", text)
                self.assertNotIn("container_name:", text)

    def test_image_build_denied_before_mutable_upstream_install(self):
        text = (ROOT / "infra/images/clawteam/Dockerfile").read_text()
        self.assertRegex(text, r'(?m)^FROM scratch$')
        self.assertRegex(text, r'(?m)^RUN \["/nyra-legacy-clawteam-disabled-see-CLAWTEAM-MIGRATION.md"\]$')
        self.assertNotRegex(text, r'(?m)^RUN .*git clone')
        self.assertNotRegex(text, r'(?m)^\s*.*pip install --no-cache-dir -e')
        self.assertNotIn('0.0.0.0', text)
        self.assertNotIn('EXPOSE', text)
        self.assertNotIn('HEALTHCHECK', text)

    def test_default_make_and_aio_do_not_reference_overlay_when_present(self):
        # Full checkout includes these; a scoped source export may not.
        paths = [ROOT / "infra/hosts/Makefile", ROOT / "infra/hosts/oracle-vps/docker-compose.aio.yml",
                 ROOT / "infra/hosts/worker-rtx5090/docker-compose.aio.yml"]
        if not all(path.exists() for path in paths):
            self.skipTest("canonical Make/AIO files absent from scoped source export")
        for path in paths:
            self.assertNotIn("docker-compose.clawteam.yml", path.read_text())


if __name__ == "__main__":
    unittest.main()

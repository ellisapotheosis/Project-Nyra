"""Static contracts for optional CRM: never contact a live backend."""
from pathlib import Path
import unittest

import yaml

HOST = Path(__file__).resolve().parents[1]

class TwentyCandidateTests(unittest.TestCase):
    def setUp(self):
        self.config = yaml.safe_load((HOST / "docker-compose.twenty-aio.yml").read_text())
        self.services = self.config["services"]

    def test_independent_private_project(self):
        self.assertEqual(self.config["name"], "nyra-aio-twenty")
        self.assertEqual(set(self.services), {"twenty-db", "twenty-redis", "twenty", "twenty-worker"})
        self.assertTrue(self.config["networks"]["crm-private"]["internal"])
        for name, service in self.services.items():
            self.assertEqual(service["networks"], ["crm-private"])
            self.assertEqual(service["restart"], "no")
            self.assertEqual(service.get("ports", []), ["127.0.0.1:13000:3000"] if name == "twenty" else [])
            self.assertRegex(service["image"], r"@sha256:[a-f0-9]{64}$")
            self.assertNotIn("container_name", service)
        self.assertEqual(set(self.config["volumes"]), {"crm-db", "crm-files", "crm-queue"})
        self.assertTrue(all(v is None for v in self.config["volumes"].values()))

    def test_worker_consistency_and_migration_guard(self):
        server = self.services["twenty"]
        worker = self.services["twenty-worker"]
        self.assertEqual(server["image"], worker["image"])
        for key in ("PG_DATABASE_URL", "REDIS_URL", "ENCRYPTION_KEY", "SERVER_URL", "STORAGE_TYPE"):
            self.assertEqual(server["environment"][key], worker["environment"][key])
        self.assertEqual(worker["environment"]["DISABLE_DB_MIGRATIONS"], "true")
        self.assertEqual(worker["environment"]["DISABLE_CRON_JOBS_REGISTRATION"], "true")
        self.assertEqual(worker["depends_on"]["twenty"]["condition"], "service_healthy")
        self.assertEqual(server["volumes"], worker["volumes"])
        example = (HOST / ".env.twenty-aio.example").read_text()
        self.assertRegex(example, r"(?m)^NYRA_TWENTY_DB_PASSWORD=$")
        self.assertRegex(example, r"(?m)^NYRA_TWENTY_ENCRYPTION_KEY=$")
        self.assertIn("NYRA_TWENTY_DISABLE_DB_MIGRATIONS=true", example)

if __name__ == "__main__":
    unittest.main()

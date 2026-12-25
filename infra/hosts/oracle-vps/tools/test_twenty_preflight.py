"""Exercise the read-only Twenty inventory against fake Docker/ss commands."""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parent / "twenty-preflight.sh"


class TwentyInventoryTests(unittest.TestCase):
    def run_fixture(self, expected, existing):
        with tempfile.TemporaryDirectory() as directory:
            bin_dir = Path(directory)
            docker = bin_dir / "docker"
            docker.write_text("""#!/usr/bin/env bash
set -eu
case "$1 $2" in
  'info --format')
    if [[ $3 == '{{.Name}}' ]]; then echo oracle-fixture;
    else echo 'Architecture=aarch64 CPUs=4 MemoryBytes=25769803776'; fi ;;
  'ps -a')
    if [[ "$EXISTING" == 1 ]]; then
      echo 'deadbeef|twentycrm/twenty:old|twenty-server|oracle|twenty|Exited|0.0.0.0:3000->3000/tcp';
    fi
    echo 'feedbeef|unrelated|other|other|api|Up|' ;;
  'inspect --format')
    test "$EXISTING" = 1 && test "$4" = deadbeef
    echo 'ImageID=sha256:fixture volume nyra_twenty_db_data /var/lib/postgresql/data' ;;
  'volume ls')
    if [[ "$EXISTING" == 1 ]]; then echo 'nyra_twenty_local_storage'; fi
    echo 'unrelated_volume' ;;
  *) echo 'Unexpected Docker invocation' >&2; exit 5 ;;
esac
""")
            docker.chmod(0o700)
            ss = bin_dir / "ss"
            ss.write_text("#!/bin/sh\nprintf 'State Recv-Q Send-Q Local:Port Peer:Port\\nLISTEN 0 10 127.0.0.1:3020 0.0.0.0:*\\n'\n")
            ss.chmod(0o700)
            env = {**os.environ, "PATH": f"{bin_dir}:{os.environ['PATH']}", "EXISTING": str(int(existing))}
            return subprocess.run(["bash", str(SCRIPT), expected], env=env, capture_output=True, text=True, check=False)

    def test_prior_state_requires_preservation(self):
        result = self.run_fixture("oracle-fixture", True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("PRESERVE:", result.stdout)
        self.assertIn("nyra_twenty_local_storage", result.stdout)
        self.assertNotIn("unrelated_volume", result.stdout)
        self.assertIn("127.0.0.1:3020", result.stdout)

    def test_absence_never_claims_empty_workspace(self):
        result = self.run_fixture("oracle-fixture", False)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("UNVERIFIED:", result.stdout)
        self.assertNotIn("PRESERVE:", result.stdout)

    def test_wrong_engine_refuses_inventory(self):
        result = self.run_fixture("wrong-engine", True)
        self.assertEqual(result.returncode, 3)
        self.assertNotIn("deadbeef", result.stdout)


if __name__ == "__main__":
    unittest.main()

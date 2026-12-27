import base64
import hashlib
import hmac
import tempfile
import unittest
from pathlib import Path

from nexus_plugin_setup import make_plugin_env, write_private

class PluginSetupTest(unittest.TestCase):
    def test_derives_audience_specific_key_without_salt_or_master(self):
        result = make_plugin_env("a" * 64, "https://oracle.example.test:8443", "https://oracle.example.test", "owner-1")
        expected = base64.urlsafe_b64encode(hmac.new(b"a"*64,b"nyra-nexus",hashlib.sha256).digest()).decode()
        self.assertIn("NYRA_NEXUS_PLUGIN_AUTH_KEY="+expected, result)
        self.assertNotIn("a"*64, result)
        self.assertNotIn("MASTER_KEY",result)
    def test_rejects_origin_and_owner_injection(self):
        for origin,parent,owner in [("http://example.test","https://parent.test","owner"),("https://parent.test","https://parent.test","owner"),("https://nexus.test/path","https://parent.test","owner"),("https://nexus.test","https://parent.test","owner\nEVIL=1")]:
            with self.assertRaises(ValueError): make_plugin_env("a"*64,origin,parent,owner)
    def test_private_file_does_not_overwrite_or_follow_symlinks(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"env"
            write_private(path,"test\n")
            self.assertEqual(path.stat().st_mode & 0o777,0o600)
            with self.assertRaises(FileExistsError): write_private(path,"replace")
            self.assertEqual(path.read_text(),"test\n")
            link=Path(tmp)/"symlink"; link.symlink_to(path)
            with self.assertRaises(FileExistsError): write_private(link,"replace")

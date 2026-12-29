import json,os,socket,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
import embedding_boot as b
M={'containers':{'backend':{'id':'a'*64},'relay':{'id':'b'*64}}}
class Tests(unittest.TestCase):
 def test_active_socket_not_removed_stale_socket_removed(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/'s';s=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM);s.bind(str(p));s.listen();p.chmod(0o600)
   with patch.object(b,'SOCK',p):
    with self.assertRaises(b.Denied):b.stale_socket()
    self.assertTrue(p.exists());s.close();b.stale_socket();self.assertFalse(p.exists())
 def test_mismatched_container_never_stopped(self):
  with patch.object(b,'inspect',side_effect=b.Denied('identity')),patch.object(b,'docker') as d:
   self.assertRaises(b.Denied,b.stop_exact,'backend',M);d.assert_not_called()
 def test_running_manual_candidate_never_touched(self):
  with patch.object(b,'docker_ready'),patch.object(b,'verify_files'),patch.object(b,'network'),patch.object(b,'resources'),patch.object(b,'inspect',return_value=True),patch.object(b,'docker') as d:
   self.assertRaises(b.Denied,b.start,M);d.assert_not_called()
 def test_failed_relay_readiness_stops_exact_attempted_ids_reverse(self):
  with tempfile.TemporaryDirectory() as d,patch.object(b,'STATE',Path(d)),patch.object(b,'docker_ready'),patch.object(b,'verify_files'),patch.object(b,'network'),patch.object(b,'resources'),patch.object(b,'inspect',return_value=False),patch.object(b,'stale_socket'),patch.object(b,'docker') as cli,patch.object(b,'wait_ready',side_effect=[None,b.Denied('relay')]),patch.object(b,'stop_exact') as stop:
   self.assertRaises(b.Denied,b.start,M);self.assertEqual([x.args[:2] for x in cli.call_args_list],[('start','a'*64),('start','b'*64)]);self.assertEqual([x.args[0] for x in stop.call_args_list],['relay','backend']);self.assertFalse((Path(d)/'active.json').exists())
 def test_missing_ownership_state_stops_nothing(self):
  with tempfile.TemporaryDirectory() as d,patch.object(b,'STATE',Path(d)),patch.object(b,'stop_exact') as stop:
   b.stop(M);stop.assert_not_called()
if __name__=='__main__':unittest.main()

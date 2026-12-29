import shutil,subprocess,tempfile,unittest
from pathlib import Path
from unittest.mock import Mock,patch
import acquire as a
class DownloadCleanup(unittest.TestCase):
    def test_guard_reaps_stubborn_child_before_unlock(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);shutil.copy(a.P/"manifest.json",root)
            child=Mock();child.poll.return_value=None
            child.wait.side_effect=[subprocess.TimeoutExpired("curl",10),0]
            good={"RAM":12000,"In":0,"Out":0,"CFree":100_000_000_000}
            with patch.object(a,"P",root),patch.object(a.shutil,"disk_usage",return_value=Mock(free=100_000_000_000)),patch.object(a,"windows",side_effect=[good,{**good,"RAM":1}]),patch.object(a,"swap",return_value={}),patch.object(a.time,"sleep"),patch.object(a.subprocess,"Popen",return_value=child):
                with self.assertRaisesRegex(RuntimeError,"Resource guard"):a.acquire()
            child.terminate.assert_called_once()
            child.kill.assert_called_once()
            self.assertEqual(child.wait.call_count,2)
if __name__=="__main__":unittest.main()

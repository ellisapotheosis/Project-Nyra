"""No network, no credentials: tampered shared bounds fail before import/use."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT=Path(__file__).resolve().parent
TOOLS=ROOT.parent/'tools'
class ContractTampering(unittest.TestCase):
    def test_python_and_node_reject_changed_contract(self):
        baseline=json.loads((TOOLS/'horde_request_contract.json').read_text())
        for label,update in [
            ('missing token ceiling',{'max_output_tokens':None}),
            ('raised output ceiling',{'max_output_tokens':257}),
            ('raised wire ceiling',{'max_request_bytes':8192}),
            ('changed model',{'model':'auto'}),
            ('changed alias',{'alias':'nyra-free'}),
            ('missing transport ceiling',{'max_transport_bytes':None}),
            ('raised lease ceiling',{'max_lease_bytes':10000}),
            ('bool ceiling',{'max_output_tokens':True}),
            ('unexpected key',{'extra':0}),
        ]:
            with self.subTest(label=label),tempfile.TemporaryDirectory() as d:
                root=Path(d); tools=root/'tools'; pilot=root/'pilot'
                tools.mkdir();pilot.mkdir()
                shutil.copy(TOOLS/'horde_request_contract.py',tools)
                shutil.copy(ROOT/'horde-request-contract.mjs',pilot)
                changed=dict(baseline)
                for k,v in update.items():
                    if v is None: changed.pop(k)
                    else: changed[k]=v
                (tools/'horde_request_contract.json').write_text(json.dumps(changed))
                py=subprocess.run([sys.executable,'-c','import horde_request_contract'],cwd=tools,capture_output=True)
                js=subprocess.run(['node','--input-type=module','-e',"import './horde-request-contract.mjs'"],cwd=pilot,capture_output=True)
                self.assertNotEqual(py.returncode,0,'Python accepted '+label)
                self.assertNotEqual(js.returncode,0,'Node accepted '+label)
    def test_cli_invalid_body_exit_2_without_payload(self):
        for script in ('omni_lease_sender.mjs','provision_lease.mjs'):
            for raw in (b'{SYNTHETIC_CANARY',b'\xff',b'null'):
                with self.subTest(script=script,raw=raw):
                    p=subprocess.run(['node',str(ROOT/script)],input=raw,capture_output=True)
                    self.assertEqual(p.returncode,2)
                    self.assertNotIn(b'SYNTHETIC_CANARY',p.stdout+p.stderr)
                    self.assertNotIn(b' at ',p.stderr)
if __name__=='__main__':unittest.main()

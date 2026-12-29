import hashlib,json,os,pathlib,socket,stat,subprocess,sys,tempfile,time,unittest
HERE=pathlib.Path(__file__).resolve().parent
ROOT=HERE.parents[3]
class NativeTemplates(unittest.TestCase):
 def test_vendor_hashes(self):
  m=json.loads((HERE.parent/'vendor/nerve-patches.json').read_text())
  self.assertEqual(m['commit'],'bfab1d9a88743a450418fde6f8ae734913f6c973')
  self.assertEqual(len(m['ordered_patches']),4)
  for p in m['ordered_patches']:
   self.assertEqual(hashlib.sha256((ROOT/'vendor/nerve'/p['name']).read_bytes()).hexdigest(),p['sha256'])
 def test_catalog_and_owner_boundary(self):
  d=json.loads((HERE/'openclaw.native-guarded.json.example').read_text())
  self.assertEqual(d['gateway']['port'],19190)
  self.assertEqual(d['gateway']['bind'],'loopback')
  self.assertFalse(d['gateway']['auth']['allowTailscale'])
  self.assertEqual(d['gateway']['auth']['token'],'${NYRA_OPENCLAW_NATIVE_TOKEN}')
  self.assertEqual(d['models']['providers']['litellm']['apiKey'],'${NYRA_OPENCLAW_NATIVE_LOCAL_KEY}')
  self.assertEqual(d['agents']['defaults']['model']['primary'],'litellm/nyra-local')
  self.assertEqual(d['agents']['defaults']['model']['fallbacks'],[])
  self.assertFalse(d['cron']['enabled']); self.assertFalse(d['cron']['triggers']['enabled'])
  self.assertEqual(d['tools']['deny'],['*'])
  self.assertFalse(d['agents']['defaults']['fastModeDefault'])
  self.assertTrue(all(x.startswith('http://127.0.0.1:') or x=='https://PRIVATE_TAILSCALE_FQDN.invalid' for x in d['gateway']['controlUi']['allowedOrigins']))
 def test_fixed_proxy_unknown_hosts_and_socket(self):
  with tempfile.TemporaryDirectory() as t:
   root=pathlib.Path(t);(root/'proxy').mkdir(mode=0o700)
   sock=root/'proxy/auth.sock'
   env={**os.environ,'NYRA_NATIVE_PILOT_DIR':str(root)}
   with subprocess.Popen([sys.executable,str(HERE/'codex-usage-proxy.py')],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL) as p:
    try:
     for _ in range(100):
      if sock.is_socket():break
      time.sleep(.02)
     self.assertTrue(sock.is_socket())
     self.assertEqual(stat.S_IMODE(sock.stat().st_mode),0o600)
     for req in (b'CONNECT example.invalid:443 HTTP/1.1\r\n\r\n',b'CONNECT chatgpt.com:80 HTTP/1.1\r\n\r\n',b'GET https://chatgpt.com/ HTTP/1.1\r\n\r\n'):
      with socket.socket(socket.AF_UNIX) as s:
       s.settimeout(2);s.connect(str(sock));s.sendall(req)
       self.assertIn(b'403 Forbidden',s.recv(1024))
     denied=subprocess.run([sys.executable,str(HERE/'codex-usage-proxy.py')],env=env,capture_output=True,timeout=3)
     self.assertNotEqual(denied.returncode,0)
    finally:p.terminate();p.wait(timeout=5)
if __name__=='__main__':unittest.main()

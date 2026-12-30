import copy
import unittest
import tempfile
from pathlib import Path
import os
from kokoro_cpu_trial import *

CID="a"*64;NONCE="b"*32
def spec():
    return {"Id":CID,"Image":IMAGE_ID,"Config":{"Image":IMAGE,"Labels":{LABEL:NONCE},
        "User":"1000:1000","Env":[f"{k}={v}" for k,v in fixture_env(2).items()],
        "Entrypoint":["python"],"Cmd":["-m","uvicorn","api.src.main:app","--host","127.0.0.1","--port","8880","--log-level","warning","--workers","1"]},
        "HostConfig":{"NetworkMode":"none","ReadonlyRootfs":True,"Privileged":False,
        "CapDrop":["ALL"],"SecurityOpt":["no-new-privileges:true"],"RestartPolicy":{"Name":"no"},
        "Memory":2*2**30,"MemorySwap":2*2**30,"NanoCpus":2*10**9,"LogConfig":{"Type":"none"},
        "PidsLimit":256,"Tmpfs":{"/tmp":"rw,exec","/app/api/temp_files":"rw,noexec"}},"Mounts":[]}
class TrialTests(unittest.TestCase):
    def test_exact_cpu_args_and_no_public_network(self):
        for threads in (1,2,4):
            args=create_args(threads,"fixture",NONCE)
            self.assertEqual(args[args.index("--pull")+1],"never")
            self.assertEqual(args[args.index("--network")+1],"none")
            self.assertEqual(args[args.index("--cpus")+1],str(threads))
            self.assertIn("USE_GPU=false",args)
            self.assertIn("DOWNLOAD_MODEL=false",args)
            self.assertNotIn("--publish",args);self.assertNotIn("--volume",args)
            self.assertNotIn("--gpus",args);self.assertNotIn("--privileged",args)
            self.assertIn(IMAGE,args)
    def test_invalid_threads_and_identity(self):
        for threads in (0,3,8,True):
            with self.assertRaises(Denied):create_args(threads,"fixture",NONCE)
        with self.assertRaises(Denied):create_args(1,"../bad",NONCE)
    def test_image_exact_digest_arch(self):
        valid={"Id":IMAGE_ID,"RepoDigests":[IMAGE],"Architecture":"amd64","Os":"linux"}
        self.assertTrue(image_ok(valid))
        for kw in ({"Architecture":"arm64"},{"RepoDigests":[]},{"Id":"sha256:"+CID}):
            self.assertFalse(image_ok({**valid,**kw}))
    def test_container_contract_mutation_rejected(self):
        self.assertTrue(verify_candidate(spec(),CID,NONCE,2))
        for key,val in (("NetworkMode","bridge"),("ReadonlyRootfs",False),("Privileged",True),
                        ("PortBindings",{"8880/tcp":[{}]}),("Binds",["/home:/mnt"]),
                        ("DeviceRequests",[{}]),("NanoCpus",0),("Memory",0),("CapAdd",["SYS_ADMIN"])):
            s=spec();s["HostConfig"][key]=val
            with self.assertRaises(Denied):verify_candidate(s,CID,NONCE,2)
        s=spec();s["Mounts"]=[{"Type":"bind"}]
        with self.assertRaises(Denied):verify_candidate(s,CID,NONCE,2)
    def test_cleanup_identity_distinct_from_security_contract(self):
        s=spec();s["HostConfig"]["NetworkMode"]="bridge"
        verify_identity(s,CID,NONCE)
        with self.assertRaises(Denied):verify_candidate(s,CID,NONCE,2)
        with self.assertRaises(Denied):verify_identity(s,CID,"c"*32)
    def test_daemon_and_memory_gate(self):
        d={"Name":"expected","OSType":"linux","Architecture":"x86_64","NCPU":8}
        match_daemon(d,"expected",4)
        for changes in ({"Name":"other"},{"Architecture":"aarch64"},{"NCPU":4}):
            with self.assertRaises(Denied):match_daemon({**d,**changes},"expected",4)
        check_wsl_memory("MemAvailable: 6291456 kB\n")
        for text in ("","MemAvailable: 6291455 kB","MemAvailable: 9999999 kB\nMemAvailable: 9999999 kB"):
            with self.assertRaises(Denied):check_wsl_memory(text)
    def test_key_file_owner_only_single_link(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            p=root/"trial.local"
            fd=os.open(p,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
            with os.fdopen(fd,"w") as f: f.write("a"*64)
            self.assertEqual(read_key(p),"a"*64)
            q=root/"second.local"
            os.link(p,q)
            with self.assertRaises(Denied):read_key(p)
            q.unlink()
            p.chmod(0o644)
            with self.assertRaises(Denied):read_key(p)

    def test_probe_fixed_loopback_and_no_redirect(self):
        self.assertIn("http://127.0.0.1:8880",PROBE)
        self.assertIn("ProxyHandler({})",PROBE)
        self.assertIn(FIXTURE,PROBE)
        self.assertIn("redirect_request",PROBE)

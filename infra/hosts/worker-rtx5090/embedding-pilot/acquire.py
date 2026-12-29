#!/usr/bin/env python3
"""Acquisition only. Exact approved public model; no provider credentials or model load."""
import argparse,fcntl,hashlib,json,os,pathlib,shutil,stat,subprocess,time
P=pathlib.Path(__file__).resolve().parent
BASE="https://huggingface.co/Xenova/bge-base-en-v1.5/resolve/4d6cd88e18e51a5e020c2c305726d76ada9c03cf/"
def swap():
    return {x.split()[0]:int(x.split()[1]) for x in pathlib.Path("/proc/vmstat").read_text().splitlines() if x.split()[0] in ("pswpin","pswpout")}
def windows():
    r=subprocess.run(["/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe","-NoProfile","-NonInteractive","-Command","$m=Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory; $v=Get-Volume -DriveLetter C; [pscustomobject]@{RAM=$m.AvailableMBytes;In=$m.PagesInputPersec;Out=$m.PagesOutputPersec;CFree=$v.SizeRemaining}|ConvertTo-Json -Compress"],capture_output=True,timeout=12,check=True)
    return json.loads(r.stdout)
def verify(path,meta):
    fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    with os.fdopen(fd,"rb") as f:
        before=os.fstat(f.fileno())
        fp=lambda st:(st.st_dev,st.st_ino,st.st_size,st.st_mtime_ns,st.st_ctime_ns)
        if not stat.S_ISREG(before.st_mode) or before.st_uid!=os.getuid() or before.st_mode&0o077 or before.st_size!=meta["bytes"]:raise ValueError("Artifact ownership or size mismatch")
        got=hashlib.file_digest(f,"sha256").hexdigest()
        if got!=meta["sha256"] or fp(os.fstat(f.fileno()))!=fp(before) or fp(path.lstat())!=fp(before):raise ValueError("SHA or fingerprint mismatch")
        os.posix_fadvise(f.fileno(),0,0,os.POSIX_FADV_DONTNEED)
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--confirmed-download",action="store_true")
    if not parser.parse_args().confirmed_download:raise SystemExit("Explicit acquisition confirmation required")
    os.umask(0o077)
    if P.is_symlink() or P.stat().st_uid!=os.getuid() or stat.S_IMODE(P.stat().st_mode)!=0o700:raise ValueError("Expected private pilot directory")
    lock=os.open(P/"acquire.lock",os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
    try:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        acquire()
    finally:os.close(lock)
def acquire():
    m=json.loads((P/"manifest.json").read_text())
    pre=m["preprocessing"]
    allowed={"onnx/model_quantized.onnx","tokenizer.json","config.json","tokenizer_config.json","special_tokens_map.json","vocab.txt","quantize_config.json"}
    if m["revision"]!="4d6cd88e18e51a5e020c2c305726d76ada9c03cf" or m["download_bytes"]!=111028123 or set(m["assets"])!=allowed or sum(x["bytes"] for x in m["assets"].values())!=111028123 or hashlib.sha256(json.dumps(pre,sort_keys=True,separators=(",",":")).encode()).hexdigest()!="1cde7493ab93f51a69d87f608edc04b13da420dee92cec8d3e7602327d282e59" or any(pre["artifact_sha256"][k]!=v["sha256"] for k,v in m["assets"].items()):raise ValueError("Manifest changed")
    if shutil.disk_usage(P).free<50_000_000_000:raise ValueError("WSL disk reserve")
    w=windows()
    if w["RAM"]<8192 or w["In"]>2500 or w["Out"] or w["CFree"]<50_000_000_000:raise ValueError("Initial resource guard")
    root=P/"assets";root.mkdir(mode=0o700,exist_ok=True);(root/"onnx").mkdir(mode=0o700,exist_ok=True)
    for directory in (root,root/"onnx"):
        if directory.is_symlink() or directory.stat().st_uid!=os.getuid() or directory.stat().st_mode&0o777!=0o700:raise ValueError("Unexpected assets directory")
    baseline=swap(); env={"HOME":str(P),"PATH":"/usr/bin:/bin","LANG":"C.UTF-8"}
    for name,meta in m["assets"].items():
        dest=root/name
        if not dest.resolve().is_relative_to(root):raise ValueError("Invalid artifact path")
        if dest.exists():
            verify(dest,meta);print("verified existing",name,meta["bytes"],flush=True);continue
        part=dest.with_name(dest.name+".partial")
        if part.exists() or part.is_symlink():raise ValueError("Existing partial: inspect before retry")
        cmd=["/usr/bin/curl","--disable","--fail","--location","--silent","--show-error","--proto","=https","--proto-redir","=https","--connect-timeout","15","--max-time","180","--limit-rate","8M","--max-filesize",str(max(4096,meta["bytes"])),"--output",str(part),BASE+name]
        proc=subprocess.Popen(cmd,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,env=env)
        badin=badout=0
        try:
            while proc.poll() is None:
                time.sleep(5)
                if proc.poll() is not None:break
                w=windows();badin=badin+1 if w["In"]>2500 else 0;badout=badout+1 if w["Out"] else 0
                if w["RAM"]<6144 or w["CFree"]<50_000_000_000 or badin>=3 or badout>=2 or swap()!=baseline:raise RuntimeError("Resource guard")
            if proc.returncode:raise RuntimeError("Download failed; code "+str(proc.returncode)+"; partial retained")
            if dest.exists() or dest.is_symlink():raise ValueError("Unexpected destination")
            # Verify the final promoted path; a failed hash is not accepted.
            os.rename(part,dest)
            verify(dest,meta)
            print("verified",name,meta["bytes"],flush=True)
        except BaseException:
            if proc.poll() is None:
                proc.terminate()
                try:proc.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait()
            raise
    print("all_artifacts_verified_no_model_loaded",True,flush=True)
if __name__=="__main__":main()

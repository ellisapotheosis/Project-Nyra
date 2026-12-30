#!/usr/bin/env python3
import fcntl, hashlib, json, os, pathlib, shutil, stat, subprocess, sys, time
import asset_verify
ROOT=pathlib.Path.home()/"nyra-glimmer-pilot-20261229"
HF="https://huggingface.co/Nu0p/Muse-Glimmer-1.5-30B-Abliterated-GGUF/resolve/742f59a07520af64e26ea15871c67f245c7a7e92/"
GH="https://github.com/ggml-org/llama.cpp/releases/download/b13793/"
ASSETS=[
(HF,"Muse-Glimmer-1.5-30B-Abliterated-INT4-Q4_K.gguf",18409163232,"a0e20d2a8e0611c18e4a11701ebb594f91211ed5f2ef3b83ca387230a7aaec77"),
(HF,"mmproj-Muse-Glimmer-1.5-30B-INT4.gguf",1664293760,"7b7ccaf0d05732d42c6c41add16616086cffdf426c7c55b9460db82429da2827"),
(GH,"llama-b13793-bin-ubuntu-cuda-12.8-x64.tar.gz",None,"6dc99c44ee5772f19ae2b2e52c43df744245bae2df4787f0f38089f4835f53e0"),
(GH,"cudart-llama-b13793-bin-ubuntu-cuda-12.8-x64.tar.gz",None,"0f477e3b3da71b157ec5946d3652ac9701f1fe2dd4bde301ed4a96bef1550f6d"),
(HF,"LICENSE",None,None),(HF,"USAGE_POLICY.md",None,None)]
def main():
    os.umask(0o077)
    if os.geteuid()==0 or ROOT.is_symlink() or not ROOT.is_dir() or ROOT.stat().st_uid!=os.getuid() or stat.S_IMODE(ROOT.stat().st_mode)!=0o700:
        raise SystemExit("Unexpected owner or directory mode")
    lock=os.open(ROOT / "acquire.lock", os.O_CREAT | os.O_NOFOLLOW | os.O_RDWR, 0o600)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        raise SystemExit("Acquisition already active")
    env={"HOME":str(ROOT),"PATH":"/usr/bin:/bin","LANG":"C.UTF-8"}
    for base,name,size,expected in ASSETS:
        dest=ROOT/name
        part=ROOT/(name+".partial")
        if any(p.is_symlink() for p in (dest,part)):
            raise SystemExit("Symlink rejected")
        if dest.exists():
            if not dest.is_file() or (size and dest.stat().st_size!=size):
                raise SystemExit("Existing file verification failed")
            if expected: asset_verify.verify_asset(dest,expected,size)
            print("verified existing",name,flush=True)
            continue
        if shutil.disk_usage(ROOT).free<50_000_000_000:
            raise SystemExit("WSL disk headroom below 50 GB")
        print("downloading",name,flush=True)
        cmd=["/usr/bin/curl","--disable","--fail","--location","--silent","--show-error","--proto","=https","--proto-redir","=https","--connect-timeout","20","--retry","2","--retry-delay","5","--limit-rate","8M","--continue-at","-","--output",str(part),base+name]
        proc=subprocess.Popen(cmd,env=env,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        elevated_input=0
        elevated_output=0
        def swap_counters():
            return {line.split()[0]:int(line.split()[1]) for line in pathlib.Path("/proc/vmstat").read_text().splitlines() if line.split()[0] in ("pswpin","pswpout")}
        previous_swap=swap_counters()
        try:
            while proc.poll() is None:
                time.sleep(20)
                if proc.poll() is not None:
                    break
                check=subprocess.run(["/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe","-NoProfile","-NonInteractive","-Command","$m=Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory; $v=Get-Volume -DriveLetter C; [pscustomobject]@{AvailableMBytes=$m.AvailableMBytes;PagesInputPersec=$m.PagesInputPersec;PagesOutputPersec=$m.PagesOutputPersec;FreeBytes=$v.SizeRemaining}|ConvertTo-Json -Compress"], capture_output=True,timeout=12,check=True)
                m=json.loads(check.stdout)
                current_swap=swap_counters()
                elevated_input = elevated_input+1 if m["PagesInputPersec"]>2500 else 0
                elevated_output = elevated_output+1 if m["PagesOutputPersec"]>0 else 0
                if m["AvailableMBytes"]<6144 or m["FreeBytes"]<50_000_000_000 or elevated_input>=3 or elevated_output>=2 or current_swap!=previous_swap:
                    raise RuntimeError("Resource threshold exceeded")
                previous_swap=current_swap
                print("checkpoint",name,part.stat().st_size if part.exists() else 0,"RAM MiB",m["AvailableMBytes"],"page input/output",m["PagesInputPersec"],m["PagesOutputPersec"],flush=True)
        except (Exception,KeyboardInterrupt):
            if proc.poll() is None:
                proc.terminate()
                try: proc.wait(timeout=10)
                except subprocess.TimeoutExpired: pass
            raise SystemExit("Transfer paused by resource monitor; retained partial")
        if proc.returncode:
            raise SystemExit("transfer failed; retained partial, code "+str(proc.returncode))
        if size and part.stat().st_size!=size:
            raise SystemExit("Size mismatch; retained partial")
        if not expected and part.stat().st_size>1_000_000:
            raise SystemExit("Unexpected policy file size")
        # Rename changes ctime. Hash the final inode/path, not the partial's
        # old fingerprint. A failed hash never becomes an accepted receipt.
        original=asset_verify.fingerprint(part)
        if dest.exists() or dest.is_symlink():raise SystemExit("Destination appeared during acquisition")
        os.rename(part,dest)
        try:
            if expected:
                _,verified=asset_verify.verify_asset(dest,expected,size)
                final_size=verified['size']
            else: final_size=asset_verify.fingerprint(dest)['size']
        except (OSError,ValueError):
            # Retain the failed transfer under its partial name only when
            # it is still the exact promoted inode and the name is vacant.
            current=asset_verify.fingerprint(dest)
            if (current['dev'],current['inode'])==(original['dev'],original['inode']) and not part.exists() and not part.is_symlink():
                os.rename(dest,part)
            raise
        print("verified",name,final_size,"sha256" if expected else "pinned source",flush=True)
    print("ACQUISITION_COMPLETE; no model loaded",flush=True)
if __name__=="__main__": main()

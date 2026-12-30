#!/usr/bin/env python3
"""Single pinned Glimmer text canary with an explicit resource guard."""
import fcntl,json,os,pathlib,select,signal,socket,stat,subprocess,time,threading,urllib.request,urllib.error
P=pathlib.Path.home()/'nyra-glimmer-pilot-20261229'
def swap():
    return {line.split()[0]:int(line.split()[1]) for line in pathlib.Path('/proc/vmstat').read_text().splitlines() if line.split()[0] in ('pswpin','pswpout')}
def windows():
    r=subprocess.run(['/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe','-NoProfile','-NonInteractive','-Command','$m=Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory; [pscustomobject]@{AvailableMBytes=$m.AvailableMBytes;PagesInputPersec=$m.PagesInputPersec;PagesOutputPersec=$m.PagesOutputPersec;PageReadsPersec=$m.PageReadsPersec;PageWritesPersec=$m.PageWritesPersec;CommittedBytes=$m.CommittedBytes;CommitLimit=$m.CommitLimit;ModifiedPageListBytes=$m.ModifiedPageListBytes}|ConvertTo-Json -Compress'],capture_output=True,timeout=12,check=True)
    return json.loads(r.stdout)
def gpu():
    raw=subprocess.check_output(['/usr/lib/wsl/lib/nvidia-smi','--query-gpu=memory.used,memory.free,temperature.gpu','--format=csv,noheader,nounits'],timeout=5).decode().strip()
    return tuple(map(float,raw.split(',')))
def await_start_gate():
    raw=os.environ.pop('NYRA_GUARD_START_FD',None)
    if raw is None:return  # direct, owner-controlled launcher
    fd=int(raw)
    if fd<3:raise ValueError('Invalid guard startup descriptor')
    try:
        if not select.select([fd],[],[],15)[0] or os.read(fd,1)!=b'1':
            raise ValueError('Manual lifecycle did not confirm guard ownership')
    finally:os.close(fd)
def main():
    await_start_gate()
    os.umask(0o077)
    meta=json.loads((P/'runtime-verified.json').read_text())
    binary=(P/meta['server']).resolve(strict=True)
    if not binary.is_relative_to(P/'runtime-b13793'):raise ValueError('Runtime path mismatch')
    key=P/'runtime-key.local'
    if key.is_symlink() or key.stat().st_uid!=os.getuid() or stat.S_IMODE(key.stat().st_mode)!=0o600:
        raise ValueError('Runtime key must remain owner-only')
    lock=os.open(P/'runtime.lock',os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
    try:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        with socket.socket() as s:s.bind(('127.0.0.1',21436))
        initial=windows(); g=gpu()
        if initial['AvailableMBytes']<6144 or initial['PagesOutputPersec']>0 or initial['PagesInputPersec']>2500 or g[0]>512 or g[1]<23000:
            raise ValueError('Insufficient initial RAM/GPU headroom')
        initial_swap=swap()
        env={'HOME':str(P),'PATH':'/usr/bin:/bin','LD_LIBRARY_PATH':meta['library_path'],'LANG':'C.UTF-8'}
        help_text=subprocess.run([str(binary),'--help'],env=env,capture_output=True,timeout=20,check=True)
        h=(help_text.stdout+help_text.stderr).decode(errors='replace')
        flags=['--fit-target','--fit','--jinja','--no-ui','--no-agent','--ctx-size','--parallel','--api-key-file','--alias','--batch-size','--ubatch-size','--load-mode','--lazy-mode','--verbosity']
        if any(flag not in h for flag in flags):raise ValueError('Server help lacks required options')
        args=[str(binary),'--model',str(P/'Muse-Glimmer-1.5-30B-Abliterated-INT4-Q4_K.gguf'),'--alias','Muse-Glimmer-1.5-30B-Abliterated-INT4-Q4_K','--host','127.0.0.1','--port','21436','--api-key-file',str(key),'--ctx-size','4096','--parallel','1','--fit','on','--fit-target','2048','--batch-size','512','--ubatch-size','128','--jinja','--no-ui','--no-agent','--load-mode','dio','--lazy-mode','off','-lv','4']
        # No vision projector, router, drafter, external URL, UI, MCP, tools or model auto-download.
        pid_path=P/'runtime-dio-proof.pid'
        log_path=P/'runtime-text-server-dio-proof.log'
        if os.path.lexists(pid_path) or os.path.lexists(log_path):
            raise ValueError('Existing runtime PID/log; archive only after verified stop')
        # All file reservations are exclusive and precede spawning. Keep
        # reserved evidence files on failure for the owner to inspect/archive.
        proc=None
        with pid_path.open('x') as pidfile, log_path.open('x') as logfile:
            try:
                proc=subprocess.Popen(args,cwd=P,env=env,stdin=subprocess.DEVNULL,stdout=logfile,stderr=logfile,start_new_session=True)
                pidfile.write(str(proc.pid))
                pidfile.flush()
                os.fsync(pidfile.fileno())
                direct_evidence=threading.Event()
                model_stat=(P/'Muse-Glimmer-1.5-30B-Abliterated-INT4-Q4_K.gguf').stat()
                def inspect_model_fd():
                    fd_dir=pathlib.Path('/proc')/str(proc.pid)/'fd'
                    while proc.poll() is None and not direct_evidence.is_set():
                        try:
                            for fd in fd_dir.iterdir():
                                try:
                                    st=fd.stat()
                                    if st.st_ino!=model_stat.st_ino or st.st_dev!=model_stat.st_dev:continue
                                    info=(fd_dir.parent/'fdinfo'/fd.name).read_text()
                                    flags=next((int(l.split()[1],8) for l in info.splitlines() if l.startswith('flags:')),0)
                                    if flags & os.O_DIRECT:
                                        direct_evidence.set()
                                        return
                                except (OSError,ValueError):continue
                        except OSError:pass
                        time.sleep(.05)
                threading.Thread(target=inspect_model_fd,daemon=True).start()
                started=time.monotonic();ready=False;bad_input=0;bad_output=0
                opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
                while proc.poll() is None:
                    time.sleep(5)
                    if proc.poll() is not None:break
                    w=windows();g=gpu()
                    text=(P/'runtime-text-server-dio-proof.log').read_text(errors='replace').lower()
                    if 'falling back to buffered i/o' in text: raise RuntimeError('DirectIO fallback detected')
                    bad_input=bad_input+1 if w['PagesInputPersec']>2500 else 0
                    bad_output=bad_output+1 if w['PagesOutputPersec']>0 else 0
                    current_swap=swap()
                    if w['AvailableMBytes']<6144 or bad_input>=3 or bad_output>=2 or current_swap!=initial_swap or g[1]<2048 or g[2]>=90:
                        print(json.dumps({'status':'resource_guard_trigger','windows':w,'gpu_used_mib':g[0],'gpu_free_mib':g[1],'gpu_temp_c':g[2],'consecutive_high_page_input':bad_input,'consecutive_page_output':bad_output,'wsl_swap_delta':{k:current_swap[k]-initial_swap[k] for k in initial_swap}}),flush=True)
                        raise RuntimeError('Canary resource guard exceeded')
                    if not ready:
                        try:
                            with opener.open('http://127.0.0.1:21436/health',timeout=2) as r:
                                ready=r.status==200
                        except (urllib.error.URLError,OSError):pass
                        if ready and not direct_evidence.is_set() and 'opened with direct i/o' not in text:raise RuntimeError('DirectIO mode not evidenced')
                        if ready:print(json.dumps({'status':'ready_health_only','direct_io_kernel_fd':direct_evidence.is_set(),'direct_io_logged':'opened with direct i/o' in text,'load_seconds':round(time.monotonic()-started,2),'gpu_used_mib':g[0],'gpu_free_mib':g[1],'windows_available_mib':w['AvailableMBytes']}),flush=True)
                        elif time.monotonic()-started>240:raise RuntimeError('Load timeout')
                    else:print(json.dumps({'status':'resource_checkpoint','gpu_used_mib':g[0],'gpu_free_mib':g[1],'gpu_temp_c':g[2],'windows_available_mib':w['AvailableMBytes'],'page_input':w['PagesInputPersec'],'page_output':w['PagesOutputPersec']}),flush=True)
            except (Exception,KeyboardInterrupt) as exc:
                print('guard_event',str(exc) if isinstance(exc,RuntimeError) else type(exc).__name__,flush=True)
                raise SystemExit('Canary stopped or termination requested by guard; verify PID and GPU recovery') from exc
            finally:
                # Also runs for BaseException, failed PID write/flush, failed
                # model stat/thread/opener setup, or a failed diagnostic print.
                if proc is not None and proc.poll() is None:
                    proc.terminate()
                    try:proc.wait(timeout=30)
                    except subprocess.TimeoutExpired:
                        raise RuntimeError('Scoped graceful termination incomplete; no force')
            if proc is not None:print('Canary exited',proc.returncode,flush=True)
    finally:os.close(lock)
if __name__=='__main__':main()

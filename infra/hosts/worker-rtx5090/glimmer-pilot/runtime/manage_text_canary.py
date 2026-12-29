#!/usr/bin/env python3
"""Owner-only manual lifecycle for the proven Glimmer text pilot; no autostart."""
import argparse,fcntl,hashlib,json,os,pathlib,signal,subprocess,time,datetime
import prepare_runtime
P=pathlib.Path.home()/'nyra-glimmer-pilot-20261229'
E=pathlib.Path.home()/'nyra-approved-pilot-20261229/worker-edge/infra/hosts/worker-rtx5090'
GUARD='runtime-guard-dio-proof.pid';SERVER='runtime-dio-proof.pid'
def pid(name):
    path=P/name
    if not path.exists():return None
    n=int(path.read_text().strip())
    return n if pathlib.Path('/proc',str(n)).exists() else None
def expected_server():
    m=json.loads((P/'runtime-verified.json').read_text())
    return (P/m['server']).resolve()
def checked_server():
    g=pid(GUARD); s=pid(SERVER)
    if not s and not g:return None,None
    if not g or not s:raise ValueError('Partial live identity; refuse action')
    proc=pathlib.Path('/proc',str(s)); guard=pathlib.Path('/proc',str(g))
    if proc.stat().st_uid!=os.getuid() or guard.stat().st_uid!=os.getuid() or proc.joinpath('exe').resolve()!=expected_server():
        raise ValueError('Runtime PID ownership changed')
    parent=next((int(x.split()[1]) for x in proc.joinpath('status').read_text().splitlines() if x.startswith('PPid:')),None)
    if parent!=g:raise ValueError('Runtime supervision mismatch')
    return g,s
def compose(args):
    cmd=['docker','--host','unix:///var/run/docker.sock','compose','--project-name','nyra-glimmer-edge-pilot','--project-directory',str(E),'--env-file',str(E/'.env.glimmer-runtime-edge.local'),'-f',str(E/'docker-compose.vllm-edge-pilot.yml'),'-f',str(E/'docker-compose.glimmer-runtime-auth.override.yml'),'--profile','vllm-edge-pilot']
    r=subprocess.run(cmd+args,env={'HOME':str(pathlib.Path.home()),'PATH':os.environ['PATH']},capture_output=True,timeout=40)
    if r.returncode:raise ValueError('Scoped edge Compose action failed; inspect privately')
def start_guard():
    # Reserve both artifacts before spawning. The guard cannot start its
    # GPU process until we have durably recorded its own exact PID.
    with (P/GUARD).open('x') as pidfile, (P/'runtime-guard-dio-proof.log').open('x') as log:
        read_fd,write_fd=os.pipe()
        proc=None
        env=dict(os.environ,NYRA_GUARD_START_FD=str(read_fd))
        try:
            proc=subprocess.Popen(['/usr/bin/python3','-B',str(P/'launch_text_canary_dio_proof.py')],cwd=P,env=env,stdin=subprocess.DEVNULL,stdout=log,stderr=log,start_new_session=True,close_fds=True,pass_fds=(read_fd,))
            os.close(read_fd);read_fd=None
            pidfile.write(str(proc.pid))
            pidfile.flush()
            os.fsync(pidfile.fileno())
            if os.write(write_fd,b'1')!=1:raise OSError('Guard activation failed')
        except BaseException:
            # Without the gate byte, the guard cannot spawn llama-server.
            # Close the pipe first to unblock it; scope any termination to
            # only the child we started. Never force kill or retry.
            os.close(write_fd);write_fd=None
            if proc is not None and proc.poll() is None:
                try:proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.terminate()
                    try:proc.wait(timeout=15)
                    except subprocess.TimeoutExpired:raise RuntimeError('Scoped guard termination incomplete; no force')
            raise
        finally:
            if read_fd is not None:os.close(read_fd)
            if write_fd is not None:os.close(write_fd)
def main():
    os.umask(0o077)
    a=argparse.ArgumentParser();a.add_argument('action',choices=['status','stop','start']);a.add_argument('--confirmed',action='store_true');args=a.parse_args()
    if args.action=='status':
        g,s=checked_server();print(json.dumps({'guard_active':bool(g),'server_active':bool(s)}));return
    if not args.confirmed:raise ValueError('Manual owner confirmation flag required')
    fd=os.open(P/'manual-lifecycle.lock',os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
    try:
        fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
        g,s=checked_server()
        if args.action=='stop':
            compose(['stop','inference-edge'])
            if s:
                os.kill(s,signal.SIGTERM)
                for _ in range(30):
                    if not pathlib.Path('/proc',str(s)).exists():break
                    time.sleep(1)
                if pathlib.Path('/proc',str(s)).exists():raise ValueError('Scoped graceful stop incomplete; no force')
            print('Pilot edge stopped; model stop requested and verified. Serve route handled separately.')
        else:
            if g or s:raise ValueError('Model already active')
            prepare_runtime.verify()
            with expected_server().open('rb') as binary:
                if hashlib.file_digest(binary,'sha256').hexdigest()!=(P/'runtime-server.sha256').read_text().strip():raise ValueError('Server binary changed')
            # Archive only known pilot-owned logs and PID files; no model/key deletion.
            archive=P/'runtime-runs'/datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
            archive.mkdir(parents=True,mode=0o700)
            for name in (GUARD,SERVER,'runtime-guard-dio-proof.log','runtime-text-server-dio-proof.log'):
                f=P/name
                if f.exists():
                    if f.is_symlink() or not f.is_file() or f.stat().st_uid!=os.getuid():raise ValueError('Unexpected pilot log')
                    f.rename(archive/name)
            start_guard()
            print('Guard initiated. Verify readiness, auth and synthetic response before manually starting edge.')
    finally:os.close(fd)
if __name__=='__main__':main()

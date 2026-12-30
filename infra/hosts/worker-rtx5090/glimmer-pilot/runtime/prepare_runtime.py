#!/usr/bin/env python3
"""Verify pinned owner-approved model/runtime assets and extract isolated runtime."""
import hashlib,json,os,pathlib,posixpath,shutil,stat,subprocess,tarfile
import asset_verify
P=pathlib.Path.home()/'nyra-glimmer-pilot-20261229'
A={
'Muse-Glimmer-1.5-30B-Abliterated-INT4-Q4_K.gguf':(18409163232,'a0e20d2a8e0611c18e4a11701ebb594f91211ed5f2ef3b83ca387230a7aaec77'),
'mmproj-Muse-Glimmer-1.5-30B-INT4.gguf':(1664293760,'7b7ccaf0d05732d42c6c41add16616086cffdf426c7c55b9460db82429da2827'),
'llama-b13793-bin-ubuntu-cuda-12.8-x64.tar.gz':(None,'6dc99c44ee5772f19ae2b2e52c43df744245bae2df4787f0f38089f4835f53e0'),
'cudart-llama-b13793-bin-ubuntu-cuda-12.8-x64.tar.gz':(None,'0f477e3b3da71b157ec5946d3652ac9701f1fe2dd4bde301ed4a96bef1550f6d')}
def inside(n):
    return n not in ('','.','..') and not n.startswith('/') and not n.startswith('../') and '\\' not in n
def verify():
    result={}
    for name,(size,digest) in A.items():
        f=P/name
        if f.is_symlink() or not f.is_file() or f.stat().st_uid!=os.getuid():
            raise ValueError('Missing or nonregular approved artifact: '+name)
        if size is not None and f.stat().st_size!=size:
            raise ValueError('Size mismatch: '+name)
        verification,verified=asset_verify.verify_asset(f,digest,size)
        result[name]={'bytes':verified['size'],'sha256':digest,'verification':verification}
    return result
def main():
    os.umask(0o077)
    if P.is_symlink() or stat.S_IMODE(P.stat().st_mode)!=0o700 or os.getuid()==0:
        raise ValueError('Unexpected pilot ownership')
    result=verify()
    print(json.dumps({'verified':result}),flush=True)
    if shutil.disk_usage(P).free<50_000_000_000:raise ValueError('Disk safety reserve insufficient')
    root=P/'runtime-b13793'
    if root.exists() or root.is_symlink():raise ValueError('Runtime directory already exists; no overwrite')
    archives=[]; paths={}; total=0
    for n in A:
        if not n.endswith('.tar.gz'): continue
        t=tarfile.open(P/n,'r:gz');members=t.getmembers()
        for m in members:
            norm=posixpath.normpath(m.name)
            if norm=='.' and m.isdir():continue
            if not inside(norm) or any(part=='..' for part in pathlib.PurePosixPath(m.name).parts) or m.isdev() or m.isfifo():
                raise ValueError('Unsafe archive member')
            if m.issym() or m.islnk():
                target=posixpath.normpath(posixpath.join(posixpath.dirname(norm),m.linkname) if m.issym() else m.linkname)
                if not inside(target) or m.linkname.startswith('/'):raise ValueError('Unsafe archive link')
            if norm in paths and not (m.isdir() and paths[norm]):raise ValueError('Overlapping archive files')
            paths[norm]=m.isdir();total+=m.size
            if total>8_000_000_000 or len(paths)>20000:raise ValueError('Archive expansion bound exceeded')
        archives.append((t,members))
    root.mkdir(mode=0o700)
    for t,members in archives:
        with t:t.extractall(root,members=members,filter='data')
    binaries=[x for x in root.rglob('llama-server') if x.is_file() and not x.is_symlink()]
    if len(binaries)!=1:raise ValueError('Ambiguous server binary')
    b=binaries[0].resolve()
    if not b.is_relative_to(root):raise ValueError('Binary escaped private runtime')
    env={'HOME':str(P),'PATH':'/usr/bin:/bin','LD_LIBRARY_PATH':':'.join(dict.fromkeys([str(b.parent),*map(str,{x.parent for x in root.rglob('lib*.so*') if x.is_file()}),'/usr/lib/wsl/lib'])),'LANG':'C.UTF-8'}
    help_result=subprocess.run([str(b),'--help'],env=env,capture_output=True,timeout=30,check=True)
    h=help_result.stdout.decode(errors='replace')+help_result.stderr.decode(errors='replace')
    flags=['--api-key-file','--host','--port','--no-ui','--no-agent','--ctx-size','--n-gpu-layers','--parallel','--alias']
    if any(v not in h for v in flags):raise ValueError('Required server option unavailable')
    ver=subprocess.run([str(b),'--version'],env=env,capture_output=True,timeout=30,check=True)
    if '13793' not in (ver.stdout+ver.stderr).decode(errors='replace'):raise ValueError('Runtime version mismatch')
    meta={'server':str(b.relative_to(P)),'library_path':env['LD_LIBRARY_PATH'],'required_flags_verified':flags,'expanded_bytes':total,'files':len(paths),'version':'b13793','model_loaded':False}
    (P/'runtime-verified.json').open('x').write(json.dumps(meta,indent=2)+'\n')
    print(json.dumps({k:v for k,v in meta.items() if k!='library_path'}))
if __name__=='__main__':main()

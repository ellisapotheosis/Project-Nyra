"""Private pilot artifact hash receipts. Never trust a changed file."""
import hashlib,json,os,pathlib,stat,tempfile
def _open(path):
    fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    info=os.fstat(fd)
    if not stat.S_ISREG(info.st_mode) or info.st_uid!=os.getuid() or info.st_mode&0o077:
        os.close(fd);raise ValueError('Artifact ownership or file type invalid')
    return fd
def _fingerprint_fd(fd):
    s=os.fstat(fd)
    return dict(dev=s.st_dev,inode=s.st_ino,size=s.st_size,mtime_ns=s.st_mtime_ns,ctime_ns=s.st_ctime_ns)
def fingerprint(path):
    fd=_open(path)
    try:return _fingerprint_fd(fd)
    finally:os.close(fd)
def advise_clean_cache(path):
    fd=_open(path)
    try:os.posix_fadvise(fd,0,0,os.POSIX_FADV_DONTNEED)
    finally:os.close(fd)
def hash_file(path,expected):
    fd=_open(path)
    try:
        before=_fingerprint_fd(fd)
        os.posix_fadvise(fd,0,0,os.POSIX_FADV_SEQUENTIAL)
        with os.fdopen(os.dup(fd),'rb') as f:got=hashlib.file_digest(f,'sha256').hexdigest()
        if got!=expected or _fingerprint_fd(fd)!=before or fingerprint(path)!=before:raise ValueError('Hash or fingerprint mismatch')
        os.posix_fadvise(fd,0,0,os.POSIX_FADV_DONTNEED)
    finally:os.close(fd)
    return before
def receipt(path):
    return path.parent/'.verified-assets.json'
def _read(path):
    if not path.exists():return {}
    fd=_open(path)
    with os.fdopen(fd,'r') as f:
        if os.fstat(f.fileno()).st_size>100_000:raise ValueError('Receipt too large')
        x=json.load(f)
    if not isinstance(x,dict):raise ValueError('Invalid receipt')
    return x
def record_verified(path,expected,verified_fingerprint):
    # Never sample a new fingerprint and bless it with an earlier hash.
    # A later replacement leaves a stale receipt which will not match.
    if fingerprint(path)!=verified_fingerprint:raise ValueError('Artifact changed before receipt')
    f=receipt(path);data=_read(f)
    data[path.name]={'sha256':expected,'fingerprint':dict(verified_fingerprint)}
    fd,tmp=tempfile.mkstemp(dir=path.parent,prefix='.asset-receipt-')
    try:
        os.fchmod(fd,0o600)
        with os.fdopen(fd,'w') as out:json.dump(data,out,sort_keys=True);out.write('\n');out.flush();os.fsync(out.fileno())
        os.replace(tmp,f)
    finally:
        if os.path.exists(tmp):os.unlink(tmp)
def verify_asset(path,expected,size=None):
    info=fingerprint(path)
    if size is not None and info['size']!=size:raise ValueError('Size mismatch')
    entry=_read(receipt(path)).get(path.name)
    if entry=={'sha256':expected,'fingerprint':info} and fingerprint(path)==info:return 'verified receipt',info
    verified=hash_file(path,expected)
    if size is not None and verified['size']!=size:raise ValueError('Size mismatch')
    record_verified(path,expected,verified)
    return 'verified hash',verified

"""Offline owner-only local profile shape check; does not prove GPU or egress."""
import argparse
import os
import re
import stat
from pathlib import Path

FIELDS = {'NYRA_PRIVATE_MASTER_KEY', 'NYRA_PRIVATE_MODEL'}


def parse_env(text, expected_model):
    result = {}
    for line in text.splitlines():
        if not line or line.startswith('#'):
            continue
        key, sep, value = line.partition('=')
        if not sep or key not in FIELDS or key in result:
            raise ValueError('Unexpected or duplicate environment field')
        result[key] = value
    if set(result) != FIELDS:
        raise ValueError('Missing required environment field')
    if not re.fullmatch(r'sk-[A-Za-z0-9_-]{48,128}', result['NYRA_PRIVATE_MASTER_KEY']):
        raise ValueError('Dedicated long owner-only key required')
    model = result['NYRA_PRIVATE_MODEL']
    if (model != expected_model or not re.fullmatch(r'openai/[a-zA-Z0-9][a-zA-Z0-9_.:-]{1,95}',model)
            or '..' in model or 'cloud' in model.lower() or model.endswith(('.',':'))):
        raise ValueError('Exact verified installed local model required; cloud tags prohibited')
    return result


def check(path, expected_model):
    if os.name != 'posix':
        raise ValueError('Run from the actual Linux/WSL filesystem with owner-only permissions')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd,'r',encoding='utf-8') as stream:
        info = os.fstat(stream.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid()
                or stat.S_IMODE(info.st_mode) != 0o600 or info.st_size > 4096):
            raise ValueError('Expected bounded regular owner-only file')
        parse_env(stream.read(), expected_model)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--env-file',type=Path,required=True)
    p.add_argument('--expected-model',required=True,help='Exact local alias from independently verified installed model inventory')
    args = p.parse_args()
    try:
        check(args.env_file,args.expected_model)
    except (ValueError,OSError):
        p.exit(1,'Private pilot blocked by environment contract; no values displayed.\n')
    print('Private configuration shape verified; egress, model identity, GPU admission and runtime are unverified.')

if __name__=='__main__': main()

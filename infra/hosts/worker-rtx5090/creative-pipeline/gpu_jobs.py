#!/usr/bin/env python3
"""Local, operator-controlled GPU reservation ledger. No job execution or network calls."""
import argparse
import csv
import json
import re
import secrets
import shutil
import sqlite3
import subprocess
import sys
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

# Conservative preflight thresholds in MiB, INCLUDING provisional 2 GiB headroom.
# These are admission estimates, not measured model requirements.
MIN_FREE_MIB = {
    'mesh': 22 * 1024, 'rig': 16 * 1024, 'motion': 19 * 1024,
    'render': 10 * 1024, 'export': 4 * 1024,
}
_ID = re.compile(r'[a-z0-9][a-z0-9_-]{0,79}', re.ASCII)

def now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds')

def valid_id(value):
    return isinstance(value, str) and bool(_ID.fullmatch(value))

class Queue:
    def __init__(self, path):
        self.path = Path(path)
        with self.tx() as db:
            db.execute("""CREATE TABLE IF NOT EXISTS jobs (
                id INTEGER PRIMARY KEY, asset TEXT NOT NULL, stage TEXT NOT NULL,
                idempotency TEXT NOT NULL UNIQUE, status TEXT NOT NULL
                CHECK(status IN ('pending','active','complete','failed','interrupted')),
                created_at TEXT NOT NULL, updated_at TEXT NOT NULL, lease TEXT)""")
            db.execute("CREATE UNIQUE INDEX IF NOT EXISTS one_active ON jobs(status) WHERE status='active'")

    @contextmanager
    def tx(self):
        con = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        con.row_factory = sqlite3.Row
        try:
            con.execute('BEGIN IMMEDIATE')
            yield con
            con.commit()
        except BaseException:
            con.rollback()
            raise
        finally:
            con.close()

    def submit(self, asset, stage, key):
        if not valid_id(asset) or not valid_id(key) or stage not in MIN_FREE_MIB:
            raise ValueError('use a known stage and opaque lowercase asset/idempotency identifiers')
        with self.tx() as db:
            prior = db.execute('SELECT id,asset,stage FROM jobs WHERE idempotency=?', (key,)).fetchone()
            if prior:
                if (prior['asset'], prior['stage']) != (asset, stage):
                    raise ValueError('idempotency key already used for a different job')
                return prior['id']
            stamp = now()
            return db.execute(
                "INSERT INTO jobs(asset,stage,idempotency,status,created_at,updated_at) VALUES (?,?,?,'pending',?,?)",
                (asset, stage, key, stamp, stamp)).lastrowid

    def list(self):
        with self.tx() as db:
            return [dict(row) for row in db.execute(
                'SELECT id,asset,stage,status,created_at,updated_at FROM jobs ORDER BY id')]

    def claim(self, job_id, *, free_mib):
        with self.tx() as db:
            row = db.execute('SELECT stage,status FROM jobs WHERE id=?', (job_id,)).fetchone()
            if not row or row['status'] != 'pending':
                raise ValueError('only a pending job may be claimed')
            if db.execute("SELECT 1 FROM jobs WHERE status='active'").fetchone():
                raise ValueError('another GPU reservation is active; no automatic reclaim')
            if type(free_mib) is not int or free_mib < MIN_FREE_MIB[row['stage']]:
                raise ValueError('insufficient measured free GPU memory for estimated admission threshold')
            token = secrets.token_urlsafe(32)
            db.execute("UPDATE jobs SET status='active',lease=?,updated_at=? WHERE id=?",
                       (token, now(), job_id))
            return token

    def finish(self, job_id, token, outcome):
        if outcome not in ('complete', 'failed'):
            raise ValueError('outcome must be complete or failed')
        with self.tx() as db:
            row = db.execute('SELECT status,lease FROM jobs WHERE id=?', (job_id,)).fetchone()
            if not row or row['status'] != 'active' or not isinstance(token, str) or not secrets.compare_digest(row['lease'], token):
                raise ValueError('active reservation and matching lease required')
            db.execute('UPDATE jobs SET status=?,lease=NULL,updated_at=? WHERE id=?',
                       (outcome, now(), job_id))

    def recover(self, job_id, *, confirmed):
        if confirmed is not True:
            raise ValueError('operator must verify all associated workloads have stopped')
        with self.tx() as db:
            result = db.execute("UPDATE jobs SET status='interrupted',lease=NULL,updated_at=? WHERE id=? AND status='active'",
                                (now(), job_id))
            if result.rowcount != 1:
                raise ValueError('only an active reservation can be recovered')

def parse_gpu(output):
    rows = list(csv.reader(output.strip().splitlines(), skipinitialspace=True))
    if len(rows) != 1 or len(rows[0]) != 4:
        raise ValueError('expected exactly one NVIDIA GPU')
    name, total, free, driver = (x.strip() for x in rows[0])
    try:
        total, free = int(total), int(free)
    except ValueError as exc:
        raise ValueError('GPU memory unavailable') from exc
    if 'RTX 5090 Laptop GPU' not in name or not 22 * 1024 <= total <= 25 * 1024:
        raise ValueError('expected the 24 GiB RTX 5090 Laptop GPU')
    if not driver or not 0 <= free <= total:
        raise ValueError('invalid GPU reading')
    return {'name': name, 'total_mib': total, 'free_mib': free, 'driver': driver}

def probe_gpu():
    result = subprocess.run(
        ['nvidia-smi', '--query-gpu=name,memory.total,memory.free,driver_version',
         '--format=csv,noheader,nounits'], capture_output=True, text=True, timeout=10, check=True)
    return parse_gpu(result.stdout)

def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--db', type=Path, help='private laptop-local SQLite file outside the repository')
    cmd = parser.add_subparsers(dest='action', required=True)
    probe = cmd.add_parser('preflight', help='read-only GPU and disk check')
    probe.add_argument('--storage', type=Path, default=Path.cwd())
    submit = cmd.add_parser('submit')
    submit.add_argument('asset'); submit.add_argument('stage', choices=MIN_FREE_MIB); submit.add_argument('key')
    cmd.add_parser('list')
    claim = cmd.add_parser('claim')
    claim.add_argument('id', type=int)
    claim.add_argument('--confirm-inference-drained', action='store_true')
    finish = cmd.add_parser('finish')
    finish.add_argument('id', type=int); finish.add_argument('outcome', choices=('complete','failed'))
    recover = cmd.add_parser('recover')
    recover.add_argument('id', type=int)
    recover.add_argument('--confirm-workloads-stopped', action='store_true')
    args = parser.parse_args(argv)
    try:
        if args.action == 'preflight':
            gpu = probe_gpu()
            disk = shutil.disk_usage(args.storage)
            print(json.dumps({'gpu': gpu, 'free_disk_gib': round(disk.free / 2**30, 2),
                              'estimated_stage_admission': {stage: gpu['free_mib'] >= cost for stage, cost in MIN_FREE_MIB.items()},
                              'measured_model_peak': None}, indent=2))
            return 0
        if args.db is None:
            raise ValueError('--db must point to an explicit private local path')
        queue = Queue(args.db)
        if args.action == 'submit':
            print(queue.submit(args.asset, args.stage, args.key))
        elif args.action == 'list':
            print(json.dumps(queue.list(), indent=2))
        elif args.action == 'claim':
            if not args.confirm_inference_drained:
                raise ValueError('verify no inference/creative job is running before claiming')
            print(queue.claim(args.id, free_mib=probe_gpu()['free_mib']))
        elif args.action == 'finish':
            # Avoid placing the token in command history/process arguments.
            token = sys.stdin.readline().strip()
            queue.finish(args.id, token, args.outcome)
        else:
            queue.recover(args.id, confirmed=args.confirm_workloads_stopped)
        return 0
    except (ValueError, OSError, sqlite3.Error, subprocess.SubprocessError) as exc:
        # Never print an arbitrary subprocess stderr or a lease.
        print(f'Blocked: {exc if isinstance(exc, ValueError) else type(exc).__name__}', file=sys.stderr)
        return 1

if __name__ == '__main__':
    raise SystemExit(main())

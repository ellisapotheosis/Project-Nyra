import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { PathValidator } from '../src/validation/path-validator';

const base = resolve(tmpdir(), 'nyra-synthetic-base');
const file = resolve(base, 'fixture.txt');
const sibling = resolve(tmpdir(), 'nyra-synthetic-base-sibling', 'fixture.txt');

test('rejects the same blocked input on every validation', () => {
  const validator = new PathValidator([base]);
  for (let i = 0; i < 3; i++) {
    assert.equal(validator.validatePath('synthetic\0file', base).valid, false);
  }
});

test('allows a contained absolute path through the configured allowlist', () => {
  const validator = new PathValidator([base]);
  assert.deepEqual(validator.validatePath(file), { valid: true, safePath: file });
  assert.equal(validator.validatePath(sibling).valid, false);
});

test('requires a trusted base when no allowlist is configured', () => {
  assert.equal(new PathValidator().validatePath('fixture.txt').valid, false);
});

test('an explicit base cannot override a configured allowlist', () => {
  const validator = new PathValidator([base]);
  assert.equal(validator.validatePath('fixture.txt', resolve(tmpdir(), 'elsewhere')).valid, false);
});

test('accepts legitimate relative paths beneath an explicit trusted base', () => {
  assert.deepEqual(new PathValidator([base]).validatePath('fixture.txt', base), { valid: true, safePath: file });
});

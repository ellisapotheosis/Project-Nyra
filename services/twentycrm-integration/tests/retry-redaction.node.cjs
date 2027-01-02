const assert = require('node:assert/strict');
const { after, before, beforeEach, test } = require('node:test');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Intentional CommonJS test boundary: compile the real TypeScript import graph
// with the installed TS7 CLI, then replace only the compiled logger module.
// Neither the actual logger, dotenv configuration nor any external service runs.
const root = path.resolve(__dirname, '..');
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'nyra-twenty-retry-'));
const loggerPath = path.join(output, 'utils', 'logger.util.js');
const retryPath = path.join(output, 'utils', 'retry.util.js');
const configPath = path.join(output, 'config', 'index.js');
const warnings = [];
let logFailure = false;
let retry;
let isRetryableError;

before(() => {
  const compiler = path.join(path.dirname(require.resolve('typescript/package.json')), 'bin', 'tsc');
  const compiled = spawnSync(process.execPath, [
    compiler, '--ignoreConfig', '--target', 'ES2020', '--module', 'node16',
    '--moduleResolution', 'node16', '--lib', 'ES2020', '--strict',
    '--esModuleInterop', '--skipLibCheck', '--forceConsistentCasingInFileNames',
    '--types', 'node', '--rootDir', 'src', '--outDir', output,
    'src/utils/retry.util.ts',
  ], {
    cwd: root,
    env: { PATH: path.dirname(process.execPath), NODE_ENV: 'test' },
    timeout: 30_000, maxBuffer: 512 * 1024, encoding: 'utf8',
  });
  assert.equal(compiled.status, 0, 'strict scoped TypeScript compilation failed');
  assert.ok(fs.existsSync(loggerPath) && fs.existsSync(retryPath));
  require.cache[loggerPath] = {
    id: loggerPath, filename: loggerPath, loaded: true,
    exports: { logger: { warn(...args) {
      warnings.push(args);
      if (logFailure) throw new Error('synthetic logger failure');
    } } },
  };
  ({ retry, isRetryableError } = require(retryPath));
  assert.equal(require.cache[configPath], undefined, 'configuration unexpectedly executed');
});

after(() => {
  assert.equal(require.cache[configPath], undefined, 'configuration unexpectedly executed');
  delete require.cache[loggerPath];
  delete require.cache[retryPath];
  fs.rmSync(output, { recursive: true, force: true });
});

beforeEach(() => { warnings.length = 0; logFailure = false; });

const options = { maxAttempts: 2, delayMs: 0 };
const expected = ['twentycrm_retry_scheduled', { attempt: 1, maxAttempts: 2, delayMs: 0 }];
async function onceThenSuccess(error, retryOptions = options) {
  let attempts = 0;
  const result = await retry(async () => {
    if (++attempts === 1) throw error;
    return 'offline-fixture-ok';
  }, retryOptions);
  assert.equal(result, 'offline-fixture-ok');
  assert.equal(attempts, 2);
}
const canary = 'SYNTHETIC_PRIVATE_CANARY_NOT_REAL';

test('retry diagnostic is only the fixed event and bounded metadata', async () => {
  const failure = new Error(canary, { cause: { body: canary } });
  failure.headers = { authorization: canary, cookie: canary };
  failure.response = { data: canary, status: 429 };
  await onceThenSuccess(failure);
  assert.deepEqual(warnings, [expected]);
  assert.equal(JSON.stringify(warnings).includes(canary), false);
});

test('non-Error value is never coerced or traversed', async () => {
  let reads = 0;
  const failure = { toString() { reads++; throw new Error('fixture'); },
    [Symbol.toPrimitive]() { reads++; throw new Error('fixture'); } };
  await onceThenSuccess(failure);
  assert.equal(reads, 0);
  assert.deepEqual(warnings, [expected]);
});

test('hostile Error.message getter is never invoked', async () => {
  let reads = 0;
  const failure = new Error('fixture');
  Object.defineProperty(failure, 'message', { get() { reads++; throw new Error('fixture'); } });
  await onceThenSuccess(failure);
  assert.equal(reads, 0);
  assert.deepEqual(warnings, [expected]);
});

test('proxy traps are never invoked by diagnostics', async () => {
  let reads = 0;
  const failure = new Proxy({}, {
    get() { reads++; throw new Error('fixture'); },
    getPrototypeOf() { reads++; throw new Error('fixture'); },
  });
  await onceThenSuccess(failure);
  assert.equal(reads, 0);
  assert.deepEqual(warnings, [expected]);
});

test('strings and cyclic objects do not become diagnostic text', async () => {
  await onceThenSuccess(canary);
  const failure = { body: canary }; failure.self = failure;
  await onceThenSuccess(failure);
  assert.deepEqual(warnings, [expected, expected]);
});

test('logger failure does not change retry completion', async () => {
  logFailure = true;
  await onceThenSuccess(new Error(canary));
  assert.deepEqual(warnings, [expected]);
});

test('out-of-range attempt limit is omitted, not logged', async () => {
  await onceThenSuccess(new Error(canary), { maxAttempts: 1001, delayMs: 0 });
  assert.deepEqual(warnings, [['twentycrm_retry_scheduled', { attempt: 1, delayMs: 0 }]]);
});

test('invalid delay metadata is omitted without changing retry scheduling', async () => {
  await onceThenSuccess(new Error(canary), { maxAttempts: 2, delayMs: -1 });
  assert.deepEqual(warnings, [['twentycrm_retry_scheduled', { attempt: 1, maxAttempts: 2 }]]);
});

test('fractional or nonfinite delay metadata stays absent', async () => {
  for (const delayMs of [1.5, NaN]) await onceThenSuccess(new Error(canary), { maxAttempts: 2, delayMs });
  assert.deepEqual(warnings, [
    ['twentycrm_retry_scheduled', { attempt: 1, maxAttempts: 2 }],
    ['twentycrm_retry_scheduled', { attempt: 1, maxAttempts: 2 }],
  ]);
});

test('exponential backoff uses unchanged attempt and delay values', async () => {
  let attempts = 0;
  assert.equal(await retry(async () => {
    if (++attempts < 3) throw new Error(canary);
    return 'ok';
  }, { maxAttempts: 3, delayMs: 1, backoffMultiplier: 2 }), 'ok');
  assert.equal(attempts, 3);
  assert.deepEqual(warnings, [
    ['twentycrm_retry_scheduled', { attempt: 1, maxAttempts: 3, delayMs: 1 }],
    ['twentycrm_retry_scheduled', { attempt: 2, maxAttempts: 3, delayMs: 2 }],
  ]);
});

test('terminal exhaustion rethrows the exact original value', async () => {
  const failure = new Error(canary);
  let attempts = 0;
  await assert.rejects(retry(async () => { attempts++; throw failure; }, options), error => error === failure);
  assert.equal(attempts, 2);
  assert.equal(warnings.length, 1);
});

test('shouldRetry decision receives the original value and denial stops immediately', async () => {
  const failure = { fixture: canary };
  let calls = 0;
  await assert.rejects(retry(async () => { throw failure; }, {
    ...options, shouldRetry(error) { calls++; assert.equal(error, failure); return false; },
  }), error => error === failure);
  assert.equal(calls, 1);
  assert.deepEqual(warnings, []);
});

test('successful first attempt has no retry diagnostic', async () => {
  assert.equal(await retry(async () => 'ok', options), 'ok');
  assert.deepEqual(warnings, []);
});

test('retryable status and code classification remains unchanged', () => {
  for (const status of [408, 429, 500, 502, 503, 504]) assert.equal(isRetryableError({ response: { status } }), true);
  for (const code of ['ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND']) assert.equal(isRetryableError({ code }), true);
  for (const value of [null, {}, { response: { status: 400 } }, { code: 'OTHER' }]) assert.equal(isRetryableError(value), false);
});

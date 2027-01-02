const assert = require('node:assert/strict');
const { after, before, beforeEach, test } = require('node:test');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Intentional CommonJS test boundary: compile the real TypeScript import graph
// with the installed TS7 CLI. Retry tests replace the compiled logger; separate
// Winston tests load it with only in-memory transports and fabricated config.
// No actual file/console transport, dotenv or external service executes.
const root = path.resolve(__dirname, '..');
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'nyra-twenty-retry-'));
const loggerPath = path.join(output, 'utils', 'logger.util.js');
const retryPath = path.join(output, 'utils', 'retry.util.js');
const configPath = path.join(output, 'config', 'index.js');
const warnings = [];
let logFailure = false;
let retry;
let isRetryableError;

// Compiler diagnostics are useful without exposing raw output, local paths,
// source snippets or the exception stack. The stdout/stderr buffers are bounded
// at spawn; only canonical TypeScript codes and finite process categories leave
// this helper. Document the explicit local command for further investigation.
function compilerFailureSummary(result) {
  const status = Number.isInteger(result.status) && result.status >= 0 && result.status <= 255
    ? String(result.status) : 'unavailable';
  const signal = ['SIGTERM', 'SIGKILL', 'SIGINT'].includes(result.signal) ? result.signal : 'none_or_other';
  const spawnCode = ['ENOENT', 'EACCES', 'ETIMEDOUT', 'ENOBUFS'].includes(result.error?.code)
    ? result.error.code : 'none_or_other';
  const output = [result.stdout, result.stderr].filter(value => typeof value === 'string').join('\n').slice(0, 512 * 1024);
  const codes = [...new Set(Array.from(output.matchAll(/\bTS\d{4,5}(?=:)/g), match => match[0]))].sort().slice(0, 12);
  return `strict scoped TypeScript compilation failed (exit=${status}; signal=${signal}; spawn=${spawnCode}; diagnostics=${codes.join(',') || 'none'})`;
}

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
  assert.equal(compiled.status, 0, compilerFailureSummary(compiled));
  assert.ok(fs.existsSync(loggerPath) && fs.existsSync(retryPath));
  // Resolve the installed Winston package from the temporary compiled tree.
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(output, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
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

test('exponential backoff uses unchanged attempt, requested waits and delay values', async t => {
  let attempts = 0;
  const waits = [];
  const originalSetTimeout = globalThis.setTimeout;
  const tracedTimer = t.mock.method(globalThis, 'setTimeout', (callback, delay, ...args) => {
    waits.push(delay);
    return originalSetTimeout(callback, delay, ...args);
  });
  try {
    assert.equal(await retry(async () => {
      if (++attempts < 3) throw new Error(canary);
      return 'ok';
    }, { maxAttempts: 3, delayMs: 1, backoffMultiplier: 2 }), 'ok');
  } finally { tracedTimer.mock.restore(); }
  assert.equal(attempts, 3);
  assert.deepEqual(waits, [1, 2]);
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

// The retry contract above intentionally stubs the entire logger. Separately,
// exercise the real Winston transport-to-logger error event path using only
// in-memory TransportStream subclasses and a fabricated config.
function loadInMemoryLogger() {
  const winstonPath = require.resolve('winston');
  const actualWinston = require(winstonPath);
  const TransportStream = require(require.resolve('winston-transport', { paths: [path.dirname(winstonPath)] }));
  const winstonModule = require.cache[winstonPath];
  const savedWinston = winstonModule.exports;
  const savedLogger = require.cache[loggerPath];
  const savedConfig = require.cache[configPath];
  const transports = [];
  class InMemoryTransport extends TransportStream {
    constructor(opts) { super(opts); this.logCalls = 0; transports.push(this); }
    log(_info, callback) { this.logCalls++; callback(); }
  }
  const inertWinston = Object.create(actualWinston);
  Object.defineProperty(inertWinston, 'transports', {
    value: { Console: InMemoryTransport, File: InMemoryTransport },
  });
  try {
    winstonModule.exports = inertWinston;
    require.cache[configPath] = {
      id: configPath, filename: configPath, loaded: true,
      exports: { logging: { level: 'warn' } },
    };
    delete require.cache[loggerPath];
    const { logger } = require(loggerPath);
    assert.equal(transports.length, 3);
    assert.equal(logger.transports.length, 3);
    return { logger, transports };
  } finally {
    winstonModule.exports = savedWinston;
    if (savedLogger) require.cache[loggerPath] = savedLogger;
    else delete require.cache[loggerPath];
    if (savedConfig) require.cache[configPath] = savedConfig;
    else delete require.cache[configPath];
  }
}

function deferredTransportError(transport, error) {
  return new Promise(resolve => setImmediate(() => {
    try { transport.emit('error', error); resolve(undefined); }
    catch (thrown) { resolve(thrown); }
  }));
}

test('actual Winston asynchronously emitted transport errors report one fixed degradation event', async t => {
  const reported = [];
  const reporter = t.mock.method(console, 'error', (...args) => reported.push(args));
  const { logger, transports } = loadInMemoryLogger();
  try {
    const failure = new Error(canary, { cause: { body: canary } });
    failure.headers = { authorization: canary };
    for (const transport of [transports[0], transports[1], transports[0]]) {
      assert.equal(await deferredTransportError(transport, failure), undefined);
    }
    assert.deepEqual(reported, [['[twentycrm] logger_transport_error']]);
    assert.equal(JSON.stringify(reported).includes(canary), false);
    assert.equal(logger.listenerCount('error'), 1);
    assert.deepEqual(transports.map(transport => transport.logCalls), [0, 0, 0]);
  } finally {
    logger.close();
    reporter.mock.restore();
  }
});

test('actual Winston transport error reporting failure remains best effort', async t => {
  const reported = [];
  const reporter = t.mock.method(console, 'error', (...args) => {
    reported.push(args);
    throw new Error('synthetic reporter failure');
  });
  const { logger, transports } = loadInMemoryLogger();
  try {
    assert.equal(await deferredTransportError(transports[0], new Error(canary)), undefined);
    assert.equal(await deferredTransportError(transports[1], new Error(canary)), undefined);
    assert.deepEqual(reported, [['[twentycrm] logger_transport_error']]);
    assert.deepEqual(transports.map(transport => transport.logCalls), [0, 0, 0]);
  } finally {
    logger.close();
    reporter.mock.restore();
  }
});

test('compiler failure summary exposes only bounded diagnostic codes and process categories', () => {
  const summary = compilerFailureSummary({
    status: 2, signal: null, error: { code: 'ENOENT', stack: canary },
    stdout: `/private/${canary}.ts(1,1): error TS2322: ${canary}\nerror TS2322: repeated`,
    stderr: `error TS5112: ${canary}`,
  });
  assert.equal(summary, 'strict scoped TypeScript compilation failed (exit=2; signal=none_or_other; spawn=ENOENT; diagnostics=TS2322,TS5112)');
  assert.equal(summary.includes(canary), false);
  const unknown = compilerFailureSummary({ status: null, signal: canary, error: { code: canary }, stdout: canary, stderr: '' });
  assert.equal(unknown, 'strict scoped TypeScript compilation failed (exit=unavailable; signal=none_or_other; spawn=none_or_other; diagnostics=none)');
  const many = compilerFailureSummary({ status: 2, stdout: Array.from({ length: 20 }, (_, index) => `error TS${1000 + index}: ${canary}`).join('\n'), stderr: '' });
  assert.equal(many.match(/TS\d{4,5}/g).length, 12);
  assert.equal(many.includes(canary), false);
});

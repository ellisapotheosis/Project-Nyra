// Test the real transpiled auth middleware with synthetic dependencies only.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../src/server.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true
}}).outputText;
function harness(apiKey) {
  const routes = {};
  const app = { use() {}, get(name, ...handlers) { routes[name] = handlers; }, post() {}, listen() {} };
  const express = () => app;
  express.json = () => () => {};
  const deps = {
    express, cors: () => () => {}, helmet: () => () => {},
    dotenv: { config() {} }, 'express-rate-limit': { rateLimit: () => () => {} },
    'node-fetch': () => {}, winston: {
      createLogger: () => ({ info() {}, error() {} }),
      format: { combine() {}, timestamp() {}, errors() {}, json() {} },
      transports: { Console: function () {} }
    },
    '@nyra/crm-client': { TwentyCRMClient: class {} }
  };
  vm.runInNewContext(compiled, {
    require: name => deps[name] || require(name), exports: {},
    process: { env: { TWENTY_CRM_URL: 'http://twenty:3000', TWENTY_CRM_API_KEY: 'fixture-twenty', CRM_API_KEY: apiKey } }
  });
  return routes['/api/leads'][0];
}
test('CRM server refuses unconfigured API key', () => {
  assert.throws(() => harness(''));
  assert.throws(() => harness(' '));
});
test('CRM auth accepts only exact configured x-api-key', () => {
  const authenticate = harness('fixture-crm');
  for (const input of [undefined, 'wrong', ['fixture-crm'], 'fixture-crm']) {
    let allowed = false;
    let code = 200;
    const res = { status(x) { code = x; return this; }, json() {} };
    authenticate({ headers: { 'x-api-key': input } }, res, () => allowed = true);
    assert.equal(allowed, input === 'fixture-crm');
    assert.equal(code, input === 'fixture-crm' ? 200 : 401);
  }
});

test('existing broker legacy header uses the same credential, and conflicts fail closed', () => {
  const authenticate = harness('fixture-crm');
  for (const [headers, expected] of [
    [{'x-crm-api-key': 'fixture-crm'}, true],
    [{'x-api-key': 'fixture-crm', 'x-crm-api-key': 'fixture-crm'}, true],
    [{'x-api-key': 'wrong', 'x-crm-api-key': 'fixture-crm'}, false],
    [{'x-api-key': 'fixture-crm', 'x-crm-api-key': 'wrong'}, false],
    [{'x-crm-api-key': ['fixture-crm']}, false],
  ]) {
    let allowed = false;
    const res = { status() { return this; }, json() {} };
    authenticate({ headers }, res, () => { allowed = true; });
    assert.equal(allowed, expected);
  }
});

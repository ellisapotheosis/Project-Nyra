// No real services, credentials or borrower records: execute the real registered
// route with stubbed Express, persistence and CRM transport.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const script = fs.readFileSync(path.join(__dirname, '../src/server.js'), 'utf8');
const fixture = () => ({
  firstName: 'Synthetic', lastName: 'Fixture', email: 'example@example.invalid',
  phone: '+15550100000', consent: true, consentTimestamp: new Date().toISOString()
});
function harness({ env = {}, crmData = { id: 'synthetic-id' }, crmFailure = false } = {}) {
  const routes = {}, calls = [], logs = [];
  const log = (...parts) => logs.push(parts);
  const app = { use() {}, listen() {}, get() {}, post(url, handler) { routes[url] = handler; } };
  const express = () => app;
  express.json = () => () => {};
  const deps = {
    express, cors: () => () => {}, helmet: () => () => {}, compression: () => () => {},
    morgan: () => () => {}, dotenv: { config() {} },
    axios: { async post(...args) {
      calls.push(['post', ...args]);
      if (crmFailure) throw Object.assign(new Error('PRIVATE RESPONSE'), { response: { data: 'PRIVATE RESPONSE' } });
      return { data: crmData };
    } },
    './config/logger': { info: log, error: log, warn: log },
    './config/database': { healthCheck: async () => true },
    './services/scoringService': { calculateScore: async () => ({ score: 0 }) },
    './services/duplicateDetectionService': { detectDuplicates: async () => [] },
    './models/Lead': {
      async create(data) { calls.push(['create', data]); return { id: 'local-id' }; },
      async update(...args) { calls.push(['update', ...args]); }
    }
  };
  vm.runInNewContext(script, { require: name => deps[name] || require(name), Date, process: {
    env: { NYRA_LEAD_CAPTURE_API_KEY: 'fixture-intake', CRM_API_KEY: 'fixture-crm', CRM_API_URL: 'http://crm-api:4001', ...env }
  } });
  return { calls, logs, async request(body, apiKey = 'fixture-intake') {
    const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(data) { this.data = data; return this; } };
    await routes['/api/leads']({ body, headers: { 'x-api-key': apiKey } }, response);
    return response;
  } };
}
test('missing intake or CRM credentials reject startup', () => {
  assert.throws(() => harness({ env: { NYRA_LEAD_CAPTURE_API_KEY: '' } }));
  assert.throws(() => harness({ env: { CRM_API_KEY: '' } }));
  assert.throws(() => harness({ env: { CRM_API_URL: '' } }));
  assert.throws(() => harness({ env: { CRM_API_URL: 'https://user:pass@crm.invalid/?x=y' } }));
});
test('rejects wrong intake credential and invalid consent without side effects', async () => {
  const h = harness();
  assert.equal((await h.request(fixture(), 'wrong')).statusCode, 401);
  for (const b of [{ ...fixture(), consent: undefined }, { ...fixture(), consent: false }, { ...fixture(), consent: 'true' }, { ...fixture(), consentTimestamp: undefined }, { ...fixture(), consentTimestamp: '2026-02-31T00:00:00.000Z' }]) {
    assert.equal((await h.request(b)).statusCode, 400);
  }
  assert.equal(h.calls.length, 0);
});
test('records explicit consent locally, forwards authorized call, records returned id', async () => {
  const h = harness();
  const body = { ...fixture(), customFields: { nyraConsent: 'spoofed' } };
  const response = await h.request(body);
  assert.equal(response.statusCode, 201);
  assert.equal(response.data.crmSync, 'synced');
  const created = h.calls.find(x => x[0] === 'create')[1];
  assert.equal(created.customFields.nyraConsent.affirmed, true);
  assert.equal(created.customFields.nyraConsent.reportedAt, body.consentTimestamp);
  assert.ok(created.customFields.nyraConsent.receivedAt);
  const sent = h.calls.find(x => x[0] === 'post');
  assert.equal(sent[3].headers['x-api-key'], 'fixture-crm');
  assert.equal(sent[3].maxRedirects, 0);
  assert.equal(sent[2].customFields.nyraConsent.affirmed, true);
  assert.ok(h.calls.some(x => x[0] === 'update' && x[2].twenty_crm_id === 'synthetic-id'));
  assert.doesNotMatch(JSON.stringify(h.logs), /example@example\.invalid|synthetic-id|local-id/);
});
test('missing upstream id and upstream failure are local-only acceptance, not synced', async () => {
  for (const config of [{ crmData: {} }, { crmFailure: true }]) {
    const h = harness(config);
    const response = await h.request(fixture());
    assert.equal(response.statusCode, 202);
    assert.equal(response.data.crmSync, 'pending_review');
    assert.ok(!h.calls.some(x => x[0] === 'update' && 'twenty_crm_id' in x[2]));
    assert.doesNotMatch(JSON.stringify(h.logs), /PRIVATE RESPONSE|example@example\.invalid/);
  }
});

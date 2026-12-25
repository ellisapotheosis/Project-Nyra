import assert from 'node:assert/strict';
import test from 'node:test';
import { checkReadiness } from '../../apps/nexusUI/lib/litellm-readiness.ts';

test('unconfigured and malformed or credential-bearing origins are not probed', async () => {
  for (const origin of [undefined, '', 'file:///tmp/test', 'https://user:secret@example.test', 'https://example.test/path']) {
    assert.equal(await checkReadiness(origin, () => assert.fail('unexpected call')), 'unknown');
  }
});
test('probes only fixed readiness, blocks redirects, and reports a coarse state', async () => {
  const run = (response) => checkReadiness('https://gateway.example.test', async (url, options) => {
    assert.equal(url.href, 'https://gateway.example.test/health/readiness');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.cache, 'no-store');
    return response;
  });
  assert.equal(await run(Response.json({ status: 'healthy' })), 'healthy');
  assert.equal(await run(new Response('not-json', { headers: { 'content-type': 'application/json' } })), 'unknown');
  assert.equal(await run(Response.json(null)), 'unknown');
  assert.equal(await run(Response.json([])), 'unknown');
  assert.equal(await run(Response.json({ status: 'error' })), 'unknown');
  assert.equal(await run(Response.json({ status: 'healthy', db: 'disconnected' })), 'degraded');
  assert.equal(await run(Response.json({ status: 'healthy', oversized: 'x'.repeat(17000) })), 'unknown');
  assert.equal(await run(new Response('<html>login</html>', { headers: { 'content-type': 'text/html' } })), 'unknown');
  assert.equal(await run(new Response(null, { status: 302, headers: { location: 'https://login.example.test' } })), 'unknown');
  assert.equal(await run(new Response(null, { status: 403 })), 'unknown');
  assert.equal(await run(new Response(null, { status: 503 })), 'degraded');
  assert.equal(await checkReadiness('https://gateway.example.test', async () => { throw new Error('internal details'); }), 'unknown');
});

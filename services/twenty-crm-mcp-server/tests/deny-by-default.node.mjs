// Actual Express routing + Helmet/CORS/body-parser in memory, with the
// historical module's GraphQL/logging/process/listen boundaries replaced.
// No HTTP socket is opened, no credential or CRM record exists.
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Duplex } from 'node:stream'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'

const copies = [
  ['service', new URL('../index.js', import.meta.url)],
  ['container mirror', new URL('../../../container_index.js', import.meta.url)]
]
const sources = await Promise.all(copies.map(async ([name, url]) => [name, await readFile(url, 'utf8')]))
const syntheticLead = { id: 'fixture-lead', name: 'fixture-only' }

async function harness(source) {
  const traces = { graphql: 0, parser: 0, cors: 0, requestLogs: 0, listenIntercepted: 0 }
  let app
  function expressFactory() {
    app = express()
    app.listen = () => { traces.listenIntercepted++; return {} }
    return app
  }
  expressFactory.json = (...args) => {
    const parse = express.json(...args)
    return (req, res, next) => { traces.parser++; return parse(req, res, next) }
  }
  function corsFactory(options) {
    const middleware = cors(options)
    return (req, res, next) => { traces.cors++; return middleware(req, res, next) }
  }
  class SyntheticGraphQLClient {
    async request(query) {
      traces.graphql++
      if (query.includes('CreateQuote')) return { createQuote: { id: 'fixture-quote', quoteNumber: 'fixture-only' } }
      if (query.includes('GetLead(')) return { lead: syntheticLead }
      return { leads: [syntheticLead] }
    }
  }
  const noop = () => undefined
  const logger = { info() { traces.requestLogs++ }, error() { traces.requestLogs++ } }
  const winston = {
    createLogger: () => logger,
    format: { combine: noop, timestamp: noop, errors: noop, json: noop, simple: noop },
    transports: { File: class {}, Console: class {} }
  }
  const context = vm.createContext({
    process: {
      env: { TWENTY_CRM_URL: 'https://fixture.invalid', TWENTY_CRM_API_KEY: 'synthetic-not-real',
        CORS_ALLOWED_ORIGINS: 'https://fixture.invalid' },
      uptime: () => 1, on: noop, exit: () => { throw new Error('unexpected fixture exit') },
    }
  })
  const modules = {
    express: { default: expressFactory },
    cors: { default: corsFactory },
    helmet: { default: helmet },
    'graphql-request': { GraphQLClient: SyntheticGraphQLClient },
    winston: { default: winston },
    dotenv: { default: { config: noop } },
  }
  const entry = new vm.SourceTextModule(source, { context })
  await entry.link(specifier => {
    assert.ok(Object.hasOwn(modules, specifier), 'unexpected import in fixture')
    const exports = modules[specifier]
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [name, value] of Object.entries(exports)) this.setExport(name, value)
    }, { context })
  })
  await entry.evaluate()
  assert.equal(traces.listenIntercepted, 1)
  assert.ok(app)
  return { app, traces }
}

class MemoryDuplex extends Duplex {
  constructor() { super(); this.chunks = [] }
  _read() {}
  _write(chunk, _encoding, callback) { this.chunks.push(Buffer.from(chunk)); callback() }
}

async function dispatch(app, { method = 'GET', url, body, headers = {} }) {
  const stream = new MemoryDuplex() // This is not a network socket.
  const request = new IncomingMessage(stream)
  request.method = method
  request.url = url
  request.httpVersion = '1.1'
  request.httpVersionMajor = 1
  request.httpVersionMinor = 1
  const payload = body === undefined ? Buffer.alloc(0) : Buffer.from(body)
  request.headers = { ...headers }
  if (body !== undefined) {
    request.headers['content-type'] = 'application/json'
    request.headers['content-length'] = String(payload.length)
  }
  request.complete = true
  if (payload.length) request.push(payload)
  request.push(null)
  const response = new ServerResponse(request)
  response.assignSocket(stream)
  try {
    await new Promise((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error('in-memory request exceeded fixture timeout')), 2000)
      response.once('finish', () => { clearTimeout(deadline); resolve() })
      response.once('error', error => { clearTimeout(deadline); reject(error) })
      app.handle(request, response, error => { clearTimeout(deadline); reject(error || new Error('unhandled fixture request')) })
    })
    const raw = Buffer.concat(stream.chunks).toString('utf8')
    const endOfHeaders = raw.indexOf('\r\n\r\n')
    assert.ok(endOfHeaders >= 0, 'incomplete in-memory response')
    const data = raw.slice(endOfHeaders + 4)
    return { status: response.statusCode, headers: response.getHeaders(), body: data ? JSON.parse(data) : null }
  } finally { stream.destroy() }
}

function assertNoAccess(traces) {
  assert.equal(traces.graphql, 0)
  assert.equal(traces.parser, 0)
  assert.equal(traces.cors, 0)
  assert.equal(traces.requestLogs, 0)
}

test('legacy service and container mirror remain byte-identical', () => {
  assert.equal(sources[0][1], sources[1][1])
})

for (const [name, source] of sources) {
  test(`${name}: liveness is process-only, readiness and capability are unavailable`, async () => {
    const { app, traces } = await harness(source)
    const live = await dispatch(app, { url: '/health', body: 'malformed fixture body' })
    assert.equal(live.status, 200)
    assert.equal(live.headers['cache-control'], 'private, no-store')
    assert.equal(live.headers['x-content-type-options'], 'nosniff')
    assert.equal(live.body.status, 'alive')
    assert.equal(live.body.readiness, 'unavailable')
    const capabilities = await dispatch(app, { url: '/mcp/capabilities' })
    assert.equal(capabilities.status, 503)
    assert.equal(capabilities.headers['cache-control'], 'private, no-store')
    assert.deepEqual(capabilities.body, { status: 'unavailable', capabilities: { resources: {}, tools: {} } })
    const readiness = await dispatch(app, { url: '/ready' })
    assert.equal(readiness.status, 503)
    assertNoAccess(traces)
  })

  for (const [label, method, url, body] of [
    ['lead detail', 'POST', '/mcp/tools/get_lead_details', JSON.stringify({ params: { leadId: 'fixture-lead' } })],
    ['anonymous lead detail', 'POST', '/mcp/tools/get_lead_details', JSON.stringify({ params: { leadId: 'fixture-lead' } })],
    ['anonymous direct quote mutation', 'POST', '/mcp/tools/create_quote', JSON.stringify({ params: { leadId: 'fixture-lead', loanAmount: 1000, interestRate: 5 } })],
    ['lead search', 'POST', '/mcp/tools/search_leads', JSON.stringify({ params: {} })],
    ['direct quote mutation', 'POST', '/mcp/tools/create_quote', JSON.stringify({ params: { leadId: 'fixture-lead', loanAmount: 1000, interestRate: 5 } })],
    ['resource list', 'GET', '/mcp/resources/twenty/leads'],
    ['unknown tool', 'POST', '/mcp/tools/unknown', '{}'],
    ['invalid JSON', 'POST', '/mcp/tools/search_leads', '{malformed'],
    ['oversized JSON', 'POST', '/mcp/tools/search_leads', JSON.stringify({ params: 'x'.repeat(110_000) })],
    ['health trailing slash', 'GET', '/health/'],
    ['health case variant', 'GET', '/Health'],
    ['health encoded', 'GET', '/%68ealth'],
    ['health query', 'GET', '/health?probe=fixture'],
    ['health absolute', 'GET', 'https://fixture.invalid/health'],
    ['health duplicate slash', 'GET', '//health'],
    ['health encoded trailing slash', 'GET', '/health%2f'],
    ['health empty query', 'GET', '/health?'],
    ['health dot segment', 'GET', '/%2e/health'],
    ['capabilities trailing slash', 'GET', '/mcp/capabilities/'],
    ['capabilities query', 'GET', '/mcp/capabilities?probe=fixture'],
    ['capabilities encoded slash', 'GET', '/mcp%2Fcapabilities'],
    ['capabilities dot segment', 'GET', '/mcp/tools/../capabilities'],
    ['capabilities duplicate slash', 'GET', '/mcp//capabilities'],
    ['HEAD liveness', 'HEAD', '/health'],
    ['POST liveness', 'POST', '/health', '{}'],
    ['OPTIONS capabilities', 'OPTIONS', '/mcp/capabilities'],
    ['POST capabilities', 'POST', '/mcp/capabilities', '{}'],
    ['PUT liveness', 'PUT', '/health', '{}'],
    ['DELETE data path', 'DELETE', '/mcp/tools/create_quote'],
    ['TRACE liveness', 'TRACE', '/health'],
  ]) {
    test(`${name}: deny ${label} before parser, CORS, logs or CRM`, async () => {
      const { app, traces } = await harness(source)
      const denied = await dispatch(app, { method, url, body, headers: label.startsWith('anonymous') ? {} : {
        authorization: 'Bearer synthetic-claimed-authority', 'x-api-key': 'synthetic-claimed-key',
        'x-tenant-id': 'fixture-foreign-tenant', origin: 'https://fixture.invalid',
        'access-control-request-method': 'POST', 'user-agent': 'fixture-only',
        'x-http-method-override': 'GET', 'x-original-url': '/health', 'x-forwarded-uri': '/health',
      } })
      assert.equal(denied.status, 503)
      assert.equal(denied.headers['cache-control'], 'private, no-store')
      assert.equal(denied.headers['access-control-allow-origin'], undefined)
      if (method !== 'HEAD') assert.deepEqual(denied.body, {
        success: false, error: 'Twenty CRM MCP data access is not qualified'
      })
      assertNoAccess(traces)
    })
  }
}

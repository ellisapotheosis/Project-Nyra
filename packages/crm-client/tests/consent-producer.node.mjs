import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, test } from 'node:test'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { GraphQLClient } from 'graphql-request'

// Compile in a disposable directory instead of importing TS directly. Node20
// supports the emitted JavaScript and the pinned compiler without a TS loader.
const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'nyra-crm-producer-'))
const compiler = path.join(path.dirname(require.resolve('typescript/package.json')), 'bin', 'tsc')
let TwentyCRMClient
let MortgageLeadDefinition
let preflightOutbound

function compile(args) {
  const result = spawnSync(process.execPath, [compiler, ...args], {
    cwd: root, env: { PATH: path.dirname(process.execPath), NODE_ENV: 'test' },
    encoding: 'utf8', timeout: 30_000, maxBuffer: 512 * 1024,
  })
  const codes = [...new Set([result.stdout, result.stderr].filter(value => typeof value === 'string')
    .join('\n').match(/\bTS\d{4,5}(?=:)/g) || [])].slice(0, 12)
  assert.equal(result.status, 0, `scoped TypeScript compilation failed (diagnostics: ${codes.join(',') || 'none'})`)
}

before(async () => {
  fs.writeFileSync(path.join(output, 'package.json'), '{"type":"module"}\n')
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(output, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir')
  compile(['--project', 'tsconfig.json', '--outDir', path.join(output, 'client'),
    '--tsBuildInfoFile', path.join(output, 'client.tsbuildinfo'), '--noEmitOnError'])
  const common = ['--ignoreConfig', '--target', 'ES2022', '--module', 'ESNext', '--moduleResolution', 'bundler']
  compile([...common, '--strict', '--skipLibCheck', '--outDir', path.join(output, 'schema'),
    '--rootDir', '../twenty-custom-objects/src', '../twenty-custom-objects/src/MortgageLead.ts'])
  // The dormant preflight module has a pre-existing missing domain export
  // contract and no caller. Emit its actual body without type qualification;
  // replace only its unresolved import in the temporary JS with an inert seam.
  compile([...common, '--noCheck', '--outDir', path.join(output, 'consumer'),
    '--rootDir', '../../services/compliance-service/src', '../../services/compliance-service/src/index.ts'])
  const consumer = path.join(output, 'consumer', 'index.js')
  const emitted = fs.readFileSync(consumer, 'utf8')
  assert.equal(emitted.split('"@nyra/domain-models"').length, 2)
  fs.writeFileSync(consumer, emitted.replace('"@nyra/domain-models"', '"./domain-seam.mjs"'))
  fs.writeFileSync(path.join(output, 'consumer', 'domain-seam.mjs'), [
    'export function isStopRequest() { throw new Error("inbound not exercised"); }',
    'export function isUnsubscribeRequest() { throw new Error("inbound not exercised"); }',
    'export function isWithinQuietHours() { return true; }',
  ].join('\n'))
  ;({ TwentyCRMClient } = await import(pathToFileURL(path.join(output, 'client', 'index.js')).href))
  ;({ MortgageLeadDefinition } = await import(pathToFileURL(path.join(output, 'schema', 'MortgageLead.js')).href))
  ;({ preflightOutbound } = await import(pathToFileURL(consumer).href))
})
after(() => fs.rmSync(output, { recursive: true, force: true }))

// Actual CRM client, actual GraphQL client constructor and PQueue. Replace
// the GraphQL request method before instantiation; never perform a transport.
const originalRequest = GraphQLClient.prototype.request
const channels = ['consentSms', 'consentEmail', 'consentCall']
const protectedUpdateFields = ['status', 'optedOut', ...channels, 'dncDate', 'dncReason',
  'tcpaTimestamp', 'tcpaSource', 'rawPayload']
const synthetic = { name: 'Fixture Lead', email: 'fixture@example.invalid', phone: '+1 (555) 012-3456' }
let client
let calls

beforeEach(() => {
  calls = []
  GraphQLClient.prototype.request = async function (document, variables) {
    calls.push({ document, variables })
    if (document.includes('mutation CreateMortgageLead')) return { createMortgageLead: { id: 'fixture-lead' } }
    if (document.includes('mutation UpdateMortgageLead')) return { updateMortgageLead: { id: variables.id } }
    throw new Error('unexpected synthetic GraphQL operation')
  }
  client = new TwentyCRMClient({
    endpoint: 'https://crm-producer.invalid/graphql', apiKey: 'synthetic-fixture-not-a-real-key', concurrency: 1
  })
  // The real client instance must use the replaced prototype before any call.
  assert.equal(client.client.request, GraphQLClient.prototype.request)
})
afterEach(() => { GraphQLClient.prototype.request = originalRequest })

async function create(input = {}, legacyWrapper = false) {
  const result = await (legacyWrapper ? client.createContact({ ...synthetic, ...input })
    : client.createMortgageLead({ ...synthetic, ...input }))
  assert.deepEqual(result, { id: 'fixture-lead' })
  assert.equal(calls.length, 1)
  assert.match(calls[0].document, /mutation CreateMortgageLead/)
  return calls[0].variables.data
}

async function update(input, legacyWrapper = false) {
  const result = await (legacyWrapper ? client.updateContact('fixture-lead', input)
    : client.updateMortgageLead('fixture-lead', input))
  assert.deepEqual(result, { id: 'fixture-lead' })
  assert.equal(calls.length, 1)
  assert.match(calls[0].document, /mutation UpdateMortgageLead/)
  assert.equal(calls[0].variables.id, 'fixture-lead')
  return calls[0].variables.data
}

function assertSuppressed(data) {
  assert.equal(data.optedOut, true)
  for (const field of channels) assert.equal(data[field], false)
}
function assertNoUpdateFields(data, allowed = []) {
  for (const field of protectedUpdateFields) {
    if (!allowed.includes(field)) assert.equal(Object.hasOwn(data, field), false, `unexpected protected update field: ${field}`)
  }
}

test('tracked schema defines the existing outbound boolean names and false defaults', () => {
  for (const name of ['optedOut', ...channels]) {
    const field = MortgageLeadDefinition.fields.find(candidate => candidate.name === name)
    assert.equal(field.type, 'BOOLEAN')
    assert.equal(field.default, false)
  }
  assert.ok(MortgageLeadDefinition.fields.find(field => field.name === 'status').options.includes('DNC'))
  for (const name of ['dncDate', 'dncReason', 'tcpaTimestamp', 'tcpaSource']) {
    assert.ok(MortgageLeadDefinition.fields.some(field => field.name === name))
  }
})

test('new ordinary lead uses false channel defaults and preserves existing name/contact projection', async () => {
  const data = await create()
  assert.equal(data.optedOut, false)
  for (const field of channels) assert.equal(data[field], false)
  assert.equal(data.name, 'Fixture Lead')
  assert.equal(data.email.primaryEmail, synthetic.email)
  assert.equal(data.phone.primaryPhoneNumber, synthetic.phone)
  assert.equal(data.status, 'DEFAULT') // existing create default, not a newly inferred enum
})

test('generic affirmative caller claim never grants channel consent on create', async () => {
  const data = await create({ customFields: { consentStatus: 'OPTED_IN' } })
  assert.equal(data.optedOut, false)
  for (const field of channels) assert.equal(data[field], false)
})

test('unqualified direct and custom positive channel claims cannot grant consent', async () => {
  const data = await create({
    consentSms: true, consentEmail: true, consentCall: true,
    tcpaTimestamp: '2026-01-01T00:00:00.000Z', tcpaSource: 'fixture',
    customFields: { consentSms: true, consentEmail: true, consentCall: true, consentStatus: 'OPTED_IN' }
  })
  for (const field of channels) assert.equal(data[field], false)
  assert.equal(Object.hasOwn(data, 'tcpaTimestamp'), false)
  assert.equal(Object.hasOwn(data, 'tcpaSource'), false)
})

for (const [label, input] of [
  ['direct optedOut', { optedOut: true }],
  ['custom optedOut', { customFields: { optedOut: true } }],
  ['direct DNC status', { status: 'DNC' }],
  ['custom DNC status', { customFields: { status: 'DNC' } }],
  ['generic opted-out', { customFields: { consentStatus: 'OPTED_OUT' } }],
  ['generic DNC', { customFields: { consentStatus: 'DNC' } }],
  ['generic do-not-contact', { consentStatus: 'DO_NOT_CONTACT' }],
  ['direct DNC date', { dncDate: '2026-01-01T00:00:00.000Z' }],
  ['custom DNC reason', { customFields: { dncReason: 'fixture suppression' } }],
  ['malformed doNotContact', { customFields: { doNotContact: 'false' } }],
  ['contradictory claims', { optedOut: false, consentSms: true,
    customFields: { doNotContact: true, consentStatus: 'OPTED_IN' } }],
]) {
  test(`create producer treats ${label} as suppression only`, async () => {
    const data = await create(input)
    assertSuppressed(data)
    assert.equal(data.status, 'DEFAULT')
    assert.equal(Object.hasOwn(data, 'dncDate'), false)
    assert.equal(Object.hasOwn(data, 'dncReason'), false)
  })
}

test('legacy create wrapper maps once and retains actual contact values without granting consent', async () => {
  const data = await create({ customFields: { doNotContact: true, consentStatus: 'OPTED_IN' } }, true)
  assertSuppressed(data)
  assert.equal(data.email?.primaryEmail, synthetic.email)
  assert.equal(data.phone?.primaryPhoneNumber, synthetic.phone)
})

test('unrelated update does not reset protected state or overwrite raw intake payload', async () => {
  const data = await update({ phone: synthetic.phone })
  assertNoUpdateFields(data)
  assert.equal(data.phone.primaryPhoneNumber, synthetic.phone)
})

test('generic opt-in and explicit false optedOut do not clear sticky suppression or grant channels', async () => {
  const data = await update({ optedOut: false, doNotContact: false, consentSms: true,
    customFields: { consentStatus: 'OPTED_IN', consentEmail: true, consentCall: true } })
  assertNoUpdateFields(data)
})

test('positive channel or TCPA provenance claims remain absent from unqualified update', async () => {
  const data = await update({ consentSms: true, consentEmail: true, consentCall: true,
    tcpaTimestamp: '2026-01-01T00:00:00.000Z', tcpaSource: 'fixture' })
  assertNoUpdateFields(data)
})

for (const [label, input, expectedChannel] of [
  ['direct SMS false', { consentSms: false }, 'consentSms'],
  ['custom email false', { customFields: { consentEmail: false } }, 'consentEmail'],
  ['malformed call value', { consentCall: 'true' }, 'consentCall'],
  ['contradictory SMS true/false', { consentSms: true, customFields: { consentSms: false } }, 'consentSms'],
]) {
  test(`update ${label} writes only that channel's negative flag`, async () => {
    const data = await update(input)
    assertNoUpdateFields(data, [expectedChannel])
    assert.equal(data[expectedChannel], false)
  })
}

for (const [label, input] of [
  ['direct optedOut', { optedOut: true }],
  ['custom optedOut', { customFields: { optedOut: true } }],
  ['DNC status', { status: 'DNC' }],
  ['generic opted-out', { customFields: { consentStatus: 'OPTED_OUT' } }],
  ['DNC date signal', { dncDate: '2026-01-01T00:00:00.000Z' }],
  ['DNC reason signal', { customFields: { dncReason: 'fixture suppression' } }],
  ['mixed positive/negative', { consentSms: true, customFields: { doNotContact: true, consentStatus: 'OPTED_IN' } }],
]) {
  test(`update ${label} retains only fail-closed suppression booleans`, async () => {
    const data = await update(input)
    assertSuppressed(data)
    assertNoUpdateFields(data, ['optedOut', ...channels])
  })
}

test('null DNC evidence is not a request to clear existing suppression', async () => {
  const data = await update({ optedOut: false, dncDate: null, dncReason: null })
  assertNoUpdateFields(data)
})

test('legacy update wrapper retains explicit DNC suppression and contact mapping once', async () => {
  const data = await update({ email: synthetic.email, customFields: { doNotContact: true } }, true)
  assertSuppressed(data)
  assertNoUpdateFields(data, ['optedOut', ...channels])
  assert.equal(data.email?.primaryEmail, synthetic.email)
})

test('public producer input types admit direct suppression claims without a cast', () => {
  const typeContract = path.join(output, 'producer-input-contract.ts')
  fs.writeFileSync(typeContract, [
    'import type { MortgageLeadInput, LeadInput } from "./client/index.js";',
    'const direct: MortgageLeadInput = { optedOut: true, doNotContact: true, status: "DNC", consentStatus: "OPTED_OUT", consentSms: false, consentEmail: false, consentCall: false, dncDate: null, dncReason: "fixture" };',
    'const legacy: LeadInput = { name: "Fixture", email: "fixture@example.invalid", phone: "fixture", ...direct };',
    'void direct; void legacy;',
  ].join('\n'))
  compile(['--ignoreConfig', '--noEmit', '--strict', '--skipLibCheck', '--target', 'ES2022',
    '--module', 'ESNext', '--moduleResolution', 'bundler', typeContract])
})

const outboundChannels = ['SMS', 'EMAIL', 'GMAIL', 'CALL', 'VOICEMAIL']
const positiveClaims = { consentSms: 'OPTED_IN', consentEmail: 'OPTED_IN', consentVoice: 'OPTED_IN', consentCall: 'OPTED_IN' }
function fixtureLead(fields = {}) {
  return { firstName: 'Fixture', lastName: 'Lead', email: 'fixture@example.invalid', phone: '+15550123456',
    source: 'fixture', stage: 'NEW', consentStatus: 'OPTED_IN', doNotContact: false, ...fields }
}
function preflight(lead, channel, options = {}) {
  return preflightOutbound({ lead, channel, now: new Date('2026-01-01T12:00:00.000Z'), ...options })
}
function assertDenied(result, reason) {
  assert.equal(result.allowed, false)
  assert.equal(result.reason, reason)
}

test('actual producer false flags cannot pass dormant outbound preflight on any borrower channel', async () => {
  const written = await create({ customFields: { consentStatus: 'OPTED_IN' } })
  const lead = fixtureLead({ ...written, email: synthetic.email, phone: synthetic.phone, consentStatus: 'OPTED_IN' })
  for (const channel of outboundChannels) assertDenied(preflight(lead, channel), 'MISSING_CONSENT')
})

for (const claim of [undefined, null, false, true, 0, 'UNKNOWN', 'yes']) {
  test(`noncanonical channel consent ${String(claim)} cannot allow outbound preflight`, () => {
    const lead = fixtureLead({ consentSms: claim, consentEmail: claim, consentCall: claim, consentVoice: claim })
    for (const channel of outboundChannels) assertDenied(preflight(lead, channel), 'MISSING_CONSENT')
  })
}
test('generic absent or unknown consent cannot be overridden by positive per-channel strings', () => {
  for (const consentStatus of [undefined, 'UNKNOWN', true, 'yes']) {
    for (const channel of outboundChannels) assertDenied(preflight(fixtureLead({ ...positiveClaims, consentStatus }), channel), 'MISSING_CONSENT')
  }
})
test('explicit tracked voice false overrides affirmative legacy voice claim', () => {
  const lead = fixtureLead({ ...positiveClaims, consentCall: false })
  for (const channel of ['CALL', 'VOICEMAIL']) assertDenied(preflight(lead, channel), 'MISSING_CONSENT')
})
test('opted-out channel and top-level statuses remain denied', () => {
  for (const channel of outboundChannels) {
    assertDenied(preflight(fixtureLead({ consentSms: 'OPTED_OUT', consentEmail: 'OPTED_OUT', consentCall: 'OPTED_OUT', consentVoice: 'OPTED_OUT' }), channel), 'OPTED_OUT')
    assertDenied(preflight(fixtureLead({ ...positiveClaims, optedOut: true }), channel), 'OPTED_OUT')
    assertDenied(preflight(fixtureLead({ ...positiveClaims, consentStatus: 'OPTED_OUT' }), channel), 'OPTED_OUT')
  }
})
test('DNC and suppression evidence override affirmative strings', () => {
  for (const fields of [{ doNotContact: true }, { consentStatus: 'DO_NOT_CONTACT' }, { stage: 'DO_NOT_CONTACT' },
    { status: 'DNC' }, { dncDate: 'fixture' }, { dncReason: 'fixture' }]) {
    for (const channel of outboundChannels) assertDenied(preflight(fixtureLead({ ...positiveClaims, ...fields }), channel), 'DO_NOT_CONTACT')
  }
})
test('explicit canonical positive strings remain approval-required planning, never send authorization', () => {
  for (const channel of outboundChannels) assertDenied(preflight(fixtureLead(positiveClaims), channel), 'REQUIRES_APPROVAL')
})
test('unsupported internal or webhook channels do not acquire outbound authorization', () => {
  for (const channel of ['INTERNAL_NOTE', 'WEBHOOK']) assertDenied(preflight(fixtureLead(positiveClaims), channel), 'PROVIDER_POLICY_BLOCK')
})
test('missing destination and quiet-hours checks remain restrictive under planning-only preflight', () => {
  assertDenied(preflight(fixtureLead({ ...positiveClaims, phone: undefined }), 'SMS'), 'MISSING_DESTINATION')
  assertDenied(preflight(fixtureLead({ ...positiveClaims, email: undefined }), 'GMAIL'), 'MISSING_DESTINATION')
  const quietHoursPolicy = { timezone: 'UTC', startHour: 20, endHour: 8, allowTransactional: false }
  // Inert domain seam reports quiet hours, exercising the consumer's branch,
  // not claiming the orphaned domain helper is wired or timezone-qualified.
  assertDenied(preflight(fixtureLead(positiveClaims), 'SMS', { quietHoursPolicy, transactional: true }), 'QUIET_HOURS')
  assertDenied(preflight(fixtureLead(positiveClaims), 'SMS', { quietHoursPolicy: { ...quietHoursPolicy, allowTransactional: true }, transactional: true }), 'REQUIRES_APPROVAL')
})

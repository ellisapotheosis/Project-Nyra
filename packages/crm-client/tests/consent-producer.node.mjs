import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { GraphQLClient } from 'graphql-request'
import { TwentyCRMClient } from '../src/index.ts'
import { MortgageLeadDefinition } from '../../twenty-custom-objects/src/MortgageLead.ts'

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

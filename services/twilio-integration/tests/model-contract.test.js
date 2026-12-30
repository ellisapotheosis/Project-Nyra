const { mkdtempSync, rmSync } = require('node:fs');
const { dirname, join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');

// Compile actual repository schema source for the installed TypeScript version.
// No ts-jest compatibility assumption, MongoDB connection, or Twilio client.
let output;
let CallModel;
let ConversationModel;
let PhoneNumberModel;
beforeAll(() => {
  const root = resolve(__dirname, '..');
  output = mkdtempSync(join(root, '.twilio-model-test-'));
  const manifest = require.resolve('typescript/package.json');
  const compiler = resolve(dirname(manifest), require(manifest).bin.tsc);
  const result = spawnSync(process.execPath, [
    compiler, '--outDir', output, '--noEmitOnError',
  ], { cwd: root, encoding: 'utf8' });
  if (result.status !== 0 || result.error) {
    throw new Error('Synthetic schema compilation failed: ' + (result.stderr || result.stdout || 'compiler unavailable'));
  }
  ({ CallModel } = require(join(output, 'models/call.model.js')));
  ({ ConversationModel } = require(join(output, 'models/conversation.model.js')));
  ({ PhoneNumberModel } = require(join(output, 'models/phone-number.model.js')));
}, 30000);

afterAll(() => {
  if (output) rmSync(output, { recursive: true, force: true });
});

test('synthetic call requires identity and preserves response serialization', async () => {
  const invalid = new CallModel();
  await expect(invalid.validate()).rejects.toMatchObject({ errors: { sid: expect.anything() } });
  const call = new CallModel({
    sid: 'fixture-call', status: 'completed', to: 'fixture-to',
    from: 'fixture-from', direction: 'inbound', duration: '7',
  });
  await expect(call.validate()).resolves.toBeUndefined();
  const json = call.toJSON();
  expect(json.sid).toBe('fixture-call');
  expect(json.duration).toBe('7');
  expect(json).not.toHaveProperty('_id');
  expect(json).not.toHaveProperty('__v');
  expect(CallModel.schema.indexes()).toEqual(expect.arrayContaining([
    [{ sid: 1 }, expect.objectContaining({ unique: true })],
  ]));
});

test('synthetic conversation validates nested directions and projects id', async () => {
  const data = {
    phoneNumber: 'fixture-phone',
    messages: [{ id: 'fixture-message', conversationId: 'fixture-conversation',
      from: 'fixture-from', to: 'fixture-to', body: 'fixture-text',
      direction: 'inbound', status: 'received' }],
  };
  const conversation = new ConversationModel(data);
  await expect(conversation.validate()).resolves.toBeUndefined();
  expect(conversation.status).toBe('active');
  const json = conversation.toJSON();
  expect(json.id).toBe(conversation._id.toString());
  expect(json).not.toHaveProperty('_id');
  const invalid = new ConversationModel({ ...data,
    messages: [{ ...data.messages[0], direction: 'unknown' }],
  });
  await expect(invalid.validate()).rejects.toMatchObject({ errors: { 'messages.0.direction': expect.anything() } });
});

test('synthetic phone defaults capabilities and denies invalid status', async () => {
  const phone = new PhoneNumberModel({
    sid: 'fixture-phone', phoneNumber: 'fixture-number', friendlyName: 'fixture-label',
  });
  await expect(phone.validate()).resolves.toBeUndefined();
  expect(phone.capabilities.toObject?.() ?? { ...phone.capabilities }).toEqual({
    voice: false, sms: false, mms: false, fax: false,
  });
  expect(phone.status).toBe('active');
  expect(phone.toJSON()).not.toHaveProperty('_id');
  phone.status = 'unknown';
  await expect(phone.validate()).rejects.toMatchObject({ errors: { status: expect.anything() } });
  expect(require('mongoose').connection.readyState).toBe(0);
});

import { jest } from '@jest/globals';
import schedule from 'node-schedule';
import { GuardrailMiddleware } from '../../src/middleware/guardrails.middleware.js';
import { CampaignService } from '../../src/services/campaign.service.js';
import { CampaignSchedulerService } from '../../src/services/campaign-scheduler.service.js';
import { ExecutionStep } from '../../src/models/campaign-execution.model.js';
import { config } from '../../src/config/index.js';

const baseContact = { id: 'synthetic-L9', email: 'nobody@example.invalid', phone: '+15550100000' };
describe('Campaign suppression at the dispatch boundary', () => {
  const initial = { ...config.compliance };
  beforeEach(() => Object.assign(config.compliance, { dncCheckEnabled: true, consentRequired: true }));
  afterEach(() => { Object.assign(config.compliance, initial); jest.restoreAllMocks(); });

  test.each([
    { consentStatus: 'OPTED_OUT' },
    { status: 'OPTED_OUT', complianceStatus: 'active' },
    { suppressionStatus: ' DO-NOT-CONTACT ', status: 'active' },
    { consent_status: 'do_not_contact', consentStatus: 'OPTED_IN' }
  ])('negative status takes precedence: %j', async contact => {
    expect((await GuardrailMiddleware.checkDNC({ ...baseContact, ...contact })).allowed).toBe(false);
  });
  test.each([
    { consentSms: false, hasSmsConsent: true },
    { consentSms: true, hasConsent: false },
    { consentSms: true, consentStatus: 'UNKNOWN' },
    { consentSms: 'false', hasSmsConsent: true },
    { consentSms: true, tcpaConsent: false }
  ])('contradictory or unknown consent denies SMS: %j', async contact => {
    expect((await GuardrailMiddleware.checkConsent({ ...baseContact, ...contact }, 'sms')).hasConsent).toBe(false);
  });
  test.each([null, undefined])('missing contact fails DNC closed (%s)', async contact => {
    expect(await GuardrailMiddleware.checkDNC(contact)).toMatchObject({ allowed: false, checked: true });
  });
  test.each(['granted', 'consented', 'accepted', 'yes'])('unverified consent status is not affirmative: %s', async consentStatus => {
    expect((await GuardrailMiddleware.checkConsent({ ...baseContact, consentEmail: true, consentStatus }, 'email')).hasConsent).toBe(false);
  });

  test.each(['dncCheckEnabled', 'consentRequired'])('disabled check %s cannot enroll', async key => {
    const service = new CampaignService();
    const saved = await service.saveCampaign({ id: 'synthetic-campaign', name: 'Synthetic', steps: [
      { channel: 'email', day: 1, offset_minutes: 1, body: 'Synthetic appointment reminder' }
    ] });
    expect(saved.success).toBe(true);
    const scheduleCampaign = jest.spyOn(service.scheduler, 'scheduleCampaign').mockResolvedValue(undefined);
    config.compliance[key] = false;
    expect(await service.startCampaignExecution('synthetic-campaign', { ...baseContact, consentEmail: true })).toMatchObject({ success: false });
    expect(scheduleCampaign).not.toHaveBeenCalled();
    expect(service.executions.size).toBe(0);
  });

  test('positive legacy channel and timestamped general consent remain valid', async () => {
    expect((await GuardrailMiddleware.checkConsent({ ...baseContact, consentSms: true, consentStatus: 'OPTED_IN' }, 'sms')).hasConsent).toBe(true);
    expect((await GuardrailMiddleware.checkConsent({ ...baseContact, hasConsent: true, consentTimestamp: '2026-01-01T00:00:00Z' }, 'email')).hasConsent).toBe(true);
    expect((await GuardrailMiddleware.checkConsent({ ...baseContact, consentEmail: true }, 'sms')).hasConsent).toBe(false);
  });

  function fixture(contact, status = 'active') {
    const scheduler = new CampaignSchedulerService();
    const send = jest.spyOn(scheduler.n8nService, 'sendMessage').mockResolvedValue({ success: true, messageId: 'synthetic-msg' });
    const retry = jest.spyOn(scheduler, 'retryStep').mockResolvedValue(undefined);
    const execution = { id: 'synthetic-E17', campaignId: 'synthetic-campaign', contactId: baseContact.id, status };
    const step = { channel: 'email', body: 'Synthetic appointment reminder' };
    const executionStep = new ExecutionStep({ stepId: 'synthetic-step', channel: 'email', status: 'scheduled' });
    return { scheduler, send, retry, execution, step, executionStep, contact: { ...baseContact, ...contact } };
  }
  async function run(f) { return f.scheduler.executeStep(f.execution, f.step, f.executionStep, f.contact); }

  test.each([
    { doNotContact: true, consentEmail: true },
    { consentStatus: 'OPTED_OUT', consentEmail: true },
    { status: 'OPTED_OUT', complianceStatus: 'active', consentEmail: true },
    { consentEmail: false, hasEmailConsent: true },
    { consentEmail: false, hasConsent: true, consentTimestamp: '2026-01-01T00:00:00Z' },
    {}
  ])('no outbound dispatch or retry when suppressed: %j', async contact => {
    const f = fixture(contact);
    expect(await run(f)).toMatchObject({ success: false, skipped: true });
    expect(f.send).not.toHaveBeenCalled();
    expect(f.retry).not.toHaveBeenCalled();
    expect(f.executionStep.status).toBe('skipped');
    expect(f.executionStep.sentAt).toBeNull();
    expect(f.executionStep.messageId).toBeNull();
  });
  test.each(['dncCheckEnabled', 'consentRequired'])('disabled check %s cannot authorize dispatch', async key => {
    config.compliance[key] = false;
    const f = fixture({ consentEmail: true });
    expect(await run(f)).toMatchObject({ success: false, skipped: true });
    expect(f.send).not.toHaveBeenCalled();
    expect(f.retry).not.toHaveBeenCalled();
  });
  test('scheduled or retry callback cannot dispatch after pause', async () => {
    const f = fixture({ consentEmail: true }, 'paused');
    expect(await run(f)).toMatchObject({ success: false });
    expect(f.send).not.toHaveBeenCalled();
    expect(f.retry).not.toHaveBeenCalled();
  });
  test('pause while consent is pending cannot reach transport', async () => {
    const f = fixture({ consentEmail: true });
    let resolveConsent;
    let enteredConsent;
    const entered = new Promise(resolve => { enteredConsent = resolve; });
    jest.spyOn(GuardrailMiddleware, 'checkConsent').mockImplementation(() => {
      enteredConsent();
      return new Promise(resolve => { resolveConsent = resolve; });
    });
    const pending = run(f);
    await entered;
    f.execution.status = 'paused';
    resolveConsent({ checked: true, hasConsent: true });
    expect(await pending).toMatchObject({ success: false });
    expect(f.send).not.toHaveBeenCalled();
    expect(f.retry).not.toHaveBeenCalled();
    expect(f.executionStep.status).toBe('scheduled');
  });
  test('a queued callback rechecks a changed synthetic snapshot before dispatch', async () => {
    const f = fixture({ consentEmail: true });
    const start = new Date('2026-01-01T00:00:00Z');
    f.execution.startedAt = start;
    f.execution.steps = [f.executionStep];
    const scheduleJob = jest.spyOn(schedule, 'scheduleJob').mockReturnValue({ cancel: () => true });
    await f.scheduler.scheduleCampaign(f.execution, { id: 'synthetic-campaign', steps: [{ ...f.step, day: 1, offset_minutes: 1 }] }, f.contact);
    const callback = scheduleJob.mock.calls[0][1];
    f.contact.consentStatus = 'OPTED_OUT';
    await callback();
    expect(f.send).not.toHaveBeenCalled();
    expect(f.retry).not.toHaveBeenCalled();
    expect(f.executionStep.status).toBe('skipped');
    // A later callback must not revive a skipped step based on a positive snapshot.
    f.contact.consentStatus = 'OPTED_IN';
    await callback();
    expect(f.send).not.toHaveBeenCalled();
  });
  test('positive synthetic snapshot reaches only the mock transport', async () => {
    const f = fixture({ consentEmail: true, consentStatus: 'OPTED_IN' });
    expect(await run(f)).toMatchObject({ success: true });
    expect(f.send).toHaveBeenCalledTimes(1);
    expect(f.send).toHaveBeenCalledWith(expect.objectContaining({ contactId: baseContact.id, channel: 'email' }));
    expect(f.executionStep.status).toBe('sent');
  });
});

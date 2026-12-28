import axios from 'axios';
import { N8nService } from '../../src/services/n8n.service.js';
import { ActivepiecesService } from '../../src/services/activepieces.service.js';

const fixture = { channel: 'email', to: 'synthetic@example.invalid', body: 'Synthetic message', subject: 'Synthetic subject', campaignId: 'c', executionId: 'e', stepId: 's', contactId: 'x' };
let originalAdapter;
let requests;
let responses;

beforeEach(() => {
  originalAdapter = axios.defaults.adapter;
  requests = [];
  responses = [];
  axios.defaults.adapter = async config => {
    requests.push({ method: config.method, url: config.url, data: config.data && JSON.parse(config.data), params: config.params });
    const data = responses.shift();
    if (data instanceof Error) throw data;
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };
});
afterEach(() => { axios.defaults.adapter = originalAdapter; });

it('maps n8n dispatch data and checks workflow/execution response contracts without sending', async () => {
  const service = new N8nService();
  responses.push({ messageId: 'synthetic-id' }, { id: 'backup-id' }, { id: 'workflow' }, { data: [{ id: 'execution' }] }, {}, {});
  expect(await service.sendMessage(fixture)).toMatchObject({ success: true, messageId: 'synthetic-id' });
  expect(requests[0].data).toMatchObject({ channel: 'email', to: fixture.to, body: fixture.body, subject: fixture.subject, metadata: { campaignId: 'c', executionId: 'e', stepId: 's', contactId: 'x' } });
  expect(await service.sendMessage({ ...fixture, subject: undefined })).toMatchObject({ success: true, messageId: 'backup-id' });
  expect(requests[1].data.subject).toBeNull();
  expect(await service.getWorkflowStatus('workflow')).toMatchObject({ success: true, workflow: { id: 'workflow' } });
  expect(await service.getExecutionHistory('workflow', 3)).toMatchObject({ success: true, executions: [{ id: 'execution' }] });
  expect(requests[3].params).toEqual({ workflowId: 'workflow', limit: 3 });
  expect(await service.getExecutionHistory('workflow')).toMatchObject({ success: true, executions: [] });
  expect(requests[4].params.limit).toBe(10);
  expect(await service.testConnection()).toEqual({ success: true });
  expect(requests[5].data.channel).toBe('test');
  expect(await service.scheduleExecution({ ...fixture, scheduledFor: '2030-01-01T00:00:00Z' })).toMatchObject({ success: true, scheduledFor: '2030-01-01T00:00:00Z' });
  expect(requests).toHaveLength(6); // scheduling is locally managed, not a provider call
  expect(service.maskContact(fixture.to)).toBe('sy***@example.invalid');
  expect(service.maskContact('5550100')).toBe('***0100');
  expect(service.maskContact(null)).toBe('unknown');
});

it('returns a failed result for rejected n8n transport and malformed scheduling input', async () => {
  const service = new N8nService();
  for (let i = 0; i < 4; i++) responses.push(new Error('synthetic transport error'));
  for (const result of [await service.sendMessage(fixture), await service.getWorkflowStatus('x'), await service.getExecutionHistory('x'), await service.testConnection()]) {
    expect(result).toEqual({ success: false, error: 'synthetic transport error' });
  }
  expect(await service.scheduleExecution(null)).toMatchObject({ success: false });
});

it('maps Activepieces dispatch, schedule, status, cancellation and health to the correct paths', async () => {
  const service = new ActivepiecesService();
  const scheduledFor = new Date(2030, 0, 2, 3, 4);
  responses.push({ runId: 'run', messageId: 'message' }, { scheduleId: 'schedule' }, { id: 'run' }, {}, { ok: true });
  expect(await service.sendMessage(fixture)).toMatchObject({ success: true, runId: 'run', messageId: 'message' });
  expect(requests[0]).toMatchObject({ method: 'post', url: '/v1/flows/trigger', data: { flowId: 'campaign-message-sender', input: { recipient: fixture.to, message: fixture.body, subject: fixture.subject } } });
  expect(await service.scheduleMessage({ ...fixture, scheduledFor })).toMatchObject({ success: true, scheduleId: 'schedule', scheduledFor });
  expect(requests[1]).toMatchObject({ url: '/v1/flows/schedule', data: { schedule: { cronExpression: '4 3 2 1 *' } } });
  expect(await service.getRunStatus('run')).toMatchObject({ success: true, run: { id: 'run' } });
  expect(await service.cancelSchedule('schedule')).toEqual({ success: true });
  expect(await service.testConnection()).toEqual({ success: true, status: { ok: true } });
  expect(requests.slice(2).map(({method,url}) => ({method,url}))).toEqual([{method:'get',url:'/v1/flows/runs/run'}, {method:'delete',url:'/v1/flows/schedules/schedule'}, {method:'get',url:'/v1/health'}]);
  expect(service.maskContact(fixture.to)).toBe('sy***@example.invalid');
  expect(service.maskContact('5550100')).toBe('***0100');
  expect(service.maskContact(null)).toBe('unknown');
});

it('does not report delivery or successful status when the Activepieces transport rejects', async () => {
  const service = new ActivepiecesService();
  for (let i = 0; i < 5; i++) responses.push(new Error('synthetic transport error'));
  for (const result of [await service.sendMessage(fixture), await service.scheduleMessage({ ...fixture, scheduledFor: new Date() }), await service.getRunStatus('x'), await service.cancelSchedule('x'), await service.testConnection()]) {
    expect(result).toEqual({ success: false, error: 'synthetic transport error' });
  }
});

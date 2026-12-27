import { jest } from '@jest/globals';
import schedule from 'node-schedule';
import request from 'supertest';
import app from '../../src/index.js';

describe('Campaign API Integration Tests', () => {
  // Scheduling and dispatch are different boundaries. No real timers or messages.
  beforeEach(() => jest.spyOn(schedule, 'scheduleJob').mockImplementation(() => ({ cancel: () => true })));
  afterEach(() => jest.restoreAllMocks());
  describe('POST /api/campaigns', () => {
    it('should create a new campaign', async () => {
      const campaignData = {
        id: 'test_campaign_' + Date.now(),
        name: 'Test Campaign',
        description: 'Integration test campaign',
        steps: [
          {
            day: 1,
            channel: 'sms',
            label: 'sms1',
            offset_minutes: 0,
            body: 'Test message for integration'
          }
        ]
      };

      const response = await request(app)
        .post('/api/campaigns')
        .send(campaignData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.campaign).toHaveProperty('id');
      expect(response.body.campaign.name).toBe(campaignData.name);
    });

    it('should reject invalid campaign data', async () => {
      const invalidData = {
        id: '',
        name: '',
        steps: []
      };

      const response = await request(app)
        .post('/api/campaigns')
        .send(invalidData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.errors).toBeDefined();
    });
  });

  describe('GET /api/campaigns', () => {
    it('should list all campaigns', async () => {
      const response = await request(app)
        .get('/api/campaigns')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.campaigns).toBeInstanceOf(Array);
    });

    it('should filter campaigns by status', async () => {
      const response = await request(app)
        .get('/api/campaigns?status=active')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.campaigns).toBeInstanceOf(Array);
    });
  });

  describe('GET /api/campaigns/:id', () => {
    it('should return 404 for non-existent campaign', async () => {
      const response = await request(app)
        .get('/api/campaigns/nonexistent')
        .expect(404);

      expect(response.body.success).toBe(false);
    });
  });

  describe('POST /api/campaigns/:id/execute', () => {
    it('should start campaign execution', async () => {
      // First create a campaign
      const campaignData = {
        id: 'exec_test_' + Date.now(),
        name: 'Execution Test Campaign',
        steps: [
          {
            day: 1,
            channel: 'sms',
            offset_minutes: 0,
            body: 'Test execution message'
          }
        ]
      };

      await request(app)
        .post('/api/campaigns')
        .send(campaignData);

      // Then start execution
      const contact = {
        id: 'contact_123',
        firstName: 'John',
        lastName: 'Doe',
        email: 'synthetic@example.invalid',
        phone: '+15550100000',
        consentSms: true
      };

      const response = await request(app)
        .post(`/api/campaigns/${campaignData.id}/execute`)
        .send({ contact })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.execution).toHaveProperty('id');
      expect(response.body.execution.status).toBe('active');
    });

    it('should reject execution without contact', async () => {
      const response = await request(app)
        .post('/api/campaigns/test/execute')
        .send({})
        .expect(400);

      expect(response.body.error).toBeDefined();
    });
  });

  describe('GET /api/executions/:id', () => {
    it('should return 404 for non-existent execution', async () => {
      const response = await request(app)
        .get('/api/executions/nonexistent')
        .expect(404);

      expect(response.body.success).toBe(false);
    });
  });

  it('creates, edits, reads, pauses, resumes, and stops a synthetic campaign', async () => {
    const campaign = { id: 'lifecycle', name: 'Lifecycle', steps: [{ day: 2, channel: 'email', offset_minutes: 30, body: 'Synthetic message' }] };
    await request(app).post('/api/campaigns').send(campaign).expect(201);
    await request(app).get('/api/campaigns/lifecycle').expect(200);
    const edited = await request(app).put('/api/campaigns/lifecycle').send({ ...campaign, name: 'Edited' }).expect(200);
    expect(edited.body.campaign.name).toBe('Edited');
    const start = await request(app).post('/api/campaigns/lifecycle/execute').send({contact: {id:'synthetic', email:'synthetic@example.invalid', consentEmail:true}}).expect(201);
    const id = start.body.execution.id;
    const state = await request(app).get(`/api/executions/${id}`).expect(200);
    expect(state.body.execution.status).toBe('active');
    expect(state.body.scheduledJobs).toHaveLength(1);
    const paused = await request(app).post(`/api/executions/${id}/pause`).expect(200);
    expect(paused.body.execution.status).toBe('paused');
    const resumed = await request(app).post(`/api/executions/${id}/resume`).expect(200);
    expect(resumed.body.execution.status).toBe('active');
    const stopped = await request(app).post(`/api/executions/${id}/stop`).expect(200);
    expect(stopped.body.execution.status).toBe('completed');
    expect((await request(app).get('/api/executions?campaignId=lifecycle&contactId=synthetic&status=completed').expect(200)).body.total).toBe(1);
    expect((await request(app).get('/api/campaigns/lifecycle/stats').expect(200)).body.stats).toMatchObject({ totalExecutions: 1, completed: 1, totalSteps: 1 });
  });

  it('rejects missing campaign and execution records and DNC contacts', async () => {
    await request(app).get('/api/campaigns/missing').expect(404);
    await request(app).post('/api/campaigns/missing/execute').send({ contact: { id: 'synthetic' } }).expect(400);
    await request(app).post('/api/executions/missing/pause').expect(400);
    await request(app).post('/api/executions/missing/resume').expect(400);
    await request(app).post('/api/executions/missing/stop').expect(400);
    await request(app).post('/api/campaigns/parse').send({}).expect(400);
    await request(app).post('/api/campaigns').send({ id: 'dnc', name: 'DNC check', steps: [{ day: 1, channel: 'email', offset_minutes: 0, body: 'Synthetic reminder' }] }).expect(201);
    const blocked = await request(app).post('/api/campaigns/dnc/execute').send({ contact: { id: 'synthetic', doNotContact: true } }).expect(400);
    expect(blocked.body.error).toMatch(/DNC/);
  });

  describe('GET /api/health', () => {
    it('should return health status', async () => {
      const response = await request(app)
        .get('/api/health')
        .expect(200);

      expect(response.body.status).toBe('healthy');
      expect(response.body.service).toBe('campaign-engine');
    });
  });

  describe('Guardrail Compliance', () => {
    it('rejects a stored SMS campaign without channel consent before scheduling', async () => {
      await request(app).post('/api/campaigns').send({ id: 'no-consent', name: 'Consent check', steps: [{ day: 1, channel: 'sms', offset_minutes: 0, body: 'Synthetic reminder' }] }).expect(201);
      const response = await request(app).post('/api/campaigns/no-consent/execute').send({ contact: { id: 'synthetic', phone: '+15550100000' } }).expect(400);
      expect(response.body.error).toContain('consent');
      expect(schedule.scheduleJob).not.toHaveBeenCalled();
    });

    it('should reject stored messages with rate quotes even if the execution request omits body', async () => {
      const campaignData = {
        id: 'guardrail_test_' + Date.now(),
        name: 'Guardrail Test',
        steps: [
          {
            day: 1,
            channel: 'sms',
            offset_minutes: 0,
            body: 'I can offer you a 3.5% interest rate'
          }
        ]
      };

      await request(app)
        .post('/api/campaigns')
        .send(campaignData);

      const contact = {
        id: 'contact_456',
        firstName: 'Jane',
        email: 'synthetic@example.invalid',
        consentSms: true
      };

      const response = await request(app)
        .post(`/api/campaigns/${campaignData.id}/execute`)
        .send({ contact });

      expect(response.status).toBe(400);
      expect(response.body.error).toContain('compliance guardrails');
      expect(schedule.scheduleJob).not.toHaveBeenCalled();
    });
  });
});

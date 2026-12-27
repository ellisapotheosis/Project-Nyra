import axios from 'axios';

// Every test uses synthetic fixtures and denies all outbound Axios transport.
// Provider tests must replace this adapter with their own in-memory transport.
axios.defaults.adapter = async () => { throw new Error('Network disabled in campaign tests'); };
process.env.NODE_ENV = 'test';
process.env.N8N_BASE_URL = 'http://n8n.example.invalid';
process.env.N8N_WEBHOOK_URL = 'http://n8n.example.invalid/webhook/synthetic';
process.env.N8N_API_KEY = '';
process.env.ACTIVEPIECES_BASE_URL = 'http://activepieces.example.invalid';
process.env.ACTIVEPIECES_API_KEY = '';
process.env.LOG_FILE = './logs/campaign-engine-test.log';
process.env.ENABLE_GUARDRAILS = 'true';
process.env.DNC_CHECK_ENABLED = 'true';
process.env.CONSENT_REQUIRED = 'true';

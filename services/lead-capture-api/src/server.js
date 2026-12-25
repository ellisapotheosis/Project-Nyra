const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const dotenv = require('dotenv');
const axios = require('axios');
const { createHash, timingSafeEqual } = require('node:crypto');
const { URL } = require('node:url');
const logger = require('./config/logger');
const { healthCheck } = require('./config/database');
const scoringService = require('./services/scoringService');
const duplicateDetectionService = require('./services/duplicateDetectionService');
const Lead = require('./models/Lead');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3300;
const intakeKey = process.env.NYRA_LEAD_CAPTURE_API_KEY;
const crmApiKey = process.env.CRM_API_KEY;
const crmApiUrl = process.env.CRM_API_URL;
if (!intakeKey?.trim() || !crmApiKey?.trim() || !crmApiUrl?.trim()) {
  throw new Error('Required lead intake or CRM configuration is missing');
}
let crmOrigin;
try {
  const url = new URL(crmApiUrl);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
    || url.pathname !== '/' || url.search || url.hash) throw Error('invalid origin');
  crmOrigin = url.origin;
} catch {
  throw new Error('CRM_API_URL must be an approved private HTTP(S) origin');
}
function matchesKey(value, expected) {
  if (typeof value !== 'string') return false;
  const digest = input => createHash('sha256').update(input).digest();
  return timingSafeEqual(digest(value), digest(expected));
}
function validConsentTimestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value
    && time <= Date.now() + 300000;
}

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());
// Avoid logging request URLs, referrers or raw headers; these may contain borrower data.
app.use(compression());

// Health check
app.get('/health', async (req, res) => {
  const dbOk = await healthCheck();
  res.json({ 
    status: dbOk ? 'ok' : 'degraded', 
    service: 'lead-capture-api',
    database: dbOk ? 'connected' : 'disconnected'
  });
});

// Lead Ingestion
app.post('/api/leads', async (req, res) => {
  try {
    if (!matchesKey(req.headers['x-api-key'], intakeKey)) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const leadData = req.body;

    // 1. Basic Validation
    if (!leadData || typeof leadData !== 'object' || Array.isArray(leadData)
      || !['firstName', 'lastName', 'email', 'phone'].every(
        key => typeof leadData[key] === 'string' && leadData[key].trim()
      )) {
      return res.status(400).json({ error: 'Missing required fields: firstName, lastName, email, phone' });
    }

    if (leadData.consent !== true || !validConsentTimestamp(leadData.consentTimestamp)) {
      return res.status(400).json({ error: 'Explicit consent and a valid UTC consent timestamp are required' });
    }

    // Existing JSONB column provides a local record without schema changes.
    // A request for review is not an opt-in for marketing/campaigns.
    const customFields = leadData.customFields && typeof leadData.customFields === 'object'
      && !Array.isArray(leadData.customFields) ? { ...leadData.customFields } : {};
    delete customFields.consentStatus;
    customFields.nyraConsent = {
      affirmed: true,
      reportedAt: leadData.consentTimestamp,
      receivedAt: new Date().toISOString()
    };
    const lead = await Lead.create({
      ...leadData,
      source: leadData.source || 'landing_page',
      customFields
    });

    // 3. Duplicate Detection
    let isDuplicate = false;
    try {
      const duplicates = await duplicateDetectionService.detectDuplicates(lead);
      isDuplicate = duplicates.length > 0;
    } catch (dupErr) {
      logger.error('Duplicate detection error');
    }

    // 4. Scoring
    let score = 0;
    try {
      const scoringResult = await scoringService.calculateScore(lead);
      score = scoringResult.score;
    } catch (scoreErr) {
      logger.error('Scoring error');
    }

    // 5. Update Lead with Score and Status
    await Lead.update(lead.id, {
      score,
      status: isDuplicate ? 'duplicate' : 'new'
    });

    // 6. Forward to CRM API
    let crmSync = 'pending_review';
    try {
      const crmResponse = await axios.post(`${crmOrigin}/api/leads`, {
        ...leadData,
        customFields,
        externalId: lead.id,
        leadScore: score,
        isDuplicate
      }, {
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': crmApiKey
        },
        timeout: 5000,
        maxRedirects: 0
      });

      const crmId = crmResponse.data?.id;
      if (typeof crmId !== 'string' || !crmId.trim() || crmId.length > 255) {
        throw new Error('Invalid CRM response identifier');
      }
      await Lead.update(lead.id, { twenty_crm_id: crmId });
      crmSync = 'synced';
      logger.info('Lead successfully synced to CRM');
    } catch (crmErr) {
      // Do not log raw upstream responses or retry a possibly accepted write.
      logger.error('CRM sync requires manual review');
    }

    res.status(crmSync === 'synced' ? 201 : 202).json({
      success: true,
      leadId: lead.id,
      crmSync,
      score,
      status: isDuplicate ? 'duplicate' : 'new'
    });

  } catch (error) {
    logger.error('Lead ingestion error');
    res.status(500).json({ error: 'Internal server error during lead ingestion' });
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  logger.error('Unhandled error');
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
  logger.info(`Lead Capture API listening on port ${PORT}`);
});

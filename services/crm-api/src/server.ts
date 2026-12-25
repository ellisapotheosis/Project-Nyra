import express from "express";
import { createHash, timingSafeEqual } from "node:crypto";
import cors from "cors";
import helmet from "helmet";
import dotenv from "dotenv";
import { rateLimit } from "express-rate-limit";
import fetch from "node-fetch";
import winston from "winston";
import {
  TwentyCRMClient,
  type QuoteInput,
  type MortgageLeadInput,
} from "@nyra/crm-client";

dotenv.config();

const {
  PORT = "4001",
  TWENTY_CRM_URL,
  TWENTY_CRM_API_KEY,
  QUOTE_ENGINE_URL,
  CRM_API_KEY,
} = process.env;

if (!TWENTY_CRM_URL) throw new Error("TWENTY_CRM_URL is required");
if (!TWENTY_CRM_API_KEY) throw new Error("TWENTY_CRM_API_KEY is required");
if (!CRM_API_KEY?.trim()) throw new Error("CRM_API_KEY is required");
const configuredApiKey = createHash("sha256").update(CRM_API_KEY).digest();

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || "info",
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  transports: [new winston.transports.Console()],
});

const twentyClient = new TwentyCRMClient({
  endpoint: `${TWENTY_CRM_URL.replace(/\/$/, "")}/graphql`,
  apiKey: TWENTY_CRM_API_KEY,
});

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
});
app.use(limiter as unknown as express.RequestHandler);

// Auth middleware
const authenticate = (
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) => {
  // Existing broker clients send x-crm-api-key. Both header names use the
  // same credential; supplying both is permitted only when both match.
  const suppliedKeys = [
    req.headers["x-api-key"],
    req.headers["x-crm-api-key"],
  ].filter((value) => value !== undefined);
  if (suppliedKeys.length === 0 || !suppliedKeys.every((apiKey) =>
    typeof apiKey === "string" && timingSafeEqual(
      createHash("sha256").update(apiKey).digest(), configuredApiKey
    )
  )) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  next();
};

// Health check
app.get("/health", (_req, res) => {
  res.json({ status: "healthy", timestamp: new Date().toISOString() });
});

// CRM Proxy Routes
app.get("/api/leads", authenticate, async (_req, res) => {
  try {
    const leads = await twentyClient.searchMortgageLeads();
    res.json(leads);
  } catch (error) {
    logger.error("Failed to fetch leads");
    res.status(500).json({ error: "Failed to fetch leads from CRM" });
  }
});

app.post("/api/leads", authenticate, async (req, res) => {
  try {
    const input = req.body as MortgageLeadInput;
    const result = await twentyClient.createMortgageLead(input);

    logger.info("Lead created", {
      action: "LEAD_CREATE",
      entityType: "LEAD",
      performer: "SYSTEM_API",
    });

    res.json(result);
  } catch (error) {
    logger.error("Failed to create lead");
    res.status(500).json({ error: "Failed to create lead in CRM" });
  }
});

// Quote Engine Proxy
app.post("/api/quotes/generate", authenticate, async (req, res) => {
  try {
    const input = req.body as QuoteInput;
    const quote = await fetchQuoteEngine(input);
    res.json(quote);
  } catch (error) {
    logger.error("Quote generation failed");
    res.status(502).json({
      error: "Quote engine unavailable",
      detail:
        "Deterministic pricing shard is offline. Manual override required.",
    });
  }
});

async function fetchQuoteEngine(input: QuoteInput) {
  // Fixed: Fail closed when the quote engine is unavailable.
  // Removed local calculation fallback to prevent AI-generated term fabrication.
  if (!QUOTE_ENGINE_URL) {
    throw new Error(
      "QUOTE_ENGINE_URL is not configured. Deterministic math required."
    );
  }

  const response = await fetch(
    `${QUOTE_ENGINE_URL.replace(/\/$/, "")}/api/quotes/generate`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );

  if (!response.ok) {
    throw new Error(`Quote engine returned status ${response.status}`);
  }

  return response.json() as Promise<any>;
}

// ... rest of the server code ...

const server = app.listen(PORT, () => {
  logger.info(`CRM API listening on port ${PORT}`);
});

export default server;

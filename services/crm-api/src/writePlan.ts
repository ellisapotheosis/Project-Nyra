import type {
  AuditLedgerContract,
  CrmWritePlan,
  TwentyLeadContract,
} from "@nyra/crm-types";

export type CrmPlanLeadResult = {
  id: string;
  source: "created" | "updated" | "matched";
  record: unknown;
};

export type CrmWritePlanResult = {
  lead: CrmPlanLeadResult;
  campaignEnrollment?: unknown;
  communications: unknown[];
  quotes: unknown[];
  auditEvents: AuditLedgerContract[];
};

export interface CrmWritePlanClient {
  createContact(
    input: Record<string, unknown>
  ): Promise<Record<string, unknown>>;
  updateContact(
    id: string,
    input: Record<string, unknown>
  ): Promise<Record<string, unknown>>;
  getContact(id: string): Promise<Record<string, unknown> | undefined>;
  searchContacts(options: {
    filter?: Record<string, unknown>;
    limit?: number;
  }): Promise<Array<Record<string, unknown>>>;
  enrollCampaign(input: Record<string, unknown>): Promise<unknown>;
  logCommunication(input: Record<string, unknown>): Promise<unknown>;
  createQuote(input: Record<string, unknown>): Promise<unknown>;
}

export interface AuditSink {
  log(event: AuditLedgerContract): Promise<void>;
}

export async function executeCrmWritePlan(
  plan: CrmWritePlan,
  client: CrmWritePlanClient,
  auditSink: AuditSink
): Promise<CrmWritePlanResult> {
  const lead = await upsertLeadFromPlan(plan.lead, client);
  const campaignEnrollment = plan.campaignEnrollment
    ? await optionalCrmWrite(() =>
        client.enrollCampaign({
          ...plan.campaignEnrollment,
          leadId: lead.id,
        })
      )
    : undefined;
  const communications = [];
  const quotes = [];

  for (const communication of plan.communicationLogs) {
    const result = await optionalCrmWrite(() =>
      client.logCommunication({
        ...communication,
        leadId: lead.id,
      })
    );
    if (result !== undefined) communications.push(result);
  }

  for (const quote of plan.quotes) {
    const result = await optionalCrmWrite(() =>
      client.createQuote({
        ...quote,
        leadId: lead.id,
      })
    );
    if (result !== undefined) quotes.push(result);
  }

  for (const event of plan.auditEvents) {
    await auditSink.log({
      ...event,
      entityId: shouldUsePersistedLeadId(event.entityId, plan.lead.id)
        ? lead.id
        : event.entityId,
    });
  }

  return {
    lead,
    campaignEnrollment,
    communications,
    quotes,
    auditEvents: plan.auditEvents,
  };
}

async function optionalCrmWrite<T>(write: () => Promise<T>): Promise<T | undefined> {
  try {
    return await write();
  } catch {
    return undefined;
  }
}

function shouldUsePersistedLeadId(
  eventEntityId: string,
  plannedLeadId: string | undefined
): boolean {
  return eventEntityId === plannedLeadId || eventEntityId === "pending";
}

// These are opaque contract identifiers, not tenant authorization. Do not
// normalize or coerce them into another record's identifier.
function isOpaqueIdentifier(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 256 &&
    value.trim() === value && !/[\u0000-\u001f\u007f-\u009f]/u.test(value);
}

function requireOptionalIdentifier(value: unknown): void {
  if (value !== undefined && !isOpaqueIdentifier(value)) {
    throw new Error("CRM write plan has an invalid identity field");
  }
}

function recordFields(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function requireRecordId(record: unknown): string {
  const id = recordFields(record)?.id;
  if (!isOpaqueIdentifier(id)) {
    throw new Error("CRM write plan received an invalid record ID");
  }
  return id;
}

function requireMatchingIdentity(
  lead: TwentyLeadContract,
  record: Record<string, unknown>,
  expectedId?: string
): string {
  const id = requireRecordId(record);
  const fields = recordFields(record.customFields);
  if (
    (expectedId !== undefined && id !== expectedId) ||
    (lead.source !== undefined && record.source !== lead.source) ||
    (lead.externalId !== undefined && fields?.externalId !== lead.externalId) ||
    (lead.customFields?.dedupeKey !== undefined &&
      fields?.dedupeKey !== lead.customFields.dedupeKey)
  ) {
    throw new Error("CRM write plan record identity conflict");
  }
  return id;
}

async function upsertLeadFromPlan(
  lead: TwentyLeadContract,
  client: CrmWritePlanClient
): Promise<CrmPlanLeadResult> {
  const dedupeKey = lead.customFields?.dedupeKey;
  requireOptionalIdentifier(lead.id);
  requireOptionalIdentifier(lead.source);
  requireOptionalIdentifier(lead.externalId);
  requireOptionalIdentifier(dedupeKey);
  if (lead.customFields?.externalId !== undefined &&
      lead.customFields.externalId !== lead.externalId) {
    throw new Error("CRM write plan has conflicting source identity");
  }

  let existing: Record<string, unknown> | undefined;
  if (lead.id !== undefined) {
    existing = await client.getContact(lead.id);
    if (!existing) {
      // An explicit target that disappeared must not become a create or a
      // fuzzy match of another record.
      throw new Error("CRM write plan target not found");
    }
  } else if (dedupeKey !== undefined) {
    // A contact similarity key alone is not a source event or record identity.
    // Both source and external ID must be independently supplied for matching.
    if (lead.source === undefined || lead.externalId === undefined) {
      throw new Error("CRM write plan source identity is required for dedupe");
    }
    existing = await findExistingLead(client, lead, dedupeKey);
  }

  const payload = toTwentyLeadPayload(lead);

  if (existing) {
    const existingId = requireMatchingIdentity(lead, existing, lead.id);
    const mergedPayload = mergeConsentData(payload, existing);
    const record = await client.updateContact(existingId, mergedPayload);
    // The mutation may already have taken effect. Do not associate any
    // dependent writes with an uncorrelated response or retry automatically.
    requireMatchingIdentity(lead, record, existingId);
    return { id: existingId, source: lead.id !== undefined ? "updated" : "matched", record };
  }

  const record = await client.createContact(payload);
  // A valid ID alone is not a complete receipt when source identity was supplied.
  const id = requireMatchingIdentity(lead, record);
  return { id, source: "created", record };
}

function mergeConsentData(
  payload: Record<string, unknown>,
  existing: Record<string, unknown>
): Record<string, unknown> {
  const existingCustomFields =
    (existing.customFields as Record<string, unknown>) ?? {};
  const payloadCustomFields =
    (payload.customFields as Record<string, unknown>) ?? {};

  // DNC is sticky if already true
  const existingDnc = Boolean(existingCustomFields.doNotContact);
  const plannedDnc = Boolean(payloadCustomFields.doNotContact);

  // Consent strength: DNC > OPTED_OUT > OPTED_IN > UNKNOWN
  const strength: Record<string, number> = {
    DO_NOT_CONTACT: 4,
    OPTED_OUT: 3,
    OPTED_IN: 2,
    UNKNOWN: 1,
  };

  const existingConsent = String(
    existingCustomFields.consentStatus ?? "UNKNOWN"
  );
  const plannedConsent = String(payloadCustomFields.consentStatus ?? "UNKNOWN");

  const finalDnc = existingDnc || plannedDnc;
  const finalConsent =
    (strength[plannedConsent] ?? 0) > (strength[existingConsent] ?? 0)
      ? plannedConsent
      : existingConsent;

  return {
    ...payload,
    customFields: {
      ...payloadCustomFields,
      doNotContact: finalDnc,
      consentStatus: finalConsent,
    },
  };
}

async function findExistingLead(
  client: CrmWritePlanClient,
  lead: TwentyLeadContract,
  dedupeKey: string
) {
  const matches = await client.searchContacts({
    filter: {
      customFields: { dedupeKey },
      email: lead.email,
      phone: lead.phone,
    },
    limit: 2,
  });

  if (!Array.isArray(matches) || matches.length > 1) {
    throw new Error("CRM write plan dedupe response is ambiguous");
  }
  if (matches.length === 0) return undefined;
  const match = recordFields(matches[0]);
  if (!match) throw new Error("CRM write plan dedupe response is invalid");
  return match;
}

function toTwentyLeadPayload(
  lead: TwentyLeadContract
): Record<string, unknown> {
  return {
    name: `${lead.firstName} ${lead.lastName}`.trim(),
    email: lead.email,
    phone: lead.phone,
    source: lead.source,
    customFields: {
      ...(lead.customFields ?? {}),
      externalId: lead.externalId,
      stage: lead.stage,
      consentStatus: lead.consentStatus,
      doNotContact: lead.doNotContact,
    },
  };
}

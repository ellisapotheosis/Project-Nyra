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

/**
 * Future adapter contract only. A caller must obtain this scope independently
 * of the write plan from an authenticated authority; its shape is not proof
 * of authority. No tracked TwentyCRMClient implements the scoped methods.
 */
export type CrmWritePlanScope = Readonly<{
  tenantId: string;
  ownerId: string;
  source: string;
  externalId: string;
  dedupeKey: string;
}>;

export type ScopedLeadLookup = Readonly<{
  scope: CrmWritePlanScope;
  expectedRecordId?: string;
  limit: 2;
}>;

export type ScopedLeadMatch = {
  scope: CrmWritePlanScope;
  revision: string;
  record: Record<string, unknown>;
};

export type ScopedLeadLookupResult = {
  status: "complete";
  scope: CrmWritePlanScope;
  matches: ScopedLeadMatch[];
};

export type ScopedLeadUpdate = Readonly<{
  scope: CrmWritePlanScope;
  recordId: string;
  expectedRevision: string;
  payload: Record<string, unknown>;
}>;

export type ScopedLeadUpdateReceipt = ScopedLeadMatch & {
  status: "committed";
  previousRevision: string;
};

export interface CrmWritePlanClient {
  // Historical generic methods are retained for interface compatibility, but
  // none is qualified for this executor's source/tenant identity contract.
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

  // A future independently reviewed implementation must enforce exact scope
  // on a complete bounded lookup, and the same identity + revision atomically
  // on update, with independently verified durable reconciliation/audit. Merely
  // implementing these signatures does not establish that.
  lookupScopedContacts?(lookup: ScopedLeadLookup): Promise<ScopedLeadLookupResult>;
  updateScopedContact?(update: ScopedLeadUpdate): Promise<ScopedLeadUpdateReceipt>;
}

export interface AuditSink {
  log(event: AuditLedgerContract): Promise<void>;
}

export class CrmMutationOutcomeUnknownError extends Error {
  readonly code = "CRM_MUTATION_OUTCOME_UNKNOWN";
  readonly retryable = false;
  constructor() {
    super("CRM mutation may have committed; reconcile its scoped receipt before any retry");
    this.name = "CrmMutationOutcomeUnknownError";
  }
}

// These are opaque contract identifiers, not tenant authorization. Do not
// normalize or coerce them into another record's identifier.
function isOpaqueIdentifier(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 256 &&
    value.trim() === value && !/[\u0000-\u001f\u007f-\u009f]/u.test(value);
}

function recordFields(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function snapshotScope(
  scope: CrmWritePlanScope | undefined,
  lead: TwentyLeadContract
): CrmWritePlanScope {
  if (!scope || !isOpaqueIdentifier(scope.tenantId) ||
      !isOpaqueIdentifier(scope.ownerId) || !isOpaqueIdentifier(scope.source) ||
      !isOpaqueIdentifier(scope.externalId) || !isOpaqueIdentifier(scope.dedupeKey) ||
      lead.source !== scope.source || lead.externalId !== scope.externalId ||
      lead.customFields?.dedupeKey !== scope.dedupeKey ||
      (lead.id !== undefined && !isOpaqueIdentifier(lead.id)) ||
      (lead.customFields?.externalId !== undefined &&
        lead.customFields.externalId !== scope.externalId)) {
    throw new Error("CRM write plan source/tenant scope is unqualified or conflicting");
  }
  return Object.freeze({
    tenantId: scope.tenantId,
    ownerId: scope.ownerId,
    source: scope.source,
    externalId: scope.externalId,
    dedupeKey: scope.dedupeKey,
  });
}

function sameScope(value: unknown, scope: CrmWritePlanScope): boolean {
  const actual = recordFields(value);
  return actual?.tenantId === scope.tenantId && actual.ownerId === scope.ownerId &&
    actual.source === scope.source && actual.externalId === scope.externalId &&
    actual.dedupeKey === scope.dedupeKey;
}

function matchIdentity(
  value: unknown,
  scope: CrmWritePlanScope,
  expectedRecordId?: string
): ScopedLeadMatch {
  const candidate = recordFields(value);
  const record = recordFields(candidate?.record);
  const fields = recordFields(record?.customFields);
  const id = record?.id;
  if (!sameScope(candidate?.scope, scope) || !isOpaqueIdentifier(candidate?.revision) ||
      !isOpaqueIdentifier(id) || (expectedRecordId !== undefined && id !== expectedRecordId) ||
      record?.source !== scope.source || fields?.externalId !== scope.externalId ||
      fields?.dedupeKey !== scope.dedupeKey) {
    throw new Error("CRM write plan record identity conflict");
  }
  // Check then snapshot the opaque revision and correlated record ID before
  // another await. Do not trust the legacy record shape or rawPayload.
  return { scope, revision: candidate.revision, record: record! };
}

function updatePayload(plan: CrmWritePlan): Record<string, unknown> {
  const lead = plan.lead;
  const fields = recordFields(lead.customFields);
  // The sole supported fixture operation is a contact detail update. There
  // is no qualified consent writer, dependent tool or scoped audit sink.
  if (plan.campaignEnrollment !== undefined ||
      !Array.isArray(plan.communicationLogs) || plan.communicationLogs.length !== 0 ||
      !Array.isArray(plan.quotes) || plan.quotes.length !== 0 ||
      !Array.isArray(plan.auditEvents) || plan.auditEvents.length !== 0 ||
      lead.consentStatus !== undefined || lead.doNotContact !== undefined ||
      lead.stage !== undefined ||
      !fields ||
      Object.keys(fields).some(key => key !== "dedupeKey" && key !== "externalId")) {
    throw new Error("CRM write plan includes unqualified dependent or protected writes");
  }
  if (typeof lead.firstName !== "string" || typeof lead.lastName !== "string" ||
      (lead.email !== undefined && typeof lead.email !== "string") ||
      (lead.phone !== undefined && typeof lead.phone !== "string")) {
    throw new Error("CRM write plan contact details are invalid");
  }
  const name = `${lead.firstName} ${lead.lastName}`.trim();
  if (!name || name.length > 256 || /[\u0000-\u001f\u007f-\u009f]/u.test(name) ||
      (lead.email !== undefined && (lead.email.length > 254 || /[\u0000-\u001f\u007f-\u009f]/u.test(lead.email))) ||
      (lead.phone !== undefined && (lead.phone.length > 64 || /[\u0000-\u001f\u007f-\u009f]/u.test(lead.phone)))) {
    throw new Error("CRM write plan contact details are invalid");
  }
  // Do not rewrite source identity, arbitrary custom fields, stage or consent.
  return {
    name,
    ...(lead.email !== undefined ? { email: lead.email } : {}),
    ...(lead.phone !== undefined ? { phone: lead.phone } : {}),
  };
}

export async function executeCrmWritePlan(
  plan: CrmWritePlan,
  client: CrmWritePlanClient,
  _auditSink: AuditSink,
  verifiedScope?: CrmWritePlanScope
): Promise<CrmWritePlanResult> {
  // No live caller or qualified scoped adapter exists. The older generic
  // TwentyCRMClient silently returns [] for filtered searches and cannot be
  // used as a source identity lookup or inferred tenant authority.
  const scope = snapshotScope(verifiedScope, plan.lead);
  const lookup = client.lookupScopedContacts;
  const update = client.updateScopedContact;
  if (typeof lookup !== "function" || typeof update !== "function") {
    throw new Error("CRM write plan scoped adapter unavailable");
  }
  const payload = updatePayload(plan);
  const expectedRecordId = plan.lead.id;
  let response: ScopedLeadLookupResult;
  try {
    response = await lookup.call(client, { scope, expectedRecordId, limit: 2 });
  } catch {
    throw new Error("CRM write plan scoped lookup unavailable");
  }
  if (response?.status !== "complete" || !sameScope(response.scope, scope) ||
      !Array.isArray(response.matches) || response.matches.length !== 1) {
    // Absence or ambiguity is not permission to create. No durable uniqueness
    // or source/tenant-bound create contract exists in this repository.
    throw new Error("CRM write plan source match unavailable or ambiguous; creation disabled");
  }
  const matched = matchIdentity(response.matches[0], scope, expectedRecordId);
  const recordId = matched.record.id;
  if (!isOpaqueIdentifier(recordId)) {
    throw new Error("CRM write plan record identity conflict");
  }
  // An issued mutation is conservatively unknown on any error or uncorrelated
  // receipt. Neither a transport error nor a partial result proves no commit.
  try {
    const receipt = await update.call(client, {
      scope, recordId, expectedRevision: matched.revision, payload,
    });
    if (receipt?.status !== "committed" || receipt.previousRevision !== matched.revision) {
      throw new Error("CRM write plan conditional receipt conflict");
    }
    const committed = matchIdentity(receipt, scope, recordId);
    if (committed.revision === matched.revision) {
      throw new Error("CRM write plan revision did not advance");
    }
    return {
      // Return only the confirmed identity, not the adapter's raw customer payload.
      lead: {
        id: recordId,
        source: expectedRecordId !== undefined ? "updated" : "matched",
        record: { id: recordId, source: scope.source,
          customFields: { externalId: scope.externalId, dedupeKey: scope.dedupeKey } },
      },
      communications: [],
      quotes: [],
      auditEvents: [],
    };
  } catch {
    throw new CrmMutationOutcomeUnknownError();
  }
}

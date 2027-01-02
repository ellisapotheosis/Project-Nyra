import type {
  Channel,
  ComplianceDecision,
  Lead,
  QuietHoursPolicy,
} from "@nyra/domain-models";
import {
  isStopRequest,
  isUnsubscribeRequest,
  isWithinQuietHours,
} from "@nyra/domain-models";

export interface CompliancePreflightInput {
  lead: Lead;
  channel: Channel;
  now: Date;
  quietHoursPolicy?: QuietHoursPolicy;
  transactional?: boolean;
}

export interface InboundComplianceInput {
  leadId: string;
  channel: Channel;
  body: string;
  receivedAt: string;
}

function decision(
  allowed: boolean,
  reason: ComplianceDecision["reason"],
  channel: Channel,
  decidedAt: Date
): ComplianceDecision {
  return {
    allowed,
    reason,
    channel,
    decidedAt: decidedAt.toISOString(),
    policyVersion: "v1",
  };
}

export function preflightOutbound(
  input: CompliancePreflightInput
): ComplianceDecision {
  const { lead, channel, now, quietHoursPolicy, transactional = false } = input;

  // The domain Lead type does not carry a qualified current channel-consent
  // projection. Treat legacy/CRM field observations only as untrusted claims.
  const fields = lead as Lead & {
    optedOut?: unknown;
    status?: unknown;
    dncDate?: unknown;
    dncReason?: unknown;
    consentSms?: unknown;
    consentEmail?: unknown;
    consentCall?: unknown;
    consentVoice?: unknown;
  };

  if (lead.doNotContact || lead.stage === "DO_NOT_CONTACT" ||
      lead.consentStatus === "DO_NOT_CONTACT" || fields.status === "DNC" ||
      fields.dncDate != null || fields.dncReason != null) {
    return decision(false, "DO_NOT_CONTACT", channel, now);
  }
  if (lead.consentStatus === "OPTED_OUT" ||
      (fields.optedOut !== undefined && fields.optedOut !== false)) {
    return decision(false, "OPTED_OUT", channel, now);
  }

  if (channel !== "SMS" && channel !== "EMAIL" && channel !== "GMAIL" &&
      channel !== "CALL" && channel !== "VOICEMAIL") {
    return decision(false, "PROVIDER_POLICY_BLOCK", channel, now);
  }

  const channelClaims = channel === "EMAIL" || channel === "GMAIL"
    ? [fields.consentEmail]
    : channel === "SMS"
      ? [fields.consentSms]
      : [fields.consentCall, fields.consentVoice].filter(value => value !== undefined);

  if (channelClaims.some(value => value === "DO_NOT_CONTACT")) {
    return decision(false, "DO_NOT_CONTACT", channel, now);
  }
  if (channelClaims.some(value => value === "OPTED_OUT")) {
    return decision(false, "OPTED_OUT", channel, now);
  }
  // Booleans (including true), missing/unknown values and conflicting legacy
  // versus tracked channel fields cannot satisfy current authoritative consent.
  if (lead.consentStatus !== "OPTED_IN" || channelClaims.length === 0 ||
      !channelClaims.every(value => value === "OPTED_IN")) {
    return decision(false, "MISSING_CONSENT", channel, now);
  }

  // 3. Check Destination Presence
  if (
    (channel === "SMS" || channel === "CALL" || channel === "VOICEMAIL") &&
    !lead.phone
  ) {
    return decision(false, "MISSING_DESTINATION", channel, now);
  }

  if ((channel === "EMAIL" || channel === "GMAIL") && !lead.email) {
    return decision(false, "MISSING_DESTINATION", channel, now);
  }

  // 4. Check Quiet Hours
  // Fixed logic: Only allow if BOTH the input is transactional AND the policy explicitly allows transactional during quiet hours.
  if (quietHoursPolicy && isWithinQuietHours(now, quietHoursPolicy)) {
    const isAllowedTransactional =
      transactional && quietHoursPolicy.allowTransactional;
    if (!isAllowedTransactional) {
      return decision(false, "QUIET_HOURS", channel, now);
    }
  }

  // Exact affirmative strings are planning inputs only. No authenticated
  // tenant/current-consent/approval binding is qualified in this dormant path.
  return decision(false, "REQUIRES_APPROVAL", channel, now);
}

export function classifyInboundCompliance(input: InboundComplianceInput) {
  const stopDetected = isStopRequest(input.body);
  const unsubscribeDetected = isUnsubscribeRequest(input.body);
  const eventType = stopDetected
    ? "STOP_DETECTED"
    : unsubscribeDetected
      ? "UNSUBSCRIBE_DETECTED"
      : undefined;

  return {
    stopDetected,
    unsubscribeDetected,
    event: eventType
      ? {
          subjectId: input.leadId,
          subjectType: "LEAD" as const,
          eventType,
          channel: input.channel,
          metadata: {
            createdAt: input.receivedAt,
            source: "communication-service",
          },
        }
      : undefined,
  };
}

import 'server-only';

import { createHash } from 'node:crypto';

import {
  SUPPORT_TOOL_MAX_ROWS,
  type SupportToolFindings,
  type SupportToolRow,
  type SupportToolScalar,
} from './types';

/**
 * A charge the model can name without ever seeing the provider's id: a one-way
 * digest of the conversation and the charge, so the same charge has the same
 * ref throughout one conversation and a different one in any other. A propose
 * tool resolves it by listing the owner's own charges again and matching, so a
 * ref from another conversation or another account matches nothing.
 */
export function chargeRefOf(conversationId: string, chargeId: string): string {
  const digest = createHash('sha256')
    .update(`support-charge-ref:${conversationId}:${chargeId}`, 'utf8')
    .digest('hex');
  return `charge_${digest.slice(0, 12)}`;
}

export const CHARGE_REF_PATTERN = /^charge_[0-9a-f]{12}$/;

/**
 * Stripe asks merchants not to tell a customer that a card was declined as lost,
 * stolen, fraudulent or blocked by the merchant; those reasons are reported as a
 * generic decline (Stripe docs, "Declines: decline codes"). They are fraud
 * signals, so the assistant never sees them.
 */
const FRAUD_DECLINE_CODES: ReadonlySet<string> = new Set([
  'fraudulent',
  'lost_card',
  'stolen_card',
  'pickup_card',
  'restricted_card',
  'merchant_blacklist',
  'security_violation',
]);

export function customerSafeDeclineCode(code: string | null): string | null {
  if (!code) return null;
  return FRAUD_DECLINE_CODES.has(code) ? 'generic_decline' : code;
}

/** Provider ids, email addresses and card-number-shaped digit runs. */
const UNSAFE_PATTERNS: readonly RegExp[] = [
  // A provider object id: a short lowercase prefix (acct_, ba_, ch_, cus_, po_, sub_sched_,
  // and every other Stripe object) and a long random tail, nearly always with digits. A
  // status word such as in_review or card_declined has a short, digit-free tail.
  /\b[a-z]{2,10}(?:_[a-z]{2,10})?_(?:(?=[A-Za-z]*\d)[A-Za-z0-9]{10,}|[A-Za-z]{14,})\b/,
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/,
  /\b(?:\d[ -]?){13,19}\b/,
  /\bmobile_iap:[a-z]+:[A-Za-z0-9._-]+/,
];

/** This module's own charge refs look like provider ids to the generic pattern; they are not. */
const OWN_CHARGE_REFS = /\bcharge_[0-9a-f]{12}\b/g;

function isUnsafeString(value: string): boolean {
  const withoutOwnRefs = value.replace(OWN_CHARGE_REFS, '');
  return UNSAFE_PATTERNS.some((pattern) => pattern.test(withoutOwnRefs));
}

function safeScalar(value: SupportToolScalar): SupportToolScalar {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return isUnsafeString(value) ? '[redacted]' : value.slice(0, 500);
  return value;
}

function safeRow(row: SupportToolRow): SupportToolRow {
  const out: Record<string, SupportToolScalar> = {};
  for (const [key, value] of Object.entries(row)) out[key] = safeScalar(value);
  return out;
}

/**
 * The last guard before findings reach the model or the record: every string
 * that looks like a provider id, an email address or a card number is replaced,
 * lists are cut to the row cap, and nothing but flat values passes. Tools build
 * their findings without those values in the first place; this catches a tool
 * that slipped.
 */
export function redactFindings(findings: SupportToolFindings): SupportToolFindings {
  const out: Record<string, SupportToolScalar | readonly SupportToolRow[]> = {};
  for (const [key, value] of Object.entries(findings)) {
    if (Array.isArray(value)) {
      out[key] = (value as readonly SupportToolRow[])
        .slice(0, SUPPORT_TOOL_MAX_ROWS)
        .filter((row) => row !== null && typeof row === 'object' && !Array.isArray(row))
        .map(safeRow);
    } else if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) {
      out[key] = safeScalar(value as SupportToolScalar);
    }
  }
  return out;
}

export function redactSummary(summary: string): string {
  const trimmed = summary.trim().slice(0, 2_000) || 'No result.';
  return isUnsafeString(trimmed)
    ? trimmed.replace(new RegExp(UNSAFE_PATTERNS.map((p) => p.source).join('|'), 'g'), '[redacted]')
    : trimmed;
}

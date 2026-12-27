import 'server-only';

import type { AuditEventDetail } from '@/lib/security-audit';
import { getIdentityProvider } from '@/lib/server/identity';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  handleIdentitySecurityEvent,
  readLatestCompromiseOpenedAt,
  type IdentitySecurityEventKey,
} from '@/lib/services/identity-events';

export interface TwoFactorSecurityEvent {
  userId: string;
  identitySubject?: string;
  event: IdentitySecurityEventKey;
  noticeRef?: string | null;
  request?: Request;
  organizationId?: string | null;
  detail?: AuditEventDetail;
}

const EMAIL_CHANGE_HOLD_MS = 24 * 60 * 60 * 1000;

/**
 * After a possible takeover the address on the account is how its owner gets
 * back in, so it cannot be changed for a day: signing in again from the same
 * place raises no new signal and would let the second attempt through. Closing the
 * takeover response does not shorten the wait, because whoever is signed in can close it.
 */
export async function emailChangeHeldUntil(userId: string): Promise<Date | null> {
  const openedAt = await readLatestCompromiseOpenedAt(getNeonDb(), userId);
  if (!openedAt) return null;
  const until = new Date(openedAt.getTime() + EMAIL_CHANGE_HOLD_MS);
  return until.getTime() > Date.now() ? until : null;
}

/**
 * Announces a change to how an account proves it is itself. The owner
 * connection is needed for the notification and risk rows, and lives here so
 * the routes that hold the second factor never reach for it themselves. A caller
 * that announces before it applies the change must stop when `response` is set.
 */
export async function announceTwoFactorChange(
  event: TwoFactorSecurityEvent,
): ReturnType<typeof handleIdentitySecurityEvent> {
  return handleIdentitySecurityEvent(getNeonDb(), getIdentityProvider(), {
    userId: event.userId,
    ...(event.identitySubject !== undefined ? { identitySubject: event.identitySubject } : {}),
    event: event.event,
    ...(event.noticeRef ? { noticeRef: event.noticeRef } : {}),
    ...(event.request ? { request: event.request } : {}),
    organizationId: event.organizationId ?? null,
    ...(event.detail ? { detail: event.detail } : {}),
  });
}

import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { roleHasCapability } from '@/features/admin/lib/staff-capabilities';
import { getConversationById, getOwnedConversation } from '@/lib/support/conversation/store';
import { SupportToolRefusal, type SupportToolSubject, type SupportToolViewer } from './types';

/** Case reasons whose customer has not proven they own the account the case is about. */
const IDENTITY_UNPROVEN_REASONS: ReadonlySet<string> = new Set(['recovery', 'appeal']);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The capability a specialist needs to read a conversation's account (D-2026-12-13-07). */
export const STAFF_TOOL_CAPABILITY = 'tickets.manage' as const;

export function staffMayUseTools(viewer: Extract<SupportToolViewer, { kind: 'staff' }>): boolean {
  return (
    viewer.staff.kind === 'platform_admin' ||
    roleHasCapability(viewer.staff.role, STAFF_TOOL_CAPABILITY)
  );
}

/**
 * The conversation and whose account it is, read from the row and checked
 * against the caller. A customer must own the conversation (the same owner
 * predicate the conversation routes use); a specialist must hold the support
 * capability. Anything else is "not found", so a guessed id reveals nothing.
 */
export async function resolveToolSubject(
  db: DatabaseAdapter,
  conversationId: string,
  viewer: SupportToolViewer,
): Promise<SupportToolSubject> {
  if (!UUID.test(conversationId)) {
    throw new SupportToolRefusal('conversation_not_found', 'That conversation was not found.');
  }
  if (viewer.kind === 'staff' && !staffMayUseTools(viewer)) {
    throw new SupportToolRefusal('conversation_not_found', 'That conversation was not found.');
  }
  if (viewer.kind === 'customer') {
    // The conversation service's own owner predicate (owner_session_key is the
    // account id once signed in, or the anonymous cookie value before).
    const row = viewer.sessionKey
      ? await getOwnedConversation(db, viewer.sessionKey, conversationId)
      : null;
    // A conversation that belongs to an account is that account's alone: a browser
    // cookie that once held it (a shared browser, a switched account) proves nothing.
    if (!row || (row.owner_user_id !== null && row.owner_user_id !== viewer.userId)) {
      throw new SupportToolRefusal('conversation_not_found', 'That conversation was not found.');
    }
    // An account recovery or a suspension appeal is about an identity the conversation
    // has not proven, so the assistant reads and offers nothing there; a person handles it.
    if (row.ticket_id) {
      const [ticket] = await db.query<{ escalation_reason: string | null }>(
        'select escalation_reason from public.support_tickets where id = $1',
        [row.ticket_id],
      );
      if (ticket && IDENTITY_UNPROVEN_REASONS.has(ticket.escalation_reason ?? '')) {
        throw new SupportToolRefusal(
          'identity_not_verified',
          'This conversation is an account recovery or appeal, so only a person can look into the account.',
        );
      }
    }
    // A signed-out conversation reads no account until its signed-in owner asks.
    const accountUserId =
      viewer.userId !== null &&
      (row.owner_user_id === viewer.userId || row.owner_session_key === viewer.userId)
        ? viewer.userId
        : null;
    return { conversationId: row.id, ticketId: row.ticket_id, accountUserId };
  }
  const row = await getConversationById(db, conversationId);
  if (!row) {
    throw new SupportToolRefusal('conversation_not_found', 'That conversation was not found.');
  }
  return { conversationId: row.id, ticketId: row.ticket_id, accountUserId: row.owner_user_id };
}

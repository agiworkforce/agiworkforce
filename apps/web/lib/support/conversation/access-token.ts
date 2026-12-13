import 'server-only';

import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

import { readEmailLinkToken, signEmailLinkToken } from '@/lib/services/signed-email-link';

import { SUPPORT_ACCESS_LINK_DAYS } from './config';
import type { Tx } from './store';

/**
 * A signed, expiring link to one support conversation, for the email that tells
 * a signed-out customer a specialist replied. It grants reading the thread and
 * sending a message in that conversation only: never the list, an escalation,
 * a close, feedback, a contact change or an action. It is bound to a digest of
 * the owner key and of the contact address, and to the conversation's access
 * epoch, so a claim, a contact change, a finished case or a completed recovery
 * revokes every earlier link (bumpConversationAccessEpoch). Using it never
 * changes who owns the conversation.
 */

const PURPOSE = 'support-conversation-access';
/** Cases raised by someone who cannot sign in to the account they concern. */
const LOCKED_OUT_CASES: ReadonlySet<string> = new Set(['recovery', 'appeal']);
const FINISHED_CASE: ReadonlySet<string> = new Set(['resolved', 'closed']);
const DAY_SECONDS = 24 * 60 * 60;

const AccessTokenSchema = z
  .object({
    purpose: z.literal(PURPOSE),
    conversationId: z.string().uuid(),
    owner: z.string().regex(/^[0-9a-f]{32}$/),
    contact: z.string().regex(/^[0-9a-f]{32}$/),
    epoch: z.number().int().min(0),
    expiresAt: z.number().int().positive(),
  })
  .strict();

function digest(kind: 'owner' | 'contact', value: string): string {
  return createHash('sha256')
    .update(`${PURPOSE}\0${kind}\0${value}`, 'utf8')
    .digest('hex')
    .slice(0, 32);
}

function contactDigest(contactEmail: string | null): string {
  return digest('contact', (contactEmail ?? '').trim().toLowerCase());
}

function sameDigest(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Null when the signing secret is not configured (the caller then sends the
 * reference only), when the conversation's case is resolved or closed (the
 * finish revoked every earlier link, and a link minted now would outlive it into
 * a reopen; a reopen bumps the epoch again), and for a conversation an account
 * owns: that customer signs in. The one exception is a recovery or appeal case, whose requester cannot
 * sign in; a request through such a link never starts the assistant
 * (requestStartsAssistant), so nobody reaches the account's tools with it.
 */
export async function mintConversationAccessToken(
  db: Tx,
  conversationId: string,
  nowMs = Date.now(),
): Promise<string | null> {
  const rows = await db.query<{
    owner_session_key: string;
    owner_user_id: string | null;
    contact_email: string | null;
    access_epoch: number;
    escalation_reason: string | null;
    case_status: string | null;
  }>(
    `select s.owner_session_key, s.owner_user_id, s.contact_email, s.access_epoch,
            t.escalation_reason, t.status as case_status
       from public.support_handoff_sessions s
       left join public.support_tickets t on t.handoff_session_id = s.id
      where s.id = $1`,
    [conversationId],
  );
  const row = rows[0];
  if (!row) return null;
  if (FINISHED_CASE.has(row.case_status ?? '')) return null;
  if (row.owner_user_id && !LOCKED_OUT_CASES.has(row.escalation_reason ?? '')) return null;
  const owner = row.owner_session_key;
  return signEmailLinkToken(
    PURPOSE,
    AccessTokenSchema.parse({
      purpose: PURPOSE,
      conversationId,
      owner: digest('owner', owner),
      contact: contactDigest(row.contact_email),
      epoch: Number(row.access_epoch),
      expiresAt: Math.floor(nowMs / 1000) + SUPPORT_ACCESS_LINK_DAYS * DAY_SECONDS,
    }),
  );
}

/**
 * The owner key the token stands for, when it is a valid, unexpired token for
 * this conversation and the conversation still has the owner it was minted for.
 */
export async function ownerKeyFromAccessToken(
  db: Tx,
  conversationId: string,
  token: string | null,
  nowMs = Date.now(),
): Promise<string | null> {
  if (!token) return null;
  const parsed = readEmailLinkToken(PURPOSE, token, AccessTokenSchema);
  if (!parsed || parsed.conversationId !== conversationId || parsed.expiresAt * 1000 <= nowMs) {
    return null;
  }
  const rows = await db.query<{
    owner_session_key: string;
    contact_email: string | null;
    access_epoch: number;
  }>(
    `select owner_session_key, contact_email, access_epoch
       from public.support_handoff_sessions where id = $1`,
    [conversationId],
  );
  const row = rows[0];
  if (!row || Number(row.access_epoch) !== parsed.epoch) return null;
  const sameOwner = sameDigest(digest('owner', row.owner_session_key), parsed.owner);
  const sameContact = sameDigest(contactDigest(row.contact_email), parsed.contact);
  return sameOwner && sameContact ? row.owner_session_key : null;
}

/**
 * Revokes every access link minted for the conversation so far. Call it in the
 * transaction that resolves, closes or reopens the case, completes a recovery,
 * changes the contact address or claims the conversation.
 */
export async function bumpConversationAccessEpoch(db: Tx, conversationId: string): Promise<void> {
  await db.query(
    `update public.support_handoff_sessions
        set access_epoch = access_epoch + 1, updated_at = now()
      where id = $1`,
    [conversationId],
  );
}

/**
 * Whether a customer message may start the assistant. Through an emailed link
 * the sender is proven to hold the link, not to be the account, so on a
 * conversation an account owns the assistant (which acts with that account's
 * tools) is never started; a specialist answers.
 */
export function requestStartsAssistant(input: {
  viaAccessLink: boolean;
  ownerUserId: string | null;
}): boolean {
  return !(input.viaAccessLink && input.ownerUserId !== null);
}

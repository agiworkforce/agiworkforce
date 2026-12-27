import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  SUPPORT_CONVERSATION_ACCESS_PARAM,
  type SupportCaseCategory,
  type SupportWaitingOn,
  type TicketPriority,
} from '@agiworkforce/cloud-contracts/support';

import { logger } from '@/lib/logger';
import { mintConversationAccessToken } from '@/lib/support/conversation';
import { SITE_URL } from '@/lib/seo/site';
import { getHandoffConfig } from '@/lib/support/handoff/config';
import { sendSupportEmail } from '@/lib/support/handoff/resend-client';
import { UNPROVEN_REQUESTER_REASONS } from '@/lib/support/tickets/case-words';

import { buildCustomerEmail, buildStaffAlertEmail } from './content';
import { isStaffNotificationEvent, isSupportNotificationEvent, NOT_WAITING } from './outbox';
import { resolveCustomerEmail, supportEmailDeliverable } from './recipient';

/**
 * Sends what the outbox holds. Each row is claimed with `for update skip locked`, so
 * the request that queued it and the cron sweep never send the same row twice, and
 * the provider idempotency key is the dedupe key, so a send retried after a lost
 * response is one email.
 *
 * Outcomes: `sent`; `blocked` when this deployment cannot send email (no provider
 * key, or a preview deployment without the opt-in), which is never reported as
 * delivered and is sent once it can, up to BLOCKED_SEND_DAYS later; `suppressed` when
 * there is nobody to send to or nothing left to say; `failed` after a refusal, retried
 * after a growing wait up to MAX_ATTEMPTS.
 */

export const MAX_ATTEMPTS = 5;
/** Wait before each retry: 1, 4, 16 and 64 minutes, so an outage does not use every attempt. */
const RETRY_BASE_MINUTES = 1;
const RETRY_FACTOR = 4;
/** A notification held back longer than this describes a case that has moved on. */
export const BLOCKED_SEND_DAYS = 7;
export const DESK_PATH = '/admin/support';
export const MESSENGER_PATH = '/support';

const FINISHED_CASE: ReadonlySet<string> = new Set(['resolved', 'closed']);

type Db = Pick<DatabaseAdapter, 'query' | 'transaction'>;

interface OutboxRow {
  id: string;
  session_id: string;
  ticket_id: string | null;
  event_type: string;
  dedupe_key: string;
  attempts: number;
  reference_id: string;
  owner_user_id: string | null;
  category: SupportCaseCategory | null;
  priority: TicketPriority | null;
  escalation_reason: string | null;
  ticket_status: string | null;
  waiting_on: SupportWaitingOn | null;
}

export function deskCaseUrl(ticketId: string): string {
  return `${SITE_URL}${DESK_PATH}?case=${encodeURIComponent(ticketId)}`;
}

/**
 * The messenger opens this conversation: for its signed-in owner after sign-in, and
 * for a signed-out visitor through an access token bound to the one conversation.
 */
export function customerConversationUrl(
  conversationId: string,
  accessToken?: string | null,
): string {
  const url = `${SITE_URL}${MESSENGER_PATH}?${new URLSearchParams({ conversation: conversationId })}`;
  // The token rides in the fragment, which browsers never send to a server or put in a
  // Referer, so it does not reach logs, proxies or the next site.
  return accessToken
    ? `${url}#${new URLSearchParams({ [SUPPORT_CONVERSATION_ACCESS_PARAM]: accessToken })}`
    : url;
}

/**
 * Which link an email to the customer carries. A locked-out or suspended customer
 * (recovery, appeal) or a signed-out visitor gets an access link bound to the one
 * conversation, but only while the case is open: a resolution email, or any email on a
 * finished case, mints nothing, so resolving never re-arms access. Then only a
 * signed-in owner gets a link at all.
 */
export function conversationLinkKind(
  row: Pick<OutboxRow, 'owner_user_id' | 'escalation_reason' | 'event_type' | 'ticket_status'>,
): 'signed_in' | 'access_link' | 'none' {
  const finished =
    row.event_type === 'case_resolved' ||
    row.ticket_status === 'resolved' ||
    row.ticket_status === 'closed';
  if (finished) return row.owner_user_id !== null ? 'signed_in' : 'none';
  if (row.owner_user_id !== null && !UNPROVEN_REQUESTER_REASONS.has(row.escalation_reason ?? '')) {
    return 'signed_in';
  }
  return 'access_link';
}

async function conversationLink(
  db: Pick<DatabaseAdapter, 'query'>,
  row: OutboxRow,
): Promise<string | null> {
  const kind = conversationLinkKind(row);
  if (kind === 'signed_in') return customerConversationUrl(row.session_id);
  if (kind === 'none') return null;
  const token = await mintConversationAccessToken(db, row.session_id);
  return token ? customerConversationUrl(row.session_id, token) : null;
}

async function settle(
  db: Pick<DatabaseAdapter, 'query'>,
  id: string,
  outcome:
    | { status: 'sent'; providerMessageId: string | null }
    | { status: 'blocked' | 'suppressed' | 'failed'; error: string },
): Promise<void> {
  if (outcome.status === 'sent') {
    await db.query(
      `update public.support_notifications
          set status = 'sent', sent_at = now(), provider_message_id = $2, error = null
        where id = $1`,
      [id, outcome.providerMessageId],
    );
    return;
  }
  await db.query(`update public.support_notifications set status = $2, error = $3 where id = $1`, [
    id,
    outcome.status,
    outcome.error.slice(0, 500),
  ]);
}

async function deliverOne(db: Pick<DatabaseAdapter, 'query'>, row: OutboxRow): Promise<string> {
  if (!isSupportNotificationEvent(row.event_type)) {
    await settle(db, row.id, { status: 'suppressed', error: 'unknown_event_type' });
    return 'suppressed';
  }
  if (!supportEmailDeliverable()) {
    await settle(db, row.id, { status: 'blocked', error: 'email_not_configured' });
    return 'blocked';
  }

  let to: string | null;
  let content: { subject: string; text: string; html: string };
  if (isStaffNotificationEvent(row.event_type)) {
    if (!row.ticket_id || !row.category || !row.priority) {
      await settle(db, row.id, { status: 'suppressed', error: 'no_case' });
      return 'suppressed';
    }
    // Every staff alert says a case waits for support. A late one may find it finished,
    // answered or handed back to the assistant.
    if (FINISHED_CASE.has(row.ticket_status ?? '')) {
      await settle(db, row.id, { status: 'suppressed', error: 'case_finished' });
      return 'suppressed';
    }
    if (row.waiting_on !== 'support') {
      await settle(db, row.id, { status: 'suppressed', error: NOT_WAITING });
      return 'suppressed';
    }
    to = getHandoffConfig().fallbackEmail;
    content = buildStaffAlertEmail({
      event: row.event_type,
      reference: row.reference_id,
      category: row.category,
      priority: row.priority,
      deskUrl: deskCaseUrl(row.ticket_id),
      unprovenRequester:
        row.owner_user_id === null || UNPROVEN_REQUESTER_REASONS.has(row.escalation_reason ?? ''),
    });
  } else {
    to = await resolveCustomerEmail(db, row.session_id);
    if (!to) {
      await settle(db, row.id, { status: 'suppressed', error: 'no_recipient' });
      return 'suppressed';
    }
    // Every customer notification today reports on a case the customer opened, so it
    // is sent whatever the marketing preference says; the state is kept for audit.
    await db.query(
      `update public.support_notifications
          set recipient_preference = coalesce(
                (select case when p.unsubscribed_at is null then 'subscribed' else 'unsubscribed' end
                   from public.email_preferences p
                  where lower(p.email) = lower($2)
                  limit 1),
                'no_record')
        where id = $1`,
      [row.id, to],
    );
    content = buildCustomerEmail({
      event: row.event_type,
      reference: row.reference_id,
      conversationUrl: await conversationLink(db, row),
    });
  }

  const result = await sendSupportEmail({
    to,
    ...content,
    idempotencyKey: `support-notification-${row.dedupe_key}`,
    userId: isStaffNotificationEvent(row.event_type) ? null : row.owner_user_id,
  });
  if (result.delivered) {
    await settle(db, row.id, { status: 'sent', providerMessageId: result.providerMessageId });
    return 'sent';
  }
  if (result.reason === 'not_configured') {
    await settle(db, row.id, { status: 'blocked', error: 'email_not_configured' });
    return 'blocked';
  }
  if (result.reason === 'invalid_recipient') {
    await settle(db, row.id, { status: 'suppressed', error: 'invalid_recipient' });
    return 'suppressed';
  }
  await settle(db, row.id, { status: 'failed', error: `${result.reason}: ${result.detail}` });
  return 'failed';
}

export interface DispatchSummary {
  sent: number;
  blocked: number;
  suppressed: number;
  failed: number;
}

/**
 * Delivers pending rows, failed ones whose wait has passed, and, once this deployment can
 * send, the ones it held back. Oldest first, each row at most once a call. `ids` narrows it
 * to the rows a request just queued.
 */
export async function dispatchSupportNotifications(
  db: Db,
  options: { limit?: number; ids?: readonly string[] } = {},
): Promise<DispatchSummary> {
  const summary: DispatchSummary = { sent: 0, blocked: 0, suppressed: 0, failed: 0 };
  const limit = Math.max(1, Math.min(options.limit ?? 25, 100));
  const canSend = supportEmailDeliverable();
  const tried: string[] = [];
  for (let index = 0; index < limit; index += 1) {
    const outcome = await db.transaction(async (tx) => {
      const claimed = await tx.query<OutboxRow>(
        `with next as (
           select n.id from public.support_notifications n
            where ((n.status = 'pending' and n.attempts < $1)
                   or (n.status = 'failed' and n.attempts < $1
                       and n.updated_at <= now() - make_interval(
                             mins => ($4::float8 * power($5::float8, greatest(n.attempts - 1, 0)))::integer))
                   or ($6::boolean and n.status = 'blocked'
                       and n.created_at > now() - make_interval(days => $7)))
              and ($2::uuid[] is null or n.id = any($2::uuid[]))
              and n.id <> all($3::uuid[])
            order by n.created_at asc
            limit 1
            for update skip locked)
         update public.support_notifications n
            set attempts = case when n.status = 'blocked' then 1 else n.attempts + 1 end
           from next
          where n.id = next.id
         returning n.id, n.session_id, n.ticket_id, n.event_type, n.dedupe_key, n.attempts,
                   (select s.reference_id from public.support_handoff_sessions s where s.id = n.session_id) as reference_id,
                   (select s.owner_user_id from public.support_handoff_sessions s where s.id = n.session_id) as owner_user_id,
                   (select t.category from public.support_tickets t where t.id = n.ticket_id) as category,
                   (select t.priority from public.support_tickets t where t.id = n.ticket_id) as priority,
                   (select t.escalation_reason from public.support_tickets t where t.id = n.ticket_id) as escalation_reason,
                   (select t.status from public.support_tickets t where t.id = n.ticket_id) as ticket_status,
                   (select t.waiting_on from public.support_tickets t where t.id = n.ticket_id) as waiting_on`,
        [
          MAX_ATTEMPTS,
          options.ids && options.ids.length > 0 ? [...options.ids] : null,
          tried,
          RETRY_BASE_MINUTES,
          RETRY_FACTOR,
          canSend,
          BLOCKED_SEND_DAYS,
        ],
      );
      const row = claimed[0];
      if (!row) return null;
      tried.push(row.id);
      try {
        return await deliverOne(tx, row);
      } catch (error) {
        logger.error({ error, notificationId: row.id }, '[support-notify] delivery threw');
        await settle(tx, row.id, { status: 'failed', error: 'delivery_error' });
        return 'failed';
      }
    });
    if (outcome === null) break;
    summary[outcome as keyof DispatchSummary] += 1;
  }
  if (summary.sent + summary.blocked + summary.suppressed + summary.failed > 0) {
    logger.info(summary, '[support-notify] outbox dispatched');
  }
  return summary;
}

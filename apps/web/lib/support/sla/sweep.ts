import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { lockConversation } from '@/lib/support/conversation';
import { queueSupportNotification } from '@/lib/support/notifications/outbox';

/**
 * Records each response deadline that passed with support still owing the customer a
 * reply: one `sla_breached` case event per deadline (the metrics count them) and one
 * overdue alert to the support inbox. The desk's overdue view does not depend on this
 * sweep; it reads the deadline directly, so a case is shown overdue the moment it is.
 *
 * One case per transaction, locking the conversation before the case as every other
 * writer does, so the sweep never deadlocks against a customer sending a message.
 */

const MISSED = `t.status in ('open', 'in_progress', 'awaiting_customer')
  and t.waiting_on = 'support'
  and t.response_due_at is not null
  and t.response_due_at < now()
  and t.handoff_session_id is not null
  and not exists (
    select 1 from public.support_ticket_events e
     where e.ticket_id = t.id and e.event_type = 'sla_breached'
       and e.detail ->> 'dueAt' = to_char(t.response_due_at at time zone 'UTC',
                                          'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))`;

export async function recordMissedDeadlines(
  db: Pick<DatabaseAdapter, 'query' | 'transaction'>,
  options: { limit?: number } = {},
): Promise<{ breached: number }> {
  const limit = Math.max(1, Math.min(options.limit ?? 100, 500));
  const candidates = await db.query<{ id: string; handoff_session_id: string }>(
    `select t.id, t.handoff_session_id from public.support_tickets t
      where ${MISSED}
      order by t.response_due_at asc
      limit $1`,
    [limit],
  );
  let breached = 0;
  for (const candidate of candidates) {
    const recorded = await db.transaction(async (tx) => {
      await lockConversation(tx, candidate.handoff_session_id);
      const rows = await tx.query<{ due: string }>(
        `select t.response_due_at as due from public.support_tickets t
          where t.id = $1 and ${MISSED}
          for update of t`,
        [candidate.id],
      );
      const row = rows[0];
      if (!row) return false;
      const dueAt = new Date(row.due).toISOString();
      await tx.query(
        `insert into public.support_ticket_events (ticket_id, actor_kind, event_type, detail)
         values ($1, 'system', 'sla_breached', $2::jsonb)`,
        [candidate.id, JSON.stringify({ dueAt })],
      );
      await queueSupportNotification(tx, {
        conversationId: candidate.handoff_session_id,
        ticketId: candidate.id,
        eventType: 'staff_case_overdue',
        dedupeKey: `overdue:${candidate.id}:${Date.parse(dueAt)}`,
      });
      return true;
    });
    if (recorded) breached += 1;
  }
  return { breached };
}

import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  SUPPORT_SIGNED_OUT_CASE_RETENTION_KEY,
  SUPPORT_SIGNED_OUT_RETENTION_KEY,
} from '@/features/admin/lib/settings-definitions';
import { logger } from '@/lib/logger';
import { readSettingStrict } from '@/lib/server/settings-registry';

/**
 * The support retention rule (D-2026-12-13-11):
 * - a signed-in customer's conversations and cases follow the account
 *   (account erasure, export); no sweep touches them;
 * - a signed-out conversation no case holds is deleted
 *   AGI_SUPPORT_HANDOFF_RETENTION_DAYS after its last activity;
 * - a finished case whose conversation has no owner account is deleted with
 *   that conversation support_signed_out_case_retention_days after it closed
 *   (or resolved, when it was never closed).
 *
 * Both windows are read strictly: when the setting cannot be read, nothing is
 * deleted. Batches are bounded so one run cannot hold locks for long.
 */

const BATCH = 500;
const MAX_BATCHES = 20;

export interface SupportPurgeResult {
  conversations: number;
  cases: number;
  /** A window could not be read, so that part deleted nothing. */
  skipped: ('conversations' | 'cases')[];
}

export async function purgeExpiredConversations(
  db: Pick<DatabaseAdapter, 'query' | 'transaction'>,
): Promise<SupportPurgeResult> {
  const result: SupportPurgeResult = { conversations: 0, cases: 0, skipped: [] };

  const conversationWindow = await readSettingStrict(SUPPORT_SIGNED_OUT_RETENTION_KEY);
  if (conversationWindow) {
    for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
      const deleted = await db.query<{ id: string }>(
        `delete from public.support_handoff_sessions s
          where s.id in (
            select c.id
              from public.support_handoff_sessions c
             where c.owner_user_id is null
               and c.last_activity_at < now() - make_interval(days => $1::int)
               and not exists (
                 select 1 from public.support_tickets t where t.handoff_session_id = c.id)
             order by c.last_activity_at
             limit $2
             for update skip locked)
          returning s.id`,
        [conversationWindow.value, BATCH],
      );
      result.conversations += deleted.length;
      if (deleted.length < BATCH) break;
    }
  } else {
    result.skipped.push('conversations');
  }

  const caseWindow = await readSettingStrict(SUPPORT_SIGNED_OUT_CASE_RETENTION_KEY);
  if (caseWindow) {
    for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
      const counted = await db.transaction(async (tx) => {
        const cases = await tx.query<{ ticket_id: string; session_id: string }>(
          `select t.id as ticket_id, t.handoff_session_id as session_id
             from public.support_tickets t
             join public.support_handoff_sessions s on s.id = t.handoff_session_id
            where t.user_id is null
              and s.owner_user_id is null
              and t.status in ('resolved', 'closed')
              and coalesce(t.closed_at, t.resolved_at) < now() - make_interval(days => $1::int)
            order by coalesce(t.closed_at, t.resolved_at)
            limit $2
            for update of t, s skip locked`,
          [caseWindow.value, BATCH],
        );
        if (cases.length === 0) return 0;
        // The ticket first (its notes and history cascade), then the
        // conversation its foreign key protected (messages, tool runs,
        // feedback and notifications cascade).
        await tx.query(`delete from public.support_tickets where id = any($1::uuid[])`, [
          cases.map((row) => row.ticket_id),
        ]);
        await tx.query(`delete from public.support_handoff_sessions where id = any($1::uuid[])`, [
          cases.map((row) => row.session_id),
        ]);
        return cases.length;
      });
      result.cases += counted;
      if (counted < BATCH) break;
    }
  } else {
    result.skipped.push('cases');
  }

  logger.info(
    { conversations: result.conversations, cases: result.cases, skipped: result.skipped },
    '[support-retention] purge finished',
  );
  return result;
}

import 'server-only';

import type {
  SupportCaseCategory,
  SupportCaseHandover,
} from '@agiworkforce/cloud-contracts/support';

import { buildHandover } from '@/lib/support/agent/turn/handover';
import { categoryFromMessages } from '@/lib/support/agent/turn/intent';
import type { SupportTurnThreadMessage } from '@/lib/support/agent/turn-types';

import { listMessageRows, type Tx } from './store';
import { toMessageView } from './views';

/** What a specialist needs of a thread: its recent part, not all of a long one. */
const RECENT_ROWS = 60;
const RECENT_CHECKS = 10;

/**
 * What the assistant already learned, read back from the conversation when the customer
 * presses "Talk to a person": the subject, what was checked and what was tried. Without it the
 * case opens empty and a specialist starts over.
 */
export async function storedHandover(
  db: Tx,
  conversationId: string,
): Promise<{ category: SupportCaseCategory | null; handover: Partial<SupportCaseHandover> }> {
  const [last] = await db.query<{ seq: string | number }>(
    'select message_seq as seq from public.support_handoff_sessions where id = $1',
    [conversationId],
  );
  const rows = await listMessageRows(db, conversationId, {
    after: Math.max(0, Number(last?.seq ?? 0) - RECENT_ROWS),
    limit: RECENT_ROWS,
  });
  const thread: SupportTurnThreadMessage[] = rows.map((row) => {
    const { seq, author, kind, eventType, body, createdAt, payload } = toMessageView(row);
    return { seq, author, kind, eventType, body, createdAt, payload };
  });
  const checks = await db.query<{ tool: string; summary: string }>(
    `select tool, summary from (
       select distinct on (tool) tool, summary, started_at from public.support_tool_runs
        where session_id = $1 and status = 'succeeded'
        order by tool, started_at desc) latest
      order by started_at desc
      limit ${RECENT_CHECKS}`,
    [conversationId],
  );
  return { category: categoryFromMessages(thread), handover: buildHandover(thread, checks, []) };
}

import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  SUPPORT_REVIEW_KINDS,
  type SupportReviewItem,
  type SupportReviewKind,
  type SupportReviewListQuery,
  type SupportReviewListResponse,
} from '@agiworkforce/cloud-contracts/support';

import { SupportConversationError } from './errors';
import type { Tx } from './store';

/**
 * The review queue of unsuccessful conversations (0479). The server records one
 * item per signal; staff list them and mark each reviewed with a note. Staff
 * only: nothing here reaches a customer route.
 */

const REASON_PATTERN = /^[a-z][a-z0-9_.]{0,63}$/;
const QUESTION_CHARS = 500;
const PAGE = 50;

export interface ReviewSignal {
  conversationId: string;
  messageSeq: number | null;
  kind: SupportReviewKind;
  reason: string;
}

/** Records a signal once; a retried turn or a repeated rating does not queue it twice. */
export async function recordReviewItem(tx: Tx, signal: ReviewSignal): Promise<void> {
  const reason = REASON_PATTERN.test(signal.reason) ? signal.reason : 'unspecified';
  await tx.query(
    `insert into public.support_review_items (session_id, ticket_id, message_seq, kind, reason)
     select $1, (select t.id from public.support_tickets t where t.handoff_session_id = $1), $2, $3, $4
     on conflict (session_id, kind, (coalesce(message_seq, -1)), reason) do nothing`,
    [signal.conversationId, signal.messageSeq, signal.kind, reason],
  );
}

interface ReviewRow {
  id: string;
  session_id: string;
  reference_id: string;
  ticket_id: string | null;
  message_seq: string | number | null;
  kind: SupportReviewKind;
  reason: string;
  question: string | null;
  created_at: string | Date;
  reviewed_at: string | Date | null;
  reviewed_by: string | null;
  reviewer_name: string | null;
  note: string | null;
}

const ITEM_SELECT = `
  select r.id, r.session_id, s.reference_id, r.ticket_id, r.message_seq, r.kind, r.reason,
         left(q.body, ${QUESTION_CHARS}) as question, r.created_at, r.reviewed_at, r.reviewed_by,
         nullif(trim(p.display_name), '') as reviewer_name, r.note
    from public.support_review_items r
    join public.support_handoff_sessions s on s.id = r.session_id
    left join public.profiles p on p.id = r.reviewed_by
    left join lateral (
      select u.body from public.support_handoff_messages u
       where u.session_id = r.session_id and u.author = 'user'
         and (r.message_seq is null or u.seq < r.message_seq)
       order by u.seq desc limit 1) q on true`;

function iso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toItem(row: ReviewRow): SupportReviewItem {
  return {
    id: row.id,
    conversationId: row.session_id,
    referenceId: row.reference_id,
    ticketId: row.ticket_id,
    kind: row.kind,
    reason: row.reason,
    question: row.question,
    assistantSeq: row.message_seq === null ? null : Number(row.message_seq),
    createdAt: iso(row.created_at),
    status: row.reviewed_at ? 'reviewed' : 'open',
    reviewedBy: row.reviewed_by
      ? { userId: row.reviewed_by, displayName: row.reviewer_name ?? 'Support team' }
      : null,
    reviewedAt: row.reviewed_at ? iso(row.reviewed_at) : null,
    note: row.note,
  };
}

function encodeCursor(row: ReviewRow): string {
  return Buffer.from(JSON.stringify([iso(row.created_at), row.id]), 'utf8').toString('base64url');
}

function decodeCursor(raw: string): { createdAt: string; id: string } {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (
      Array.isArray(parsed) &&
      typeof parsed[0] === 'string' &&
      !Number.isNaN(Date.parse(parsed[0])) &&
      typeof parsed[1] === 'string' &&
      /^[0-9a-f-]{36}$/i.test(parsed[1])
    ) {
      return { createdAt: parsed[0], id: parsed[1] };
    }
  } catch {
    // fall through
  }
  throw new SupportConversationError('invalid_cursor', 'That page link is not valid.');
}

export async function listReviewItems(
  db: Pick<DatabaseAdapter, 'query'>,
  query: SupportReviewListQuery,
): Promise<SupportReviewListResponse> {
  const params: unknown[] = [PAGE + 1];
  const where: string[] = [
    query.status === 'open' ? 'r.reviewed_at is null' : 'r.reviewed_at is not null',
  ];
  if (query.kind) {
    params.push(query.kind);
    where.push(`r.kind = $${params.length}`);
  }
  if (query.cursor) {
    const cursor = decodeCursor(query.cursor);
    params.push(cursor.createdAt, cursor.id);
    where.push(
      `(r.created_at, r.id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`,
    );
  }
  const rows = await db.query<ReviewRow>(
    `${ITEM_SELECT}
      where ${where.join(' and ')}
      order by r.created_at desc, r.id desc
      limit $1`,
    params,
  );
  const page = rows.slice(0, PAGE);
  const countRows = await db.query<{ kind: SupportReviewKind; n: string }>(
    `select kind, count(*) as n from public.support_review_items
      where reviewed_at is null group by kind`,
  );
  const counts = Object.fromEntries(SUPPORT_REVIEW_KINDS.map((kind) => [kind, 0])) as Record<
    SupportReviewKind,
    number
  >;
  for (const row of countRows) counts[row.kind] = Number(row.n);
  const last = page.at(-1);
  return {
    items: page.map(toItem),
    nextCursor: rows.length > PAGE && last ? encodeCursor(last) : null,
    counts,
  };
}

/**
 * Marks an open item reviewed. A second reviewer, or a retry, finds it already
 * reviewed and gets a conflict rather than overwriting the first note.
 */
export async function markReviewItemReviewed(
  db: Pick<DatabaseAdapter, 'query'>,
  input: { itemId: string; staffUserId: string; note: string | null },
): Promise<SupportReviewItem> {
  const updated = await db.query<{ id: string }>(
    `update public.support_review_items
        set reviewed_at = now(), reviewed_by = $2, note = $3
      where id = $1 and reviewed_at is null
      returning id`,
    [input.itemId, input.staffUserId, input.note],
  );
  const rows = await db.query<ReviewRow>(`${ITEM_SELECT} where r.id = $1`, [input.itemId]);
  const row = rows[0];
  if (!row) throw new SupportConversationError('case_not_found', 'No such review item');
  if (!updated[0]) {
    throw new SupportConversationError('invalid_transition', 'This item was already reviewed.');
  }
  return toItem(row);
}

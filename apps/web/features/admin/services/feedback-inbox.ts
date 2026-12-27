import 'server-only';

import { describeDiagnostics, type TicketStatus } from '@agiworkforce/cloud-contracts/support';

import { createError } from '@/lib/errors';
import { MICROSECOND_SORT_KEY_FORMAT, buildPage } from '@/lib/identity/pagination';
import { getNeonDb } from '@/lib/server/neon-db';
import { readInstantCursor } from '@/lib/support/conversation/list-cursor';
import {
  FEEDBACK_IS_RATING_SQL,
  FEEDBACK_IS_REPORT_SQL,
  feedbackDiagnostics,
  feedbackPagePath,
  feedbackReportContext,
  feedbackScreenshotKey,
  feedbackWrittenAt,
  type ReportMetadata,
} from '@/lib/support/feedback-report';

import { redactReportText } from '@/lib/support/handoff/transcript';
import type {
  FeedbackInboxPage,
  FeedbackInboxQuery,
  FeedbackList,
  FeedbackRow,
} from '../lib/feedback-inbox';
import type { FeedbackTriageStatus } from '../lib/feedback-triage';

/**
 * A report that became a case has the case's status: resolving, closing or reopening the
 * case, by anyone, is the report's too, with no second copy to fall behind.
 */
const STATUS_SQL = `case when t.id is null then f.triage_status
              when t.status in ('resolved', 'closed') then 'resolved'
              else 'read' end`;

const SORT_KEY_SQL = `to_char(f.created_at at time zone 'UTC', ${MICROSECOND_SORT_KEY_FORMAT})`;

const FROM_SQL = `from public.feedback f
       left join public.support_tickets t on t.id = f.support_ticket_id`;

interface ListRow {
  id: string;
  user_id: string | null;
  email: string | null;
  subject: string | null;
  message: string;
  created_at: string | Date;
  written_at: string | Date | null;
  metadata: ReportMetadata;
  status: FeedbackTriageStatus;
  ticket_id: string | null;
  ticket_status: TicketStatus | null;
  ticket_reference: string | null;
  sort_key: string;
}

function rowOf(row: ListRow): FeedbackRow {
  const diagnostics = feedbackDiagnostics(row.metadata);
  return {
    id: row.id,
    userId: row.user_id,
    email: row.email,
    // Rows stored before the phone route redacted what it keeps are still in the table.
    subject: row.subject && redactReportText(row.subject),
    message: redactReportText(row.message),
    createdAt: new Date(row.created_at).toISOString(),
    writtenAt: feedbackWrittenAt(row),
    pagePath: feedbackPagePath(row.metadata),
    screenshotKey: feedbackScreenshotKey(row.metadata),
    context: feedbackReportContext(row.metadata),
    diagnostics: diagnostics ? describeDiagnostics(diagnostics) : null,
    triageStatus: row.status,
    supportCase:
      row.ticket_id && row.ticket_status
        ? {
            ticketId: row.ticket_id,
            reference: row.ticket_reference,
            status: row.ticket_status,
          }
        : null,
  };
}

async function countInbox(
  query: FeedbackInboxQuery,
): Promise<Pick<FeedbackInboxPage, 'counts' | 'totals'>> {
  const rows = await getNeonDb().query<{
    is_rating: boolean;
    status: FeedbackTriageStatus;
    n: string | number;
  }>(
    `select ${FEEDBACK_IS_RATING_SQL} as is_rating, ${STATUS_SQL} as status, count(*) as n
       ${FROM_SQL}
      where (${FEEDBACK_IS_RATING_SQL} or $1::text is null or f.metadata->>'type' = $1)
        and ($2::text is null or f.metadata->>'source' = $2)
      group by 1, 2`,
    [query.kind ?? null, query.source ?? null],
  );
  const counts = { new: 0, read: 0, resolved: 0, all: 0 };
  const totals = { reports: 0, ratings: 0 };
  for (const row of rows) {
    const list: FeedbackList = row.is_rating ? 'ratings' : 'reports';
    const count = Number(row.n);
    totals[list] += count;
    if (list !== query.list) continue;
    counts[row.status] += count;
    counts.all += count;
  }
  return { counts, totals };
}

/** One page of the feedback inbox, newest first, with counts over everything it filters. */
export async function readFeedbackInbox(query: FeedbackInboxQuery): Promise<FeedbackInboxPage> {
  const cursor = query.cursor ? readInstantCursor(query.cursor) : null;
  if (query.cursor && !cursor) {
    throw createError.validation('The feedback cursor is not valid.');
  }
  const params: unknown[] = [];
  const bind = (value: unknown): string => `$${params.push(value)}`;
  const clauses: string[] = [];
  if (query.id) {
    clauses.push(`f.id = ${bind(query.id)}::uuid`);
  } else {
    clauses.push(query.list === 'ratings' ? FEEDBACK_IS_RATING_SQL : FEEDBACK_IS_REPORT_SQL);
    if (query.status !== 'all') clauses.push(`${STATUS_SQL} = ${bind(query.status)}`);
    if (query.kind && query.list === 'reports')
      clauses.push(`f.metadata->>'type' = ${bind(query.kind)}`);
    if (query.source) clauses.push(`f.metadata->>'source' = ${bind(query.source)}`);
    if (cursor) {
      clauses.push(
        `(f.created_at, f.id) < (${bind(cursor.sortValue)}::timestamptz, ${bind(cursor.id)}::uuid)`,
      );
    }
  }
  const [rows, summary] = await Promise.all([
    getNeonDb().query<ListRow>(
      `select f.id, f.user_id, p.email, f.subject, f.message, f.created_at, f.written_at, f.metadata,
              ${STATUS_SQL} as status, t.id as ticket_id, t.status as ticket_status,
              s.reference_id as ticket_reference, ${SORT_KEY_SQL} as sort_key
         ${FROM_SQL}
         left join public.support_handoff_sessions s on s.id = t.handoff_session_id
         left join public.profiles p on p.id = f.user_id
        where ${clauses.join('\n          and ')}
        order by f.created_at desc, f.id desc
        limit ${bind(query.limit + 1)}`,
      params,
    ),
    countInbox(query),
  ]);
  const page = buildPage(rows, query.limit, (row) => ({ sortValue: row.sort_key, id: row.id }));
  return { feedback: page.items.map(rowOf), nextCursor: page.nextCursor, ...summary };
}

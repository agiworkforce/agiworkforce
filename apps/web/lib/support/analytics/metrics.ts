import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  SUPPORT_CASE_CATEGORIES,
  type SupportCaseCategory,
  type SupportDurationStat,
  type SupportMetricsView,
} from '@agiworkforce/cloud-contracts/support';

/**
 * Support operational metrics, every one counted from rows (P7). Window
 * metrics count what happened in [from, to); "now" metrics (unassigned, active
 * human, overdue, pending refunds) describe the queue at the moment of the
 * read. Each definition is the SQL beside it and is pinned by a seeded test
 * against a hand count. A conversation counts as resolved by the assistant only
 * when the customer confirmed it and no case was ever opened for it. A pending refund
 * request counts when an open case holds it, as in the desk's Refund review; the console's
 * Refunds page lists every other one as well.
 */

type Db = Pick<DatabaseAdapter, 'query'>;

/** Cases still in support's hands. */
const OPEN_CASE = `status in ('open', 'in_progress', 'awaiting_customer')`;

/** A case opened from a conversation, as opposed to a form, appeal, recovery or staff. */
const ESCALATED_FROM_CONVERSATION = `escalation_reason in
  ('user_requested', 'ai_recommended', 'ai_unable', 'refund_review', 'account_access', 'policy_exception')`;

/** Abstentions that mean the knowledge base had no answer (a gap to fill), not a refusal. */
const KNOWLEDGE_GAP_ABSTENTIONS = ['no_relevant_source', 'no_source', 'unverifiable_citation'];

const TOP_CATEGORIES = 5;
const RECENT_UNANSWERED = 10;
const QUESTION_PREVIEW_CHARS = 200;

function toNumber(value: unknown): number {
  return value === null || value === undefined ? 0 : Number(value);
}

function toNullableNumber(value: unknown, places = 1): number | null {
  if (value === null || value === undefined) return null;
  const factor = 10 ** places;
  return Math.round(Number(value) * factor) / factor;
}

function durationStat(
  row: { count: unknown; median: unknown; p90: unknown } | undefined,
): SupportDurationStat {
  return {
    count: toNumber(row?.count),
    medianMinutes: toNullableNumber(row?.median),
    p90Minutes: toNullableNumber(row?.p90),
  };
}

export async function readSupportMetrics(
  db: Db,
  window: { from: Date; to: Date },
  now: Date = new Date(),
): Promise<SupportMetricsView> {
  const range = [window.from.toISOString(), window.to.toISOString()];

  const [counts] = await db.query<Record<string, unknown>>(
    `select
       (select count(*) from public.support_handoff_sessions
         where created_at >= $1 and created_at < $2) as conversations,
       (select count(*) from public.support_tickets
         where created_at >= $1 and created_at < $2) as cases_opened,
       (select count(*) from public.support_tickets
         where created_at >= $1 and created_at < $2 and ${ESCALATED_FROM_CONVERSATION}) as escalated,
       (select count(*) from public.support_tickets
         where reopened_at >= $1 and reopened_at < $2) as reopened,
       (select count(*) from public.support_handoff_sessions s
         where s.resolution = 'ai_confirmed' and s.resolution_at >= $1 and s.resolution_at < $2
           and not exists (
             select 1 from public.support_tickets t where t.handoff_session_id = s.id)) as ai_resolved,
       (select count(*) from public.support_tickets
         where ${OPEN_CASE} and assigned_to_user_id is null) as unassigned,
       (select count(*) from public.support_handoff_sessions s
         where s.handler = 'human' and s.status = 'active'
           and exists (select 1 from public.support_tickets
                        where handoff_session_id = s.id and ${OPEN_CASE})) as active_human,
       (select count(*) from public.support_tickets
         where ${OPEN_CASE} and waiting_on = 'support' and response_due_at < $3) as overdue,
       (select count(*) from public.billing_refund_requests r
         where r.status = 'pending'
           and exists (select 1 from public.support_tickets t
                        where ${OPEN_CASE}
                          and (r.support_ticket_id = t.id
                               or r.support_session_id = t.handoff_session_id))) as pending_refunds`,
    [...range, now.toISOString()],
  );

  const [firstResponse] = await db.query<{ count: unknown; median: unknown; p90: unknown }>(
    `with d as (
       select extract(epoch from (first_response_at - created_at)) / 60 as minutes
         from public.support_tickets
        where first_response_at >= $1 and first_response_at < $2)
     select count(*) as count,
            percentile_cont(0.5) within group (order by minutes) as median,
            percentile_cont(0.9) within group (order by minutes) as p90
       from d`,
    range,
  );

  const [resolution] = await db.query<{ count: unknown; median: unknown; p90: unknown }>(
    `with d as (
       select extract(epoch from (resolved_at - created_at)) / 60 as minutes
         from public.support_tickets
        where resolved_at >= $1 and resolved_at < $2)
     select count(*) as count,
            percentile_cont(0.5) within group (order by minutes) as median,
            percentile_cont(0.9) within group (order by minutes) as p90
       from d`,
    range,
  );

  // Every deadline that fell in the window: the first reply, and each later one the customer
  // waited for (its event names it). Met when a specialist replied by it; breached when it
  // passed with the customer still waiting. A case finished before its deadline with no
  // reply needed was neither.
  const [sla] = await db.query<{ met: unknown; breached: unknown }>(
    `with due as (
       select t.id, t.first_response_due_at as due_at, t.created_at as asked_at,
              t.first_response_at as replied_at,
              least(t.resolved_at, t.closed_at) as finished_at
         from public.support_tickets t
        where t.first_response_due_at >= $1 and t.first_response_due_at < $2
       union all
       select e.ticket_id, (e.detail ->> 'dueAt')::timestamptz, e.created_at,
              (select min(r.created_at) from public.support_ticket_events r
                where r.ticket_id = e.ticket_id and r.event_type = 'staff_replied'
                  and r.created_at > e.created_at),
              least(t.resolved_at, t.closed_at)
         from public.support_ticket_events e
         join public.support_tickets t on t.id = e.ticket_id
        where e.event_type in ('customer_replied', 'case_reopened', 'case_escalated_again')
          and (e.detail ->> 'dueAt')::timestamptz >= $1
          and (e.detail ->> 'dueAt')::timestamptz < $2)
     select count(*) filter (where replied_at <= due_at) as met,
            count(*) filter (where (replied_at is null or replied_at > due_at)
                               and due_at < $3
                               and not (coalesce(finished_at between asked_at and due_at, false)
                                        and replied_at is null)) as breached
       from due`,
    [...range, now.toISOString()],
  );

  const [csat] = await db.query<Record<string, unknown>>(
    `select count(*) as responses, avg(rating) as average,
            count(*) filter (where rating = 1) as r1, count(*) filter (where rating = 2) as r2,
            count(*) filter (where rating = 3) as r3, count(*) filter (where rating = 4) as r4,
            count(*) filter (where rating = 5) as r5
       from public.support_feedback
      where kind = 'csat' and created_at >= $1 and created_at < $2`,
    range,
  );

  const categories = await db.query<{ category: string; count: unknown }>(
    `select category, count(*) as count
       from public.support_tickets
      where created_at >= $1 and created_at < $2
      group by category
      order by count(*) desc, category
      limit $3`,
    [...range, TOP_CATEGORIES],
  );

  const [gapCount] = await db.query<{ count: unknown }>(
    `select count(*) as count
       from public.support_handoff_messages
      where author = 'ai' and created_at >= $1 and created_at < $2
        and payload ->> 'abstention' = any($3::text[])`,
    [...range, KNOWLEDGE_GAP_ABSTENTIONS],
  );
  const gaps = await db.query<{
    conversation_id: string;
    reference_id: string;
    question: string | null;
    at: string | Date;
  }>(
    `select a.session_id as conversation_id, s.reference_id, q.body as question, a.created_at as at
       from public.support_handoff_messages a
       join public.support_handoff_sessions s on s.id = a.session_id
       left join lateral (
         select u.body from public.support_handoff_messages u
          where u.session_id = a.session_id and u.author = 'user' and u.seq < a.seq
          order by u.seq desc limit 1) q on true
      where a.author = 'ai' and a.created_at >= $1 and a.created_at < $2
        and a.payload ->> 'abstention' = any($3::text[])
      order by a.created_at desc
      limit $4`,
    [...range, KNOWLEDGE_GAP_ABSTENTIONS, RECENT_UNANSWERED],
  );

  const met = toNumber(sla?.met);
  const breached = toNumber(sla?.breached);
  return {
    window: { from: window.from.toISOString(), to: window.to.toISOString() },
    generatedAt: now.toISOString(),
    conversations: toNumber(counts?.['conversations']),
    casesOpened: toNumber(counts?.['cases_opened']),
    unassigned: toNumber(counts?.['unassigned']),
    activeHuman: toNumber(counts?.['active_human']),
    overdue: toNumber(counts?.['overdue']),
    pendingRefunds: toNumber(counts?.['pending_refunds']),
    aiResolved: toNumber(counts?.['ai_resolved']),
    escalated: toNumber(counts?.['escalated']),
    reopened: toNumber(counts?.['reopened']),
    firstResponse: durationStat(firstResponse),
    resolutionTime: durationStat(resolution),
    sla: {
      met,
      breached,
      complianceRate:
        met + breached > 0 ? Math.round((met / (met + breached)) * 1000) / 1000 : null,
    },
    csat: {
      responses: toNumber(csat?.['responses']),
      average: toNullableNumber(csat?.['average'], 2),
      distribution: [
        toNumber(csat?.['r1']),
        toNumber(csat?.['r2']),
        toNumber(csat?.['r3']),
        toNumber(csat?.['r4']),
        toNumber(csat?.['r5']),
      ],
    },
    topCategories: categories
      .filter((row): row is { category: SupportCaseCategory; count: unknown } =>
        (SUPPORT_CASE_CATEGORIES as readonly string[]).includes(row.category),
      )
      .map((row) => ({ category: row.category, count: toNumber(row.count) })),
    unansweredQuestions: {
      count: toNumber(gapCount?.count),
      recent: gaps.map((row) => {
        const question = (row.question ?? '').replace(/\s+/g, ' ').trim();
        return {
          conversationId: row.conversation_id,
          referenceId: row.reference_id,
          question:
            question.length > QUESTION_PREVIEW_CHARS
              ? `${question.slice(0, QUESTION_PREVIEW_CHARS - 1)}…`
              : question,
          at: new Date(row.at).toISOString(),
        };
      }),
    },
  };
}

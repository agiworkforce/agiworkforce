import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { enqueueJob } from '@/lib/jobs/job-service';

import { readAgentPolicy } from '../agents';
import { improvementEngineOn } from '../settings';
import { analysisCeilingMicrousd } from './analyst';
import { analystSpentTodayMicrousd, chargeAbandonedReadings } from './budget';
import {
  FEEDBACK_COUNTS_SQL,
  feedbackFacts,
  TICKET_COUNTS_SQL,
  ticketFacts,
  type FeedbackFactsRow,
  type SourceFacts,
  type TicketFactsRow,
} from './sources';

/**
 * Puts reports in line to be read. The route that stores a report queues it at once; the
 * sweep finds what that missed and what had to wait. A report has one row and at most one
 * job at a time, whoever queued it.
 */

export const ANALYZE_REPORT_JOB = 'improvement.analyze-report';
const SWEEP_MAX = 25;
/** Older reports describe a product that has moved on, and their authors have stopped waiting. */
const SWEEP_DAYS = 14;
/** Longer than it takes to store a report's row and then its job. */
const SETTLING_MINUTES = 5;

/** The facts of the app are read from the source; its text and its logs are not. */
const FEEDBACK_FACTS_SQL = `jsonb_build_object(
    'source', f.metadata->'source', 'version', f.metadata->'version', 'client', f.metadata->'client',
    'server_release', f.metadata->'server_release',
    'diagnostics', jsonb_build_object('appVersion', f.metadata#>'{diagnostics,appVersion}',
                                      'releaseSha', f.metadata#>'{diagnostics,releaseSha}')) as metadata`;

interface NewReport extends SourceFacts {
  readonly feedbackId: string | null;
  readonly ticketId: string | null;
}

/** Stores the rows that are new and returns their ids. A source that has one is left alone. */
async function storeReports(db: DatabaseAdapter, reports: readonly NewReport[]): Promise<string[]> {
  if (reports.length === 0) return [];
  const rows = await db.query<{ id: string }>(
    `insert into public.improvement_reports
       (origin, feedback_id, ticket_id, surface, app_version, release_sha)
     select case when n.feedback_id is not null then 'feedback' else 'support_case' end,
            n.feedback_id, n.ticket_id, n.surface, n.app_version, n.release_sha
       from unnest($1::uuid[], $2::uuid[], $3::text[], $4::text[], $5::text[])
              as n(feedback_id, ticket_id, surface, app_version, release_sha)
     on conflict do nothing
     returning id`,
    [
      reports.map((report) => report.feedbackId),
      reports.map((report) => report.ticketId),
      reports.map((report) => report.surface),
      reports.map((report) => report.appVersion),
      reports.map((report) => report.releaseSha),
    ],
  );
  return rows.map((row) => row.id);
}

/**
 * Queues one report. `again` names the occasion when the report was in line before, since a
 * finished job keeps its key. The payload names the report only: its words stay where they are.
 */
export async function enqueueAnalysis(
  db: DatabaseAdapter,
  input: { reportId: string; again?: string; runAfter?: Date },
): Promise<boolean> {
  const { created } = await enqueueJob(db, {
    kind: ANALYZE_REPORT_JOB,
    idempotencyKey: `improvement-analyze:${input.reportId}${input.again ? `:${input.again}` : ''}`,
    payload: { reportId: input.reportId },
    ...(input.runAfter ? { runAfter: input.runAfter } : {}),
  });
  return created;
}

type ReportSource = { feedbackId: string } | { ticketId: string };

async function readSource(db: DatabaseAdapter, source: ReportSource): Promise<NewReport | null> {
  if ('feedbackId' in source) {
    const [row] = await db.query<FeedbackFactsRow>(
      `select ${FEEDBACK_FACTS_SQL} from public.feedback f
        where f.id = $1::uuid and ${FEEDBACK_COUNTS_SQL}`,
      [source.feedbackId],
    );
    return row ? { feedbackId: source.feedbackId, ticketId: null, ...feedbackFacts(row) } : null;
  }
  const [row] = await db.query<TicketFactsRow>(
    `select t.product_surface, t.diagnostics from public.support_tickets t
      where t.id = $1::uuid and ${TICKET_COUNTS_SQL}`,
    [source.ticketId],
  );
  return row ? { feedbackId: null, ticketId: source.ticketId, ...ticketFacts(row) } : null;
}

/**
 * Called once the source row is stored, with a service connection: the engine's tables are
 * closed to a customer's. Safe to call again, for a source that does not count and while the
 * engine is off. What fails here is found by the sweep.
 */
export async function queueReportAnalysis(
  db: DatabaseAdapter,
  source: ReportSource,
): Promise<void> {
  if (!(await improvementEngineOn(db))) return;
  const report = await readSource(db, source);
  if (!report) return;
  for (const reportId of await storeReports(db, [report])) await enqueueAnalysis(db, { reportId });
}

/**
 * Source rows without a report, newest first. Each status is read through its own part of the
 * index in date order, so the search stops at the limit and never reads older rows.
 */
async function findUnreadSources(db: DatabaseAdapter, limit: number): Promise<NewReport[]> {
  const feedback = await db.query<FeedbackFactsRow & { id: string; created_at: Date | string }>(
    `select found.* from unnest(array['new', 'read', 'resolved']) as triage(status)
      cross join lateral (
        select f.id, f.created_at, ${FEEDBACK_FACTS_SQL}
          from public.feedback f
         where f.triage_status = triage.status
           and f.created_at > now() - interval '${SWEEP_DAYS} days'
           and ${FEEDBACK_COUNTS_SQL}
           and not exists (select 1 from public.improvement_reports r where r.feedback_id = f.id)
         order by f.created_at desc
         limit $1) found
      order by found.created_at desc
      limit $1`,
    [limit],
  );
  const tickets = await db.query<TicketFactsRow & { id: string; created_at: Date | string }>(
    `select t.id, t.created_at, t.product_surface, t.diagnostics
       from public.support_tickets t
      where t.created_at > now() - interval '${SWEEP_DAYS} days'
        and ${TICKET_COUNTS_SQL}
        and not exists (select 1 from public.improvement_reports r where r.ticket_id = t.id)
      order by t.created_at desc
      limit $1`,
    [limit],
  );
  const dated = [
    ...feedback.map((row) => ({
      at: new Date(row.created_at).getTime(),
      report: { feedbackId: row.id, ticketId: null, ...feedbackFacts(row) },
    })),
    ...tickets.map((row) => ({
      at: new Date(row.created_at).getTime(),
      report: { feedbackId: null, ticketId: row.id, ...ticketFacts(row) },
    })),
  ];
  return dated
    .sort((left, right) => right.at - left.at)
    .slice(0, limit)
    .map((entry) => entry.report);
}

const NOT_READ_YET = (source: 'feedback_id' | 'ticket_id', id: string) =>
  `not exists (select 1 from public.improvement_reports r
                where r.${source} = ${id} and r.state <> 'pending')`;

/**
 * Whether somebody wrote before `until` something nobody has read yet, since the problem's
 * newest fix was merged. Until it is read, it may be the report that says the fix did not
 * hold. What the sweep no longer goes back to is never read, so it holds nothing up.
 */
export async function unreadReportsBefore(
  db: DatabaseAdapter,
  issueId: string,
  until: Date,
): Promise<boolean> {
  const [row] = await db.query<{ unread: boolean }>(
    `with since as (
       select greatest(now() - interval '${SWEEP_DAYS} days',
                       (select max(x.merged_at) from public.improvement_fixes x
                         where x.issue_id = $1::uuid and x.state = 'merged')) as at
     )
     select exists (
              select 1 from public.feedback f, since
               where f.triage_status in ('new', 'read', 'resolved')
                 and f.created_at > since.at
                 and least(coalesce(f.written_at, f.created_at), f.created_at) < $2::timestamptz
                 and ${FEEDBACK_COUNTS_SQL}
                 and ${NOT_READ_YET('feedback_id', 'f.id')})
         or exists (
              select 1 from public.support_tickets t, since
               where t.created_at > since.at and t.created_at < $2::timestamptz
                 and ${TICKET_COUNTS_SQL}
                 and ${NOT_READ_YET('ticket_id', 't.id')}) as unread`,
    [issueId, until.toISOString()],
  );
  return row?.unread === true;
}

/** Each status by itself, because the queue keeps an index for each and none for both. */
const HAS_JOB = (status: 'queued' | 'running') =>
  `exists (select 1 from public.background_jobs j
            where j.queue = 'improvement' and j.status = '${status}'
              and j.kind = '${ANALYZE_REPORT_JOB}' and j.payload->>'reportId' = r.id::text)`;

/** Pending reports with no job left: the engine was off, the money was spent, or a worker died. */
async function findStranded(db: DatabaseAdapter, limit: number): Promise<string[]> {
  if (limit <= 0) return [];
  const rows = await db.query<{ id: string }>(
    `select r.id from public.improvement_reports r
      where r.state = 'pending'
        and r.updated_at < now() - interval '${SETTLING_MINUTES} minutes'
        and not ${HAS_JOB('queued')}
        and not ${HAS_JOB('running')}
      order by r.created_at desc
      limit $1`,
    [limit],
  );
  return rows.map((row) => row.id);
}

/**
 * Queues what is waiting, at most `limit` at a time, and nothing while the engine or the
 * analyst is off or the day's money is spent. A stranded report is queued at most once an
 * hour, so one that keeps coming back costs a look and not a loop.
 */
export async function sweepUnanalysedReports(
  db: DatabaseAdapter,
  options: { limit?: number } = {},
): Promise<{ queued: number }> {
  if (!(await improvementEngineOn(db))) return { queued: 0 };
  const policy = await readAgentPolicy(db, 'feedback_analyst');
  if (!policy.enabled) return { queued: 0 };
  await chargeAbandonedReadings(db);
  const left = policy.dailyBudgetMicrousd - (await analystSpentTodayMicrousd(db));
  if (left < analysisCeilingMicrousd(policy.modelTier)) return { queued: 0 };

  const limit = Math.max(1, Math.min(options.limit ?? SWEEP_MAX, SWEEP_MAX));
  let queued = 0;
  for (const reportId of await storeReports(db, await findUnreadSources(db, limit))) {
    if (await enqueueAnalysis(db, { reportId })) queued += 1;
  }
  const hour = new Date().toISOString().slice(0, 13);
  for (const reportId of await findStranded(db, limit - queued)) {
    if (await enqueueAnalysis(db, { reportId, again: hour })) queued += 1;
  }
  return { queued };
}

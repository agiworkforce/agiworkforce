import 'server-only';

import type {
  ImprovementIssueKind,
  ImprovementSurface,
} from '@agiworkforce/cloud-contracts/improvement';

import {
  IMPROVEMENT_AUTONOMY_KEY,
  IMPROVEMENT_AUTO_MERGE_KEY,
} from '@/features/admin/lib/settings-definitions';
import { PRODUCT_IMPROVEMENT_LEVER, readPlatformLever } from '@/lib/feature-flags/platform-levers';
import { readSetting } from '@/lib/server/settings-registry';

import { ANALYST_SPENT_SINCE } from '../agents/spend';
import { readPausedAreas } from './areas';
import { readAttention } from './attention';
import type { ConsoleOverview } from './contract';
import { isoOrNull, type ConsoleViewer, type Db } from './shared';

export const ECONOMICS_WINDOW_DAYS = 30;
const DAY_HOURS = 24;

type DayRow = Record<
  | 'reports'
  | 'analyzed'
  | 'new_issues'
  | 'duplicates'
  | 'regressions'
  | 'tasks_succeeded'
  | 'tasks_failed'
  | 'fixes_merged'
  | 'issues_resolved'
  | 'spent',
  string | number
>;

async function readDay(db: Db): Promise<ConsoleOverview['day']> {
  const [row] = await db.query<DayRow>(
    `with since as (select now() - make_interval(hours => $1) as at)
     select
       (select count(*) from public.improvement_reports r, since where r.created_at > since.at) as reports,
       (select count(*) from public.improvement_reports r, since
         where r.state = 'analyzed' and r.analyzed_at > since.at) as analyzed,
       (select count(*) from public.improvement_issues i, since where i.created_at > since.at) as new_issues,
       (select count(*) from public.improvement_reports r, since
         where r.analyzed_at > since.at
           and r.verdict in ('duplicate_open', 'fixed_and_deployed', 'fix_not_deployed')) as duplicates,
       (select count(distinct e.issue_id) from public.improvement_issue_events e, since
         where e.to_status = 'reopened' and e.created_at > since.at) as regressions,
       (select count(*) from public.improvement_tasks t, since
         where t.state = 'succeeded' and t.finished_at > since.at) as tasks_succeeded,
       (select count(*) from public.improvement_tasks t, since
         where t.state in ('failed', 'blocked') and t.finished_at > since.at) as tasks_failed,
       (select count(*) from public.improvement_fixes f, since
         where f.state = 'merged' and f.merged_at > since.at) as fixes_merged,
       (select count(*) from public.improvement_issues i, since where i.resolved_at > since.at) as issues_resolved,
       ${ANALYST_SPENT_SINCE('(select at from since)')}
         + (select coalesce(sum(t.spent_microusd), 0) from public.improvement_tasks t, since
             where coalesce(t.finished_at, t.started_at, t.created_at) > since.at) as spent`,
    [DAY_HOURS],
  );
  const count = (key: keyof DayRow) => Number(row?.[key] ?? 0);
  return {
    reports: count('reports'),
    analyzed: count('analyzed'),
    newIssues: count('new_issues'),
    duplicates: count('duplicates'),
    regressions: count('regressions'),
    tasksSucceeded: count('tasks_succeeded'),
    tasksFailed: count('tasks_failed'),
    fixesMerged: count('fixes_merged'),
    issuesResolved: count('issues_resolved'),
    spentMicrousd: count('spent'),
  };
}

const average = (total: string | number, count: string | number): number | null =>
  Number(count) > 0 ? Math.round(Number(total) / Number(count)) : null;

/**
 * What the work costs. A resolved problem carries everything ever spent on it, its reports
 * and every attempt, those of the problems that were joined into it too, because a cheap last try after four failed ones was not cheap.
 */
async function readEconomics(db: Db): Promise<ConsoleOverview['economics']> {
  const [row] = await db.query<
    Record<
      | 'triage'
      | 'analyzed'
      | 'engineering'
      | 'investigation_spend'
      | 'investigations'
      | 'resolved'
      | 'resolved_spend',
      string | number
    >
  >(
    `with since as (select now() - make_interval(days => $1) as at),
     triage as (
       select ${ANALYST_SPENT_SINCE('(select at from since)')} as spend,
              count(*) filter (where r.state = 'analyzed') as analyzed
         from public.improvement_reports r, since
        where coalesce(r.analyzed_at, r.created_at) > since.at
     ), work as (
       select coalesce(sum(t.spent_microusd), 0) as spend,
              coalesce(sum(t.spent_microusd) filter (
                where t.kind = 'investigate' and t.state in ('succeeded', 'failed', 'blocked')), 0)
                as investigation_spend,
              count(*) filter (
                where t.kind = 'investigate' and t.state in ('succeeded', 'failed', 'blocked'))
                as investigations
         from public.improvement_tasks t, since
        where coalesce(t.finished_at, t.started_at, t.created_at) > since.at
     ), resolved as (
       select i.id from public.improvement_issues i, since where i.resolved_at > since.at
     ), worked_on as (
       select id from resolved
       union
       select d.id from public.improvement_issues d join resolved on d.duplicate_of = resolved.id
     )
     select triage.spend as triage, triage.analyzed, work.spend as engineering,
            work.investigation_spend, work.investigations,
            (select count(*) from resolved) as resolved,
            (select coalesce(sum(r.cost_microusd), 0) from public.improvement_reports r
              where r.issue_id in (select id from worked_on))
              + (select coalesce(sum(t.spent_microusd), 0) from public.improvement_tasks t
                  where t.issue_id in (select id from worked_on)) as resolved_spend
       from triage, work`,
    [ECONOMICS_WINDOW_DAYS],
  );
  return {
    windowDays: ECONOMICS_WINDOW_DAYS,
    costPerReportMicrousd: row ? average(row.triage, row.analyzed) : null,
    costPerInvestigationMicrousd: row ? average(row.investigation_spend, row.investigations) : null,
    costPerResolvedIssueMicrousd: row ? average(row.resolved_spend, row.resolved) : null,
    triageMicrousd: Number(row?.triage ?? 0),
    engineeringMicrousd: Number(row?.engineering ?? 0),
  };
}

async function readTrends(db: Db): Promise<ConsoleOverview['trends']> {
  const [surfaces, kinds] = await Promise.all([
    db.query<{ surface: ImprovementSurface; reports: string | number; open: string | number }>(
      `with reported as (
         select surface, count(*) as reports from public.improvement_reports
          where created_at > now() - make_interval(days => $1) group by surface
       ), still_open as (
         select s as surface, count(*) as open
           from public.improvement_issues i, unnest(i.surfaces) s
          where i.status not in ('duplicate', 'already_resolved', 'resolved', 'not_planned')
          group by s
       )
       select surface, coalesce(reports, 0) as reports, coalesce(open, 0) as open
         from reported full join still_open using (surface)
        order by reports desc, open desc, surface`,
      [ECONOMICS_WINDOW_DAYS],
    ),
    db.query<{ kind: ImprovementIssueKind; reports: string | number }>(
      `select kind, count(*) as reports from public.improvement_reports
        where kind is not null and created_at > now() - make_interval(days => $1)
        group by kind order by count(*) desc, kind`,
      [ECONOMICS_WINDOW_DAYS],
    ),
  ]);
  return {
    surfaces: surfaces.map((row) => ({
      surface: row.surface,
      reports: Number(row.reports),
      open: Number(row.open),
    })),
    kinds: kinds.map((row) => ({ kind: row.kind, reports: Number(row.reports) })),
  };
}

async function readAnswers(db: Db): Promise<ConsoleOverview['answers']> {
  const [row] = await db.query<{ helpful: string | number; unhelpful: string | number }>(
    `select count(*) filter (where metadata->>'rating' = 'up') as helpful,
            count(*) filter (where metadata->>'rating' = 'down') as unhelpful
       from public.feedback
      where metadata->>'feedback_context' = 'response_rating'
        and created_at > now() - make_interval(days => $1)`,
    [ECONOMICS_WINDOW_DAYS],
  );
  return { helpful: Number(row?.helpful ?? 0), unhelpful: Number(row?.unhelpful ?? 0) };
}

export async function readOverview(db: Db, viewer: ConsoleViewer): Promise<ConsoleOverview> {
  const lever = await readPlatformLever(PRODUCT_IMPROVEMENT_LEVER, db);
  const enabled = lever.effective === 'on';
  const [engineering, autoMerge, runners, paused, attention, day, economics, trends, answers] =
    await Promise.all([
      readSetting(IMPROVEMENT_AUTONOMY_KEY),
      readSetting(IMPROVEMENT_AUTO_MERGE_KEY),
      db.query<{ seen: Date | string | null }>(
        'select max(last_seen_at) as seen from public.improvement_runners',
      ),
      readPausedAreas(db),
      readAttention(db, viewer, enabled),
      readDay(db),
      readEconomics(db),
      readTrends(db),
      readAnswers(db),
    ]);
  return {
    engine: {
      enabled,
      engineering,
      autoMerge,
      runnerSeenAt: isoOrNull(runners[0]?.seen ?? null),
      pausedAreas: paused.map(({ area, reason, openedAt }) => ({ area, reason, openedAt })),
    },
    attention,
    day,
    economics,
    trends,
    answers,
  };
}

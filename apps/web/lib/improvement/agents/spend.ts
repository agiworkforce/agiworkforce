import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import type { ImprovementAgentKey } from './catalog';

export interface AgentActivity {
  readonly spentTodayMicrousd: number;
  readonly running: number;
  readonly completed30d: number;
  readonly failed30d: number;
  readonly spent30dMicrousd: number;
}

const NONE: AgentActivity = {
  spentTodayMicrousd: 0,
  running: 0,
  completed30d: 0,
  failed30d: 0,
  spent30dMicrousd: 0,
};

interface ActivityRow {
  spent_today: string | number | null;
  running: string | number;
  completed: string | number;
  failed: string | number;
  spent_30d: string | number | null;
}

/** Budgets are per UTC day, the same day for the console, the planner and a claim. */
export const DAY_START = `date_trunc('day', now() at time zone 'utc') at time zone 'utc'`;
const WINDOW_START = `now() - interval '30 days'`;

function toActivity(row: ActivityRow | undefined): AgentActivity {
  if (!row) return NONE;
  return {
    spentTodayMicrousd: Number(row.spent_today ?? 0),
    running: Number(row.running),
    completed30d: Number(row.completed),
    failed30d: Number(row.failed),
    spent30dMicrousd: Number(row.spent_30d ?? 0),
  };
}

/**
 * A review runs inside the engineer's task and is part of that task's total, so the
 * engineer's own spend is what is left after it: the two never count the same call.
 */
const OWN_SPEND = `greatest(t.spent_microusd - coalesce((
    select sum(s.cost_microusd) from public.improvement_task_steps s
     where s.task_id = t.id and s.step = 'review'), 0), 0)`;

async function taskActivity(db: DatabaseAdapter, agent: ImprovementAgentKey) {
  const [row] = await db.query<ActivityRow>(
    `select sum(${OWN_SPEND}) filter (where t.state = 'running' or t.finished_at >= ${DAY_START}) as spent_today,
            count(*) filter (where t.state = 'running') as running,
            count(*) filter (where t.state = 'succeeded') as completed,
            count(*) filter (where t.state in ('failed', 'blocked')) as failed,
            sum(${OWN_SPEND}) filter (where t.state in ('succeeded', 'failed', 'blocked')) as spent_30d
       from public.improvement_tasks t
      where t.agent = $1 and (t.state = 'running' or t.finished_at >= ${WINDOW_START})`,
    [agent],
  );
  return toActivity(row);
}

/** A review that refused a change did its work: only one whose model call broke has failed. */
async function reviewActivity(db: DatabaseAdapter) {
  const [row] = await db.query<ActivityRow>(
    `select sum(cost_microusd) filter (where created_at >= ${DAY_START}) as spent_today,
            0 as running,
            count(*) filter (where state = 'passed' or exit_code = 0) as completed,
            count(*) filter (where state = 'failed' and exit_code is distinct from 0) as failed,
            sum(cost_microusd) as spent_30d
       from public.improvement_task_steps
      where step = 'review' and state <> 'skipped' and created_at >= ${WINDOW_START}`,
  );
  return toActivity(row);
}

const LEDGER_COST = `coalesce(provider_reported_cost_microusd, provider_estimated_cost_microusd,
      provider_cost_cents::bigint * 10000)`;

/**
 * What the analyst's model calls cost since a moment, from the ledger every model call of the
 * company is written to. A report goes when its feedback is deleted or rewritten; what was
 * paid for reading it stays paid.
 */
export const ANALYST_SPENT_SINCE = (moment: string) =>
  `(select coalesce(sum(${LEDGER_COST}), 0)::bigint from public.provider_cost_events
     where occurred_at >= ${moment} and starts_with(source_ref, 'improvement-'))`;

/** Set aside for reports that are being read now. */
const ANALYST_RESERVED = `(select coalesce(sum(reserved_microusd), 0)::bigint
     from public.improvement_reports where reserved_microusd > 0)`;

async function analystActivity(db: DatabaseAdapter) {
  const [row] = await db.query<ActivityRow>(
    `select ${ANALYST_SPENT_SINCE(DAY_START)} + ${ANALYST_RESERVED} as spent_today,
            count(*) filter (where reserved_microusd > 0) as running,
            count(*) filter (where state in ('analyzed', 'needs_information')) as completed,
            count(*) filter (where state = 'failed') as failed,
            ${ANALYST_SPENT_SINCE(WINDOW_START)} as spent_30d
       from public.improvement_reports
      where coalesce(analyzed_at, updated_at) >= ${WINDOW_START}`,
  );
  return toActivity(row);
}

async function supportActivity(db: DatabaseAdapter) {
  const [row] = await db.query<ActivityRow>(
    `select sum(${LEDGER_COST}) filter (where occurred_at >= ${DAY_START}) as spent_today,
            0 as running,
            count(*) filter (where task_outcome = 'delivered') as completed,
            count(*) filter (where task_outcome = 'undelivered') as failed,
            sum(${LEDGER_COST}) as spent_30d
       from public.provider_cost_events
      where occurred_at >= ${WINDOW_START} and starts_with(source_ref, 'support:')`,
  );
  return toActivity(row);
}

/** For the watcher, a finished piece of work is a fix seen live, and a failed one a release that came back. */
async function watcherActivity(db: DatabaseAdapter) {
  const [row] = await db.query<ActivityRow>(
    `select 0 as spent_today, 0 as spent_30d,
            (select count(*) from public.improvement_fixes f
              where f.state = 'open'
                 or (f.state = 'merged' and exists (
                      select 1 from public.improvement_fix_releases r
                       where r.fix_id = f.id and r.state = 'waiting'))) as running,
            (select count(*) from public.improvement_fix_releases
              where state = 'released' and released_at >= ${WINDOW_START}) as completed,
            (select count(*) from public.improvement_fix_releases
              where state = 'rolled_back' and updated_at >= ${WINDOW_START}) as failed`,
  );
  return toActivity(row);
}

export async function readAgentActivity(
  db: DatabaseAdapter,
  key: ImprovementAgentKey,
): Promise<AgentActivity> {
  switch (key) {
    case 'support_assistant':
      return supportActivity(db);
    case 'feedback_analyst':
      return analystActivity(db);
    case 'issue_investigator':
    case 'software_engineer':
      return taskActivity(db, key);
    case 'code_reviewer':
      return reviewActivity(db);
    case 'release_watcher':
      return watcherActivity(db);
  }
}

/**
 * What an employee has used of today's budget once its running tasks are counted at
 * their full budget. A claim compares against this, so tasks that start together can
 * never pass the daily limit together.
 */
export async function committedTodayMicrousd(
  db: DatabaseAdapter,
  key: 'feedback_analyst' | 'issue_investigator' | 'software_engineer' | 'code_reviewer',
): Promise<number> {
  if (key === 'feedback_analyst') {
    const [row] = await db.query<{ committed: string | number }>(
      `select ${ANALYST_SPENT_SINCE(DAY_START)} + ${ANALYST_RESERVED} as committed`,
    );
    return Number(row?.committed ?? 0);
  }
  if (key === 'code_reviewer') return (await reviewActivity(db)).spentTodayMicrousd;
  const [row] = await db.query<{ committed: string | number | null }>(
    `select sum(case when t.state = 'running' then greatest(t.budget_microusd, t.spent_microusd)
                     else ${OWN_SPEND} end) as committed
       from public.improvement_tasks t
      where t.agent = $1 and (t.state = 'running' or t.finished_at >= ${DAY_START})`,
    [key],
  );
  return Number(row?.committed ?? 0);
}

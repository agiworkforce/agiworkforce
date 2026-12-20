import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { logger } from '@/lib/logger';

import { rollUpAdCohorts } from './cohorts';
import {
  AD_CLASSIFIER_CALL_REASONS,
  AD_METRIC_ARM_ALL,
  AD_PURGE_BACKLOG_METRIC,
  ADS_RETENTION_DAYS,
} from './constants';

/**
 * The 30-day sweep of the per-user ads tables, and the totals rolled up before
 * it. Both run on the owner connection from the nightly retention job: they
 * span every account, so no person's handle could do them. Neither is gated by
 * an ads switch, so data still ages out after a kill.
 */

const PURGE_BATCH = 5_000;

/** The backlog is counted up to this many rows per table, so counting one never costs a scan of millions. */
const BACKLOG_COUNT_LIMIT = 1_000_000;

/** A fixed list, never built from input: the table and its key are named in SQL text. */
const PURGE_TABLES = [
  { table: 'ad_events', key: 'id' },
  { table: 'ad_decisions', key: 'id' },
  { table: 'ad_turn_facts', key: 'message_id' },
] as const;

type PurgeTable = (typeof PURGE_TABLES)[number]['table'];

/** A step of the run that threw and was carried past, so the rest still ran. */
export type AdsRetentionFailure =
  'rollup' | 'cohorts' | `purge:${PurgeTable}` | 'backlog_count' | 'backlog_record';

export interface AdsRetentionResult {
  rolledUpRows: number;
  /** Cohort retention and upgrade rows added, per arm and window. */
  cohortRows: number;
  purged: Readonly<Record<PurgeTable, number>>;
  /** Rows past the window remain, because the time budget ran out or a purge failed. */
  remaining: boolean;
  /**
   * How many rows past the window were left when the run ended, counted up to a million per table:
   * zero when the purge finished. It is also written as the day's `purge_backlog_rows` total.
   */
  backlog: number;
  /**
   * The steps that failed, in the order they ran; empty for a clean run. Absent ads tables are a
   * clean skip, not a failure. A run that only ran out of time has `remaining` set and no failure.
   */
  failures: readonly AdsRetentionFailure[];
}

/** Days are closed two days after they end, so a late event still lands in its decision's day. */
const ROLLUP_SQL = `
  with pending as (
    select decision.id,
           decision.arm,
           decision.outcome,
           decision.reason,
           decision.latency_ms,
           (decision.created_at at time zone 'utc')::date as day
      from public.ad_decisions decision
     where (decision.created_at at time zone 'utc')::date
             <= (now() at time zone 'utc')::date - 2
       and not exists (
         select 1
           from public.ad_metrics_daily done
          where done.day = (decision.created_at at time zone 'utc')::date
            and done.arm = decision.arm
            and done.metric = 'exposed_turns'
       )
  ), decisions as (
    select pending.day,
           pending.arm,
           count(*) as exposed_turns,
           count(*) filter (where pending.reason = any($1::text[])) as classifier_calls,
           count(*) filter (where pending.outcome = 'ad') as ads_shown,
           count(*) filter (where pending.reason in ('deadline', 'classifier_timeout')) as timeouts,
           count(*) filter (where pending.reason in ('error', 'classifier_failed')) as errors,
           percentile_cont(0.5) within group (order by pending.latency_ms) as latency_p50_ms,
           percentile_cont(0.95) within group (order by pending.latency_ms) as latency_p95_ms
      from pending
     group by pending.day, pending.arm
  ), events as (
    select pending.day,
           pending.arm,
           count(*) filter (where event.type = 'impression') as impressions,
           count(*) filter (where event.type = 'click') as clicks,
           count(*) filter (where event.type = 'hide') as hides,
           count(*) filter (where event.type = 'report') as reports
      from pending
      join public.ad_events event on event.decision_id = pending.id
     group by pending.day, pending.arm
  ), totals as (
    select decisions.*,
           coalesce(events.impressions, 0) as impressions,
           coalesce(events.clicks, 0) as clicks,
           coalesce(events.hides, 0) as hides,
           coalesce(events.reports, 0) as reports
      from decisions
      left join events on events.day = decisions.day and events.arm = decisions.arm
  ), inserted as (
    insert into public.ad_metrics_daily (day, arm, metric, value)
    select totals.day, totals.arm, metric.name, metric.value
      from totals
     cross join lateral (values
       ('exposed_turns', totals.exposed_turns::double precision),
       ('classifier_calls', totals.classifier_calls::double precision),
       ('ads_shown', totals.ads_shown::double precision),
       ('timeouts', totals.timeouts::double precision),
       ('errors', totals.errors::double precision),
       ('impressions', totals.impressions::double precision),
       ('clicks', totals.clicks::double precision),
       ('hides', totals.hides::double precision),
       ('reports', totals.reports::double precision),
       ('latency_p50_ms', totals.latency_p50_ms),
       ('latency_p95_ms', totals.latency_p95_ms),
       ('fill_rate', totals.ads_shown::double precision / nullif(totals.exposed_turns, 0)),
       ('classifier_calls_per_ad',
          totals.classifier_calls::double precision / nullif(totals.ads_shown, 0)),
       ('impression_rate', totals.impressions::double precision / nullif(totals.ads_shown, 0)),
       ('click_rate', totals.clicks::double precision / nullif(totals.ads_shown, 0)),
       ('hide_rate', totals.hides::double precision / nullif(totals.ads_shown, 0)),
       ('report_rate', totals.reports::double precision / nullif(totals.ads_shown, 0))
     ) as metric(name, value)
     where metric.value is not null
    on conflict (day, arm, metric) do nothing
    returning 1
  )
  select count(*)::int as inserted from inserted`;

export async function rollUpAdMetrics(db: DatabaseAdapter): Promise<number> {
  const [row] = await db.query<{ inserted: number }>(ROLLUP_SQL, [[...AD_CLASSIFIER_CALL_REASONS]]);
  return row?.inserted ?? 0;
}

async function purgeBatch(
  db: DatabaseAdapter,
  target: (typeof PURGE_TABLES)[number],
): Promise<number> {
  const [row] = await db.query<{ count: number }>(
    `with due as (
       select ${target.key} as due_key
         from public.${target.table}
        where created_at < now() - make_interval(days => $1)
        limit $2
     ), gone as (
       delete from public.${target.table} doomed
        using due
        where doomed.${target.key} = due.due_key
        returning 1
     )
     select count(*)::int as count from gone`,
    [ADS_RETENTION_DAYS, PURGE_BATCH],
  );
  return row?.count ?? 0;
}

/**
 * Rows past the window across the three tables, each counted up to a limit. A count that cannot be
 * read is reported as the limit: an unknown backlog is not a clean one.
 */
async function countBacklog(db: DatabaseAdapter): Promise<{ total: number; failed: boolean }> {
  let total = 0;
  let failed = false;
  for (const target of PURGE_TABLES) {
    try {
      const [row] = await db.query<{ count: number }>(
        `select count(*)::int as count
           from (
             select 1
               from public.${target.table}
              where created_at < now() - make_interval(days => $1)
              limit $2
           ) due`,
        [ADS_RETENTION_DAYS, BACKLOG_COUNT_LIMIT],
      );
      total += Number(row?.count ?? 0);
    } catch (error) {
      total += BACKLOG_COUNT_LIMIT;
      failed = true;
      logger.error(
        {
          event: 'ads_backlog_uncounted',
          table: target.table,
          errorKind: error instanceof Error ? error.name : 'unknown',
        },
        '[ads] the purge backlog could not be counted; it is reported as full',
      );
    }
  }
  return { total, failed };
}

/**
 * The day's backlog as a total, for the admin panel. The last run of the day wins. It belongs to no
 * arm and holds no user: a failure to write it is reported and never changes the purge.
 */
async function recordBacklog(db: DatabaseAdapter, backlog: number): Promise<boolean> {
  try {
    await db.query(
      `insert into public.ad_metrics_daily (day, arm, metric, value)
       values ((now() at time zone 'utc')::date, $1, $2, $3::double precision)
       on conflict (day, arm, metric) do update set value = excluded.value`,
      [AD_METRIC_ARM_ALL, AD_PURGE_BACKLOG_METRIC, backlog],
    );
    return true;
  } catch (error) {
    logger.error(
      {
        event: 'ads_backlog_unrecorded',
        errorKind: error instanceof Error ? error.name : 'unknown',
      },
      '[ads] the purge backlog total could not be written',
    );
    return false;
  }
}

/** Postgres's "relation does not exist": the ads migration is not applied on this database yet. */
function tablesAreAbsent(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '42P01'
  );
}

/**
 * Rolls completed days and the holdout cohorts up, then deletes every per-user row past the window.
 * The purge is unconditional: a rollup that fails is logged and the purge still
 * runs, so a defect in the totals can never extend how long a person's rows
 * are kept. Each step has its own failure handling, reported in `failures`,
 * and the whole run its own time budget.
 */
export async function runAdsRetention(
  db: DatabaseAdapter,
  options: { budgetMs: number; now?: () => number },
): Promise<AdsRetentionResult> {
  const now = options.now ?? Date.now;
  const deadline = now() + options.budgetMs;
  const purged = { ad_events: 0, ad_decisions: 0, ad_turn_facts: 0 };
  let rolledUpRows = 0;
  let cohortRows = 0;
  let remaining = false;
  const failures: AdsRetentionFailure[] = [];

  try {
    rolledUpRows = await rollUpAdMetrics(db);
  } catch (error) {
    if (tablesAreAbsent(error)) {
      logger.info(
        { event: 'ads_retention_skipped' },
        '[ads] ads tables are not present; nothing to age out',
      );
      return { rolledUpRows, cohortRows, purged, remaining, backlog: 0, failures };
    }
    failures.push('rollup');
    logger.error(
      { event: 'ads_rollup_failed', errorKind: error instanceof Error ? error.name : 'unknown' },
      '[ads] the daily totals could not be rolled up; the purge still runs',
    );
  }

  // Before the purge, which deletes the decision rows a cohort is built from.
  try {
    cohortRows = await rollUpAdCohorts(db, now);
  } catch (error) {
    failures.push('cohorts');
    logger.error(
      { event: 'ads_cohorts_failed', errorKind: error instanceof Error ? error.name : 'unknown' },
      '[ads] the cohort totals could not be rolled up; the purge still runs',
    );
  }

  // One batch per table per round, so a long backlog in one table cannot use the whole budget
  // and leave the others unpurged. A table leaves the rotation when a batch comes back short.
  let rotation: Array<(typeof PURGE_TABLES)[number]> = [...PURGE_TABLES];
  while (rotation.length > 0) {
    const next: typeof rotation = [];
    for (const target of rotation) {
      if (now() > deadline) {
        remaining = true;
        next.push(target);
        continue;
      }
      try {
        const count = await purgeBatch(db, target);
        purged[target.table] += count;
        if (count >= PURGE_BATCH) next.push(target);
      } catch (error) {
        remaining = true;
        failures.push(`purge:${target.table}`);
        logger.error(
          {
            event: 'ads_purge_failed',
            table: target.table,
            errorKind: error instanceof Error ? error.name : 'unknown',
          },
          '[ads] expired ads rows could not be purged',
        );
      }
    }
    if (now() > deadline) break;
    rotation = next;
  }

  let backlog = 0;
  if (remaining || rotation.length > 0) {
    const counted = await countBacklog(db);
    backlog = counted.total;
    if (counted.failed) failures.push('backlog_count');
  }
  if (backlog > 0) remaining = true;
  if (!(await recordBacklog(db, backlog))) failures.push('backlog_record');
  return { rolledUpRows, cohortRows, purged, remaining, backlog, failures };
}

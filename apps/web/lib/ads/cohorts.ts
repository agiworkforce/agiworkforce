import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { activityUserIds } from '@/features/admin/services/product-metrics';
import { ACTIVE_SUBSCRIPTION_STATUSES } from '@/lib/constants';

import { AD_ARMS, ADS_RETENTION_DAYS } from './constants';

/**
 * The holdout's retention and upgrade comparison, per arm: the people who
 * reached an eligible turn on one day (they hold a decision row that day), and
 * how many of them were active, and how many held a paid plan, N days later.
 * Ads defines neither measure itself. Activity is `activityUserIds` from
 * `features/admin/services/product-metrics.ts`, the same set that module's
 * retention uses, and a paid plan is the same entitled, non-free subscription
 * its conversion counts (`ACTIVE_SUBSCRIPTION_STATUSES`, `plan_tier <> 'free'`).
 * Upgrade figures mean nothing until upgrades open.
 *
 * It has to run before the 30-day purge: a cohort of day X is measured on
 * X + N + 1, when the window day has closed, and needs the decision rows of X.
 */
export const COHORT_WINDOWS_DAYS = [7, 28] as const;

const MS_PER_DAY = 86_400_000;

/** The cohort measured for one arm on one day. */
interface CohortRow {
  arm: string;
  cohort_size: number;
  retained: number;
  upgraded: number;
}

const COHORT_SQL = `
  with cohort as (
    select decision.arm, decision.user_id
      from public.ad_decisions decision
     where decision.created_at >= $1::timestamptz
       and decision.created_at < $2::timestamptz
     group by decision.arm, decision.user_id
  ), returned as (
    select distinct active.user_id
      from (
        ${activityUserIds('$3::timestamptz', '$4::timestamptz')}
      ) active
      join cohort on cohort.user_id = active.user_id
  ), paid as (
    select distinct subscription.user_id
      from public.subscriptions subscription
      join cohort on cohort.user_id = subscription.user_id
     where subscription.status = any($5::text[])
       and subscription.plan_tier <> 'free'
  )
  select cohort.arm,
         count(*)::int as cohort_size,
         count(returned.user_id)::int as retained,
         count(paid.user_id)::int as upgraded
    from cohort
    left join returned on returned.user_id = cohort.user_id
    left join paid on paid.user_id = cohort.user_id
   group by cohort.arm`;

const INSERT_SQL = `
  insert into public.ad_metrics_daily (day, arm, metric, value)
  select $1::date, metric.arm, metric.name, metric.value
    from unnest($2::text[], $3::text[], $4::double precision[]) as metric(arm, name, value)
  on conflict (day, arm, metric) do nothing
  returning 1`;

const dayString = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const startOfUtcDay = (ms: number): number => Math.floor(ms / MS_PER_DAY) * MS_PER_DAY;

function metricsFor(days: number, rows: readonly CohortRow[]) {
  const arms: string[] = [];
  const names: string[] = [];
  const values: number[] = [];
  for (const arm of AD_ARMS) {
    const row = rows.find((candidate) => candidate.arm === arm);
    const size = row?.cohort_size ?? 0;
    const entries: Array<[string, number | null]> = [
      [`cohort_size_d${days}`, size],
      [`retained_d${days}`, row?.retained ?? 0],
      [`upgraded_d${days}`, row?.upgraded ?? 0],
      [`retention_d${days}`, size > 0 ? (row?.retained ?? 0) / size : null],
      [`upgrade_rate_d${days}`, size > 0 ? (row?.upgraded ?? 0) / size : null],
    ];
    for (const [name, value] of entries) {
      if (value === null) continue;
      arms.push(arm);
      names.push(name);
      values.push(value);
    }
  }
  return { arms, names, values };
}

/**
 * Measures every cohort day whose window has closed and that no earlier run
 * recorded, once per day and window. Both arms are written for a measured day,
 * an empty one as zero, so a day with nobody in it is not measured again.
 * Returns the metric rows added.
 */
export async function rollUpAdCohorts(
  db: DatabaseAdapter,
  now: () => number = Date.now,
): Promise<number> {
  const today = startOfUtcDay(now());
  let added = 0;
  for (const days of COHORT_WINDOWS_DAYS) {
    const candidates: number[] = [];
    // The oldest day whose decision rows the 30-day purge has not yet taken.
    for (let offset = ADS_RETENTION_DAYS - 1; offset >= days + 1; offset -= 1) {
      candidates.push(today - offset * MS_PER_DAY);
    }
    const marker = `cohort_size_d${days}`;
    const done = await db.query<{ day: string | Date }>(
      `select distinct day
         from public.ad_metrics_daily
        where metric = $1
          and day = any($2::date[])`,
      [marker, candidates.map(dayString)],
    );
    const measured = new Set(done.map((row) => dayString(new Date(row.day).getTime())));
    for (const dayMs of candidates) {
      if (measured.has(dayString(dayMs))) continue;
      const rows = await db.query<CohortRow>(COHORT_SQL, [
        new Date(dayMs).toISOString(),
        new Date(dayMs + MS_PER_DAY).toISOString(),
        new Date(dayMs + days * MS_PER_DAY).toISOString(),
        new Date(dayMs + (days + 1) * MS_PER_DAY).toISOString(),
        [...ACTIVE_SUBSCRIPTION_STATUSES],
      ]);
      const { arms, names, values } = metricsFor(days, rows);
      added += (await db.query(INSERT_SQL, [dayString(dayMs), arms, names, values])).length;
    }
  }
  return added;
}

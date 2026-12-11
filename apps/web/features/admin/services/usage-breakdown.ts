import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { ACTIVE_SUBSCRIPTION_STATUSES } from '@/lib/constants';
import { getNeonDb } from '@/lib/server/neon-db';

import { GROUP_EXPRESSION, INFRASTRUCTURE_CAPABILITIES } from './economics-summary';
import type { Kpi } from './founder-kpis';
import { activityUserIds, retentionBounds } from './product-metrics';
import { countedAccount, platformAdminIds } from './stats-population';

/**
 * Aggregate usage statistics for the staff overview: how many distinct accounts
 * and how many requests, by plan, model, provider and surface, the free versus
 * paid split, and retention by plan. Every function returns counts only, never an
 * account id, an email or a row of conversation text, so the answer is safe to hand
 * to any role that may read statistics.
 *
 * Requests are the rows of `provider_cost_events`, the ledger every billed provider
 * call writes, minus the rows that allocate infrastructure cost to an account (a
 * monthly hosting or database share is not a request, and counting it would make
 * every account look active). `product_analytics_events` is not the source: it is
 * written only after the account consented, so it undercounts.
 */

export const USAGE_DIMENSIONS = ['plan', 'model', 'provider', 'surface'] as const;
export type UsageDimension = (typeof USAGE_DIMENSIONS)[number];

export function isUsageDimension(value: string): value is UsageDimension {
  return (USAGE_DIMENSIONS as readonly string[]).includes(value);
}

/** The longest window any statistic is read over, in days. */
export const MAX_STATISTICS_WINDOW_DAYS = 90;
export const DEFAULT_STATISTICS_WINDOW_DAYS = 30;
const USAGE_ROW_LIMIT = 25;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const FREE_PLAN = 'free';
const RETENTION_HORIZONS = [1, 7, 30] as const;

export interface StatisticsWindow {
  readonly from: Date;
  readonly to: Date;
  readonly days: number;
}

/** A whole number of days between 1 and the maximum, ending at `now`; anything else becomes the default. */
export function statisticsWindow(
  requestedDays: number | null | undefined,
  now: Date = new Date(),
): StatisticsWindow {
  const days =
    typeof requestedDays === 'number' && Number.isFinite(requestedDays) && requestedDays >= 1
      ? Math.min(Math.floor(requestedDays), MAX_STATISTICS_WINDOW_DAYS)
      : DEFAULT_STATISTICS_WINDOW_DAYS;
  return { from: new Date(now.getTime() - days * MS_PER_DAY), to: now, days };
}

type SqlScalar = string | number | null | undefined;

function toCount(value: SqlScalar): number {
  const parsed = typeof value === 'string' ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : 0;
}

export interface UsageRow {
  readonly key: string;
  readonly users: number;
  readonly requests: number;
}

export interface UsageBreakdown {
  readonly dimension: UsageDimension;
  readonly rows: readonly UsageRow[];
  /** Distinct accounts and requests over the whole window, not the sum of the rows. */
  readonly totalUsers: number;
  readonly totalRequests: number;
  /** True when more groups exist than the rows returned. */
  readonly truncated: boolean;
}

/**
 * A paid plan counts only while the subscription is entitled, so an expired or
 * cancelled row reads as free, which is what the account is served.
 */
function planExpression(statusesParam: string): string {
  return `coalesce(case when s.status = any(${statusesParam}::text[]) then s.plan_tier end, '${FREE_PLAN}')`;
}

function usageQuery(dimension: UsageDimension): string {
  const adminIdsParam = dimension === 'plan' ? '$5' : '$4';
  const planJoin =
    dimension === 'plan' ? 'left join public.subscriptions s on s.user_id = e.user_id' : '';
  const groupKey = dimension === 'plan' ? planExpression('$4') : GROUP_EXPRESSION[dimension];
  return `with usage as (
      select ${groupKey} as group_key, e.user_id
        from public.provider_cost_events e
        ${planJoin}
       where e.occurred_at >= $1 and e.occurred_at < $2
         and e.capability <> all($3::text[])
         and ${countedAccount('e.user_id', adminIdsParam)}
    )
    select group_key, count(*) as requests, count(distinct user_id) as users
      from usage
     group by group_key
     order by requests desc, group_key
     limit ${USAGE_ROW_LIMIT + 1}`;
}

const USAGE_TOTALS_QUERY = `select count(*) as requests, count(distinct user_id) as users
  from public.provider_cost_events e
 where e.occurred_at >= $1 and e.occurred_at < $2
   and e.capability <> all($3::text[])
   and ${countedAccount('e.user_id', '$4')}`;

/** Distinct accounts and requests by one dimension, largest first; empty when nothing was requested. */
export async function readUsageBreakdown(
  dimension: UsageDimension,
  window: Pick<StatisticsWindow, 'from' | 'to'>,
  db: DatabaseAdapter = getNeonDb(),
): Promise<Kpi<UsageBreakdown>> {
  const adminIds = platformAdminIds();
  const base = [window.from.toISOString(), window.to.toISOString(), INFRASTRUCTURE_CAPABILITIES];
  const params =
    dimension === 'plan' ? [...base, ACTIVE_SUBSCRIPTION_STATUSES, adminIds] : [...base, adminIds];

  const [rows, totals] = await Promise.all([
    db.query<{ group_key: string | null; requests: SqlScalar; users: SqlScalar }>(
      usageQuery(dimension),
      params,
    ),
    db.query<{ requests: SqlScalar; users: SqlScalar }>(USAGE_TOTALS_QUERY, [...base, adminIds]),
  ]);

  const totalRequests = toCount(totals[0]?.requests);
  if (totalRequests === 0) return { state: 'empty' };

  return {
    state: 'value',
    value: {
      dimension,
      rows: rows.slice(0, USAGE_ROW_LIMIT).map((row) => ({
        key: row.group_key ?? 'unknown',
        users: toCount(row.users),
        requests: toCount(row.requests),
      })),
      totalUsers: toCount(totals[0]?.users),
      totalRequests,
      truncated: rows.length > USAGE_ROW_LIMIT,
    },
  };
}

/**
 * The advisory client dimensions (D-2026-12-08-14): the device class and operating-system
 * family stored beside each product analytics event. They are read from `product_analytics_events`
 * and not from the cost ledger, so the population differs from every breakdown above: only
 * accounts that consented to product analytics, and only events a request raised (client-reported
 * events), since an event raised on the server has no request to read. Rows written before the
 * columns existed, and events with nothing established, count as `unknown`.
 */
export const CLIENT_DIMENSIONS = ['deviceClass', 'os'] as const;
export type ClientDimension = (typeof CLIENT_DIMENSIONS)[number];

export function isClientDimension(value: string): value is ClientDimension {
  return (CLIENT_DIMENSIONS as readonly string[]).includes(value);
}

const CLIENT_COLUMN: Record<ClientDimension, string> = {
  deviceClass: 'client_device_class',
  os: 'client_os',
};

export interface ClientBreakdown {
  readonly dimension: ClientDimension;
  readonly rows: readonly {
    readonly key: string;
    readonly users: number;
    readonly events: number;
  }[];
  /** Distinct accounts and events over the whole window, not the sum of the rows. */
  readonly totalUsers: number;
  readonly totalEvents: number;
}

function clientQuery(dimension: ClientDimension): string {
  const column = CLIENT_COLUMN[dimension];
  return `select coalesce(${column}, 'unknown') as group_key,
         count(*) as events, count(distinct user_id) as users
    from public.product_analytics_events
   where occurred_at >= $1 and occurred_at < $2 and user_id is not null
     and ${countedAccount('product_analytics_events.user_id', '$3')}
   group by 1
   order by events desc, group_key`;
}

const CLIENT_TOTALS_QUERY = `select count(*) as events, count(distinct user_id) as users
  from public.product_analytics_events
 where occurred_at >= $1 and occurred_at < $2 and user_id is not null
   and ${countedAccount('product_analytics_events.user_id', '$3')}`;

/** Distinct consented accounts and events by device class or operating system; empty when there are none. */
export async function readClientBreakdown(
  dimension: ClientDimension,
  window: Pick<StatisticsWindow, 'from' | 'to'>,
  db: DatabaseAdapter = getNeonDb(),
): Promise<Kpi<ClientBreakdown>> {
  const params = [window.from.toISOString(), window.to.toISOString(), platformAdminIds()];
  const [rows, totals] = await Promise.all([
    db.query<{ group_key: string | null; events: SqlScalar; users: SqlScalar }>(
      clientQuery(dimension),
      params,
    ),
    db.query<{ events: SqlScalar; users: SqlScalar }>(CLIENT_TOTALS_QUERY, params),
  ]);
  const totalEvents = toCount(totals[0]?.events);
  if (totalEvents === 0) return { state: 'empty' };
  return {
    state: 'value',
    value: {
      dimension,
      rows: rows.map((row) => ({
        key: row.group_key ?? 'unknown',
        users: toCount(row.users),
        events: toCount(row.events),
      })),
      totalUsers: toCount(totals[0]?.users),
      totalEvents,
    },
  };
}

export interface FreePaidCounts {
  readonly free: number;
  readonly paid: number;
}

export interface FreePaidSplit {
  /** Every account that exists. */
  readonly accounts: Kpi<FreePaidCounts>;
  /** Accounts that did something in the window, by the plan they hold now. */
  readonly active: Kpi<FreePaidCounts>;
}

const FREE_PAID_QUERY = `with active as (
    select distinct user_id
      from (
        ${activityUserIds('$1', '$2', '$4')}
      ) a
     where user_id is not null
  ),
  paid as (
    select distinct user_id
      from public.subscriptions
     where status = any($3::text[]) and plan_tier <> '${FREE_PLAN}'
       and ${countedAccount('subscriptions.user_id', '$4')}
  )
  select
    (select count(*) from public.profiles where ${countedAccount('profiles.id', '$4')}) as accounts,
    (select count(*) from public.profiles p where p.id in (select user_id from paid)) as paid_accounts,
    (select count(*) from active) as active_total,
    (select count(*) from active where user_id in (select user_id from paid)) as active_paid`;

/** The free versus paid split of all accounts and of the accounts that were active in the window. */
export async function readFreePaidSplit(
  window: Pick<StatisticsWindow, 'from' | 'to'>,
  db: DatabaseAdapter = getNeonDb(),
): Promise<FreePaidSplit> {
  const [row] = await db.query<{
    accounts: SqlScalar;
    paid_accounts: SqlScalar;
    active_total: SqlScalar;
    active_paid: SqlScalar;
  }>(FREE_PAID_QUERY, [
    window.from.toISOString(),
    window.to.toISOString(),
    ACTIVE_SUBSCRIPTION_STATUSES,
    platformAdminIds(),
  ]);
  const accounts = toCount(row?.accounts);
  const paidAccounts = toCount(row?.paid_accounts);
  const activeTotal = toCount(row?.active_total);
  const activePaid = toCount(row?.active_paid);
  return {
    accounts:
      accounts === 0
        ? { state: 'empty' }
        : { state: 'value', value: { free: accounts - paidAccounts, paid: paidAccounts } },
    active:
      activeTotal === 0
        ? { state: 'empty' }
        : { state: 'value', value: { free: activeTotal - activePaid, paid: activePaid } },
  };
}

export interface RetentionCell {
  readonly cohort: number;
  readonly returned: number;
  /** Null when the cohort is empty: there is nothing to measure, which is not 0%. */
  readonly rate: number | null;
}

export interface PlanRetention {
  readonly plan: string;
  readonly d1: RetentionCell;
  readonly d7: RetentionCell;
  readonly d30: RetentionCell;
}

/**
 * The same cohorts and the same definition of "came back" as the headline D1, D7
 * and D30 in the product metrics (one signup day, measured on the day it closes), cut by the
 * plan the account holds now. A plan is read at query time because the subscription
 * row is overwritten on every change, so an account that upgraded last week is
 * counted under its paid plan for a cohort that signed up free.
 */
const RETENTION_BY_PLAN_QUERY = `with cohort as (
    select p.id, ${planExpression('$5')} as plan
      from public.profiles p
      left join public.subscriptions s on s.user_id = p.id
     where p.created_at >= $1 and p.created_at < $2
       and ${countedAccount('p.id', '$6')}
  ),
  returned as (
    select distinct a.user_id
      from (
        ${activityUserIds('$3', '$4', '$6')}
      ) a
      join cohort c on c.id = a.user_id
  )
  select c.plan, count(*) as cohort_size, count(r.user_id) as returned_users
    from cohort c
    left join returned r on r.user_id = c.id
   group by c.plan`;

function cell(cohort: number, returned: number): RetentionCell {
  return { cohort, returned, rate: cohort === 0 ? null : returned / cohort };
}

/** D1, D7 and D30 retention by plan; empty when none of the three cohorts has an account. */
export async function readRetentionByPlan(
  to: Date,
  db: DatabaseAdapter = getNeonDb(),
): Promise<Kpi<PlanRetention[]>> {
  const adminIds = platformAdminIds();
  const perHorizon = await Promise.all(
    RETENTION_HORIZONS.map(async (days) => {
      const bounds = retentionBounds(to, days);
      const rows = await db.query<{
        plan: string;
        cohort_size: SqlScalar;
        returned_users: SqlScalar;
      }>(RETENTION_BY_PLAN_QUERY, [
        bounds.cohortStart.toISOString(),
        bounds.cohortEnd.toISOString(),
        bounds.windowStart.toISOString(),
        bounds.windowEnd.toISOString(),
        ACTIVE_SUBSCRIPTION_STATUSES,
        adminIds,
      ]);
      return new Map(
        rows.map((row) => [row.plan, cell(toCount(row.cohort_size), toCount(row.returned_users))]),
      );
    }),
  );

  const plans = [...new Set(perHorizon.flatMap((byPlan) => [...byPlan.keys()]))].sort();
  if (plans.length === 0) return { state: 'empty' };
  const empty = cell(0, 0);
  const [d1, d7, d30] = perHorizon;
  return {
    state: 'value',
    value: plans.map((plan) => ({
      plan,
      d1: d1?.get(plan) ?? empty,
      d7: d7?.get(plan) ?? empty,
      d30: d30?.get(plan) ?? empty,
    })),
  };
}

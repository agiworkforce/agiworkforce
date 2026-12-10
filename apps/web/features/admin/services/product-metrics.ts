import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  BILLING_PLAN_PRICING,
  MICROUSD_PER_CENT,
  MICROUSD_PER_USD,
  isBillingPlanTier,
  type ProductMetricKey,
  type ProductMetricValue,
} from '@agiworkforce/types';

import { ACTIVE_SUBSCRIPTION_STATUSES } from '@/lib/constants';
import { getNeonDb } from '@/lib/server/neon-db';
import { logger } from '@/lib/logger';
import { readSettingStrict } from '@/lib/server/settings-registry';
import { readEconomicsSummary } from '@/features/admin/services/economics-summary';

import { countedAccount, platformAdminIds } from './stats-population';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MONTHS_PER_YEAR = 12;
const SUPPORT_ADJUSTMENT_KIND = 'support_adjustment';
const PAID_SUBSCRIBERS_METRIC: ProductMetricKey = 'paid_subscribers';

export interface ProductMetricsInput {
  readonly from: Date;
  readonly to: Date;
  readonly db?: DatabaseAdapter;
}

export interface ProductMetricsSummary {
  readonly from: string;
  readonly to: string;
  readonly metrics: readonly ProductMetricValue[];
}

function toNumber(value: string | number | null | undefined): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value !== 'string' || value.trim() === '') return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function measure(
  metric: ProductMetricKey,
  numerator: number,
  denominator: number,
): ProductMetricValue {
  return {
    metric,
    numerator,
    denominator,
    value: denominator === 0 ? null : numerator / denominator,
  };
}

function absolute(metric: ProductMetricKey, numerator: number): ProductMetricValue {
  return { metric, numerator, denominator: 0, value: numerator };
}

/**
 * An account is active when it did something in the product, whichever record
 * of it the surface writes: an analytics event, a message it sent, or a billed
 * provider call. The analytics stream alone reads zero for an account that chats
 * from a surface or a consent state that emits no events, though it plainly used
 * the product. This is the one definition of activity: the user ids over
 * `product_analytics_events.occurred_at`, `web_messages.created_at` (role
 * 'user', owner from `web_conversations.user_id`) and
 * `provider_cost_events.occurred_at`, each within [from, to), where `from` and
 * `to` name the query parameters that bound the window.
 */
export function activityUserIds(from: string, to: string, adminIdsParam?: string): string {
  const union = activityUnion(from, to);
  if (!adminIdsParam) return union;
  return `select activity.user_id
      from (
        ${union}
      ) activity
     where ${countedAccount('activity.user_id', adminIdsParam)}`;
}

function activityUnion(from: string, to: string): string {
  return `select user_id
      from public.product_analytics_events
     where user_id is not null
       and occurred_at >= ${from} and occurred_at < ${to}
    union all
    select c.user_id
      from public.web_messages m
      join public.web_conversations c on c.id = m.conversation_id
     where m.role = 'user'
       and m.created_at >= ${from} and m.created_at < ${to}
    union all
    select user_id
      from public.provider_cost_events
     where user_id is not null
       and occurred_at >= ${from} and occurred_at < ${to}`;
}

/**
 * The one definition of "holds a paid plan": the user id of every entitled, non-free subscription
 * row, one per row. `statuses` names the query parameter that carries `ACTIVE_SUBSCRIPTION_STATUSES`
 * (for example `$3::text[]`). Conversion counts these rows and the ads holdout's upgrade measure
 * counts their owners, so both read it from here and neither restates the rule.
 */
export function paidSubscriptionUserIds(statuses: string): string {
  return `select s.user_id
      from public.subscriptions s
     where s.status = any(${statuses}) and s.plan_tier <> 'free'`;
}

const ACTIVE_USERS_QUERY = `select count(distinct user_id) as users
  from (
    ${activityUserIds('$1', '$2', '$3')}
  ) counted`;

async function activeUsers(db: DatabaseAdapter, from: Date, to: Date): Promise<number> {
  const rows = await db.query<{ users: string | number }>(ACTIVE_USERS_QUERY, [
    from.toISOString(),
    to.toISOString(),
    platformAdminIds(),
  ]);
  return toNumber(rows[0]?.users);
}

/** Distinct accounts with any product event in the day, 7 days and 30 days ending at `to`. */
export async function readActiveAccounts(
  to: Date,
  db: DatabaseAdapter = getNeonDb(),
): Promise<{ daily: number; weekly: number; monthly: number }> {
  const [daily, weekly, monthly] = await Promise.all([
    activeUsers(db, new Date(to.getTime() - MS_PER_DAY), to),
    activeUsers(db, new Date(to.getTime() - 7 * MS_PER_DAY), to),
    activeUsers(db, new Date(to.getTime() - 30 * MS_PER_DAY), to),
  ]);
  return { daily, weekly, monthly };
}

/**
 * A cohort is the accounts created on one day, and the day is chosen so the
 * window it is measured over has already closed: measuring D30 against a cohort
 * that signed up yesterday would report a retention of zero that is really an
 * absence of elapsed time.
 */
const RETENTION_QUERY = `with cohort as (
    select id
      from public.profiles
     where created_at >= $1 and created_at < $2
       and ${countedAccount('profiles.id', '$5')}
  ),
  returned as (
    select distinct a.user_id
      from (
        ${activityUserIds('$3', '$4', '$5')}
      ) a
      join cohort c on c.id = a.user_id
  )
  select
    (select count(*) from cohort) as cohort_size,
    (select count(*) from returned) as returned_users`;

/** The cohort day and the day it is measured on for a D`days` retention that ends at `to`. */
export function retentionBounds(
  to: Date,
  days: number,
): { cohortStart: Date; cohortEnd: Date; windowStart: Date; windowEnd: Date } {
  const cohortStart = new Date(to.getTime() - (days + 1) * MS_PER_DAY);
  const cohortEnd = new Date(cohortStart.getTime() + MS_PER_DAY);
  const windowStart = new Date(cohortStart.getTime() + days * MS_PER_DAY);
  const windowEnd = new Date(windowStart.getTime() + MS_PER_DAY);
  return { cohortStart, cohortEnd, windowStart, windowEnd };
}

async function retention(
  db: DatabaseAdapter,
  metric: ProductMetricKey,
  to: Date,
  days: number,
): Promise<ProductMetricValue> {
  const { cohortStart, cohortEnd, windowStart, windowEnd } = retentionBounds(to, days);

  const rows = await db.query<{
    cohort_size: string | number;
    returned_users: string | number;
  }>(RETENTION_QUERY, [
    cohortStart.toISOString(),
    cohortEnd.toISOString(),
    windowStart.toISOString(),
    windowEnd.toISOString(),
    platformAdminIds(),
  ]);
  return measure(metric, toNumber(rows[0]?.returned_users), toNumber(rows[0]?.cohort_size));
}

const CONVERSION_QUERY = `with signups as (
    select id from public.profiles
     where created_at >= $1 and created_at < $2
       and ${countedAccount('profiles.id', '$4')}
  )
  select
    (select count(*) from signups) as signups,
    (select count(*)
       from (
         ${paidSubscriptionUserIds('$3::text[]')}
       ) paid
       join signups g on g.id = paid.user_id) as converted`;

const CHURN_QUERY = `select count(*) as churned
  from public.subscriptions
 where canceled_at >= $1 and canceled_at < $2
   and ${countedAccount('subscriptions.user_id', '$3')}`;

const PAID_SUBSCRIBERS_QUERY = `select count(*) as subscribers
  from public.subscriptions
 where status = any($1::text[]) and plan_tier <> 'free'
   and ${countedAccount('subscriptions.user_id', '$2')}`;

const PLAN_MIX_QUERY = `select plan_tier, count(*) as subscribers
  from public.subscriptions
 where status = any($1::text[]) and plan_tier <> 'free'
   and ${countedAccount('subscriptions.user_id', '$2')}
 group by plan_tier`;

/** Entitled subscriptions on a paid plan, by plan, largest first. */
export async function readPaidPlanMix(
  db: DatabaseAdapter = getNeonDb(),
): Promise<Array<{ plan: string; count: number }>> {
  const rows = await db.query<{ plan_tier: string | null; subscribers: string | number }>(
    PLAN_MIX_QUERY,
    [ACTIVE_SUBSCRIPTION_STATUSES, platformAdminIds()],
  );
  return rows
    .filter((row): row is { plan_tier: string; subscribers: string | number } => !!row.plan_tier)
    .map((row) => ({ plan: row.plan_tier, count: toNumber(row.subscribers) }))
    .sort((a, b) => b.count - a.count || a.plan.localeCompare(b.plan));
}

const PLAN_CHANGE_QUERY = `select
    properties ->> 'planTier' as plan_tier,
    properties ->> 'previousPlanTier' as previous_plan_tier,
    count(*) as changes
  from public.product_analytics_events
 where event_name = 'plan_changed'
   and occurred_at >= $1 and occurred_at < $2
   and ${countedAccount('product_analytics_events.user_id', '$3')}
 group by 1, 2`;

const SUPPORT_COST_QUERY = `select coalesce(sum(amount_cents), 0) as amount_cents
  from public.cogs_adjustments
 where occurred_at >= $1 and occurred_at < $2 and kind = $3
   and ${countedAccount('cogs_adjustments.user_id', '$4')}`;

const SNAPSHOT_QUERY = `select numerator
  from public.product_metric_days
 where metric = $1 and scope = 'all' and metric_day = $2::date`;

const SUBSCRIBER_SNAPSHOT_INSERT = `insert into public.product_metric_days
    (metric_day, metric, scope, numerator, denominator, value, computed_at)
  values ($1::date, $2, 'all', $3, 0, $3, now())
  on conflict (metric_day, metric, scope) do nothing`;

const QUALITY_QUERY = `select
    event_name,
    outcome,
    coalesce((properties ->> 'attempt')::int, 1) as attempt,
    count(*) as events
  from public.product_analytics_events
 where occurred_at >= $1 and occurred_at < $2
   and ${countedAccount('product_analytics_events.user_id', '$3')}
 group by 1, 2, 3`;

function monthlyPriceMicrousd(planTier: string | null | undefined): number {
  if (!planTier || !isBillingPlanTier(planTier)) return 0;
  const pricing = BILLING_PLAN_PRICING[planTier];
  return 'monthlyPriceUsd' in pricing ? pricing.monthlyPriceUsd * MICROUSD_PER_USD : 0;
}

interface QualityRow {
  event_name: string;
  outcome: string | null;
  attempt: number | string | null;
  events: string | number;
}

interface QualityRate {
  readonly metric: ProductMetricKey;
  readonly numeratorEvent: string;
  readonly denominatorEvent: string;
  readonly outcomes?: readonly string[];
  readonly retriesOnly?: boolean;
}

const QUALITY_RATES: readonly QualityRate[] = [
  {
    metric: 'regenerate_rate',
    numeratorEvent: 'response_regenerated',
    denominatorEvent: 'assistant_response',
  },
  {
    metric: 'stop_rate',
    numeratorEvent: 'generation_stopped',
    denominatorEvent: 'assistant_response',
  },
  {
    metric: 'tool_failure_rate',
    numeratorEvent: 'tool_call',
    denominatorEvent: 'tool_call',
    outcomes: ['failed'],
  },
  {
    metric: 'tool_retry_rate',
    numeratorEvent: 'tool_call',
    denominatorEvent: 'tool_call',
    retriesOnly: true,
  },
  {
    metric: 'citation_failure_rate',
    numeratorEvent: 'citation_rendered',
    denominatorEvent: 'citation_rendered',
    outcomes: ['failed'],
  },
  {
    metric: 'file_failure_rate',
    numeratorEvent: 'file_processed',
    denominatorEvent: 'file_processed',
    outcomes: ['failed'],
  },
  {
    metric: 'code_acceptance_rate',
    numeratorEvent: 'code_suggestion_resolved',
    denominatorEvent: 'code_suggestion_resolved',
    outcomes: ['accepted'],
  },
  {
    metric: 'work_completion_rate',
    numeratorEvent: 'work_run_finished',
    denominatorEvent: 'work_run_finished',
    outcomes: ['succeeded'],
  },
  {
    metric: 'research_completion_rate',
    numeratorEvent: 'research_run_finished',
    denominatorEvent: 'research_run_finished',
    outcomes: ['succeeded'],
  },
  {
    metric: 'browser_success_rate',
    numeratorEvent: 'browser_action_finished',
    denominatorEvent: 'browser_action_finished',
    outcomes: ['succeeded'],
  },
  {
    metric: 'remote_success_rate',
    numeratorEvent: 'remote_action_finished',
    denominatorEvent: 'remote_action_finished',
    outcomes: ['succeeded'],
  },
];

export function qualityMetrics(rows: readonly QualityRow[]): ProductMetricValue[] {
  return QUALITY_RATES.map((rate) => {
    let numerator = 0;
    let denominator = 0;
    for (const row of rows) {
      const count = toNumber(row.events);
      if (row.event_name === rate.denominatorEvent) denominator += count;
      if (row.event_name !== rate.numeratorEvent) continue;
      if (rate.retriesOnly) {
        if (toNumber(row.attempt) > 1) numerator += count;
        continue;
      }
      if (rate.outcomes && !rate.outcomes.includes(row.outcome ?? '')) continue;
      numerator += count;
    }
    return measure(rate.metric, numerator, denominator);
  });
}

async function readSnapshot(
  db: DatabaseAdapter,
  metric: string,
  observedOn: Date,
): Promise<number | null> {
  const rows = await db.query<{ numerator: string | number }>(SNAPSHOT_QUERY, [
    metric,
    observedOn.toISOString(),
  ]);
  return rows.length === 0 ? null : toNumber(rows[0]?.numerator);
}

/**
 * Every figure here is measured from rows the product already holds: the event
 * stream for engagement and quality, `profiles` and `subscriptions` for the
 * funnel, and the economics summary for revenue and COGS. Nothing is modelled,
 * assumed or carried over from a spreadsheet, and a metric whose denominator is
 * zero reports null rather than a number that would read as a result.
 */
export async function readProductMetrics(
  input: ProductMetricsInput,
): Promise<ProductMetricsSummary> {
  const db = input.db ?? getNeonDb();
  const { from, to } = input;
  const statuses = ACTIVE_SUBSCRIPTION_STATUSES;
  const adminIds = platformAdminIds();

  const [daily, weekly, monthly] = await Promise.all([
    activeUsers(db, new Date(to.getTime() - MS_PER_DAY), to),
    activeUsers(db, new Date(to.getTime() - 7 * MS_PER_DAY), to),
    activeUsers(db, new Date(to.getTime() - 30 * MS_PER_DAY), to),
  ]);

  const [d1, d7, d30] = await Promise.all([
    retention(db, 'retention_d1', to, 1),
    retention(db, 'retention_d7', to, 7),
    retention(db, 'retention_d30', to, 30),
  ]);

  const [conversionRows, churnRows, planMixRows, planChangeRows, supportRows] = await Promise.all([
    db.query<{ signups: string | number; converted: string | number }>(CONVERSION_QUERY, [
      from.toISOString(),
      to.toISOString(),
      statuses,
      adminIds,
    ]),
    db.query<{ churned: string | number }>(CHURN_QUERY, [
      from.toISOString(),
      to.toISOString(),
      adminIds,
    ]),
    db.query<{ plan_tier: string | null; subscribers: string | number }>(PLAN_MIX_QUERY, [
      statuses,
      adminIds,
    ]),
    db.query<{
      plan_tier: string | null;
      previous_plan_tier: string | null;
      changes: string | number;
    }>(PLAN_CHANGE_QUERY, [from.toISOString(), to.toISOString(), adminIds]),
    db.query<{ amount_cents: string | number }>(SUPPORT_COST_QUERY, [
      from.toISOString(),
      to.toISOString(),
      SUPPORT_ADJUSTMENT_KIND,
      adminIds,
    ]),
  ]);

  const subscribersAtStart = (await readSnapshot(db, PAID_SUBSCRIBERS_METRIC, from)) ?? 0;

  let mrrMicrousd = 0;
  for (const row of planMixRows) {
    mrrMicrousd += monthlyPriceMicrousd(row.plan_tier) * toNumber(row.subscribers);
  }

  let expansionMicrousd = 0;
  for (const row of planChangeRows) {
    const delta =
      monthlyPriceMicrousd(row.plan_tier) - monthlyPriceMicrousd(row.previous_plan_tier);
    if (delta > 0) expansionMicrousd += delta * toNumber(row.changes);
  }

  const economics = await readEconomicsSummary({ from, to, groupBy: 'total', db });
  const revenueMicrousd = economics.totals.revenue?.cashMicrousd ?? 0;
  const cogsMicrousd = economics.totals.cogs.totalMicrousd;
  const supportCostMicrousd = toNumber(supportRows[0]?.amount_cents) * MICROUSD_PER_CENT;

  const qualityRows = await db.query<QualityRow>(QUALITY_QUERY, [
    from.toISOString(),
    to.toISOString(),
    adminIds,
  ]);

  return {
    from: from.toISOString(),
    to: to.toISOString(),
    metrics: [
      absolute('dau', daily),
      absolute('wau', weekly),
      absolute('mau', monthly),
      d1,
      d7,
      d30,
      measure(
        'paid_conversion',
        toNumber(conversionRows[0]?.converted),
        toNumber(conversionRows[0]?.signups),
      ),
      measure('churn', toNumber(churnRows[0]?.churned), subscribersAtStart),
      measure('expansion', expansionMicrousd, mrrMicrousd),
      absolute('arr_microusd', mrrMicrousd * MONTHS_PER_YEAR),
      measure('arpu_microusd', revenueMicrousd, monthly),
      measure('gross_margin', revenueMicrousd - cogsMicrousd, revenueMicrousd),
      absolute('support_cost_microusd', supportCostMicrousd),
      ...qualityMetrics(qualityRows),
    ],
  };
}

export interface ProductMetricRollupResult {
  readonly day: string;
  readonly written: number;
  readonly purged: number;
  /** True when the retention window could not be read, so no event was deleted. */
  readonly purgeSkipped?: boolean;
}

/**
 * The daily snapshot exists because `subscriptions` holds one row per account
 * and overwrites it: without a snapshot, how many accounts were paying
 * yesterday is gone today, and churn has no denominator. It also lets the raw
 * event stream be purged on a short window without losing the series.
 *
 * The paid count is a live observation, so it is filed under the UTC day it was
 * observed on, which is the opening of that day, and the first observation of a
 * day is kept. Filing it under the day that had just closed would make it the
 * closing count of that day, and a repeat run would replace it with a later one.
 */
export async function rollUpProductMetrics(
  now: Date,
  db: DatabaseAdapter = getNeonDb(),
): Promise<ProductMetricRollupResult> {
  const dayEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dayStart = new Date(dayEnd.getTime() - MS_PER_DAY);
  const day = dayStart.toISOString().slice(0, 10);
  const observedDay = dayEnd.toISOString().slice(0, 10);

  const subscriberRows = await db.query<{ subscribers: string | number }>(PAID_SUBSCRIBERS_QUERY, [
    ACTIVE_SUBSCRIPTION_STATUSES,
    platformAdminIds(),
  ]);
  const paidSubscribers = toNumber(subscriberRows[0]?.subscribers);
  const snapshotWritten = await db.execute(SUBSCRIBER_SNAPSHOT_INSERT, [
    observedDay,
    PAID_SUBSCRIBERS_METRIC,
    paidSubscribers,
  ]);

  const summary = await readProductMetrics({ from: dayStart, to: dayEnd, db });

  const rows = summary.metrics.map((metric) => ({
    metric: metric.metric as string,
    numerator: metric.numerator,
    denominator: metric.denominator,
    value: metric.value,
  }));

  for (const row of rows) {
    await db.execute(
      `insert into public.product_metric_days
         (metric_day, metric, scope, numerator, denominator, value, computed_at)
       values ($1::date, $2, 'all', $3, $4, $5, now())
       on conflict (metric_day, metric, scope) do update
          set numerator = excluded.numerator,
              denominator = excluded.denominator,
              value = excluded.value,
              computed_at = now()`,
      [day, row.metric, row.numerator, row.denominator, row.value],
    );
  }

  // The retention window is a registry setting, so the CEO may shorten it without a deploy.
  // Deleting is not undone, so the window is read strictly: if the store cannot be read or
  // the value is not valid, no event is deleted tonight and the sweep says so.
  const retention = await readSettingStrict('AGI_PRODUCT_ANALYTICS_RETENTION_DAYS');
  if (!retention) {
    logger.warn({ day }, 'Product analytics purge skipped: the retention window could not be read');
    return {
      day,
      written: rows.length + (snapshotWritten > 0 ? 1 : 0),
      purged: 0,
      purgeSkipped: true,
    };
  }
  const cutoff = new Date(dayEnd.getTime() - retention.value * MS_PER_DAY).toISOString();
  const purged = await db.execute(
    `delete from public.product_analytics_events where occurred_at < $1`,
    [cutoff],
  );

  return { day, written: rows.length + (snapshotWritten > 0 ? 1 : 0), purged };
}

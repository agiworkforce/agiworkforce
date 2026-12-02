import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { isFreeFundingClass, type FreeFundingClass } from '@/lib/billing/funding-class';
import { deploymentEnvironment } from '@/lib/config/runtime-environment';
import { logger } from '@/lib/logger';
import { pageOnCall, type PageOutcome } from '@/lib/server/incident/pager';

import { FREE_USAGE_FEATURES, type FreeUsageFeature } from './free-usage-constants';

export { FREE_USAGE_FEATURES, type FreeUsageFeature };

/**
 * The owner of Free managed-usage configuration.
 *
 * Run-time values (cohort switch, size, end date, per-account term, the
 * "existing accounts before" rule, provisional windows, kill switches, alert
 * thresholds) live in the one `free_usage_controls` row and the
 * `free_usage_budget_lines` rows (migrations 0439 and 0440). Admission reads
 * them in SQL inside the reservation transaction, so an operator change
 * applies to the next request with no deploy and no cache, and an unreadable
 * row refuses. The only deploy-time value is the default below.
 */

export const OUTSIDE_COHORT_MODES = ['waitlist_only', 'provisional_free'] as const;
export type OutsideCohortMode = (typeof OUTSIDE_COHORT_MODES)[number];

/**
 * What an account outside the early-access cohort gets while
 * `free_usage_controls.outside_cohort_mode` is null: the Free plan's own
 * allowance (owner decision 2026-12-01, migration 0462), limited per account.
 */
export const OUTSIDE_COHORT_DEFAULT_MODE: OutsideCohortMode = 'provisional_free';

/** How a Free request is paid for before the program decides who funds it. */
export type FreeRouteClass = 'metered' | 'provider_pool' | 'founder_promotion';

export const FREE_USAGE_REFUSAL_REASONS = [
  'waitlist',
  'cohort_paused',
  'cohort_ended',
  'member_expired',
  'member_revoked',
  'budget_exhausted',
  'budget_unconfigured',
  'public_budget_exhausted',
  'provisional_unconfigured',
  'provider_paused',
  'feature_paused',
  'network_limit',
  'controls_unavailable',
] as const;
export type FreeUsageRefusalReason = (typeof FREE_USAGE_REFUSAL_REASONS)[number];

export interface FreeUsageWindows {
  fiveHourBudgetMicrousd: number;
  weeklyBudgetMicrousd: number;
  monthlyBudgetMicrousd: number;
}

export type FreeUsageAdmission =
  | {
      admitted: true;
      fundingClass: FreeFundingClass;
      /** Largest hold the global budget lines allow; null for a route they do not meter. */
      ceilingMicrousd: number | null;
      /** Windows for this class; null means the plan's own Free windows. */
      windows: FreeUsageWindows | null;
      /** Why the account left the cohort, when it is admitted on the outside mode. */
      exitReason: FreeUsageRefusalReason | null;
      resetAt: string | null;
      /** Features switched off for Free; a turn refuses tool calls into them. */
      disabledFeatures: readonly FreeUsageFeature[];
      /** Provisional Free only: what one network may spend a UTC day across accounts. */
      networkDailyMicrousd: number | null;
    }
  | { admitted: false; reason: FreeUsageRefusalReason; resetAt: string | null };

interface AdmissionRow {
  decision: string | null;
  reason: string | null;
  funding_class: string | null;
  ceiling_microusd: number | string | null;
  five_hour_microusd: number | string | null;
  weekly_microusd: number | string | null;
  monthly_microusd: number | string | null;
  reset_at: string | Date | null;
  disabled_features?: string[] | null;
  network_daily_microusd?: number | string | null;
}

const FEATURE_SET: ReadonlySet<string> = new Set(FREE_USAGE_FEATURES);

const REFUSAL_REASON_SET: ReadonlySet<string> = new Set(FREE_USAGE_REFUSAL_REASONS);

function asReason(value: string | null): FreeUsageRefusalReason {
  return value !== null && REFUSAL_REASON_SET.has(value)
    ? (value as FreeUsageRefusalReason)
    : 'controls_unavailable';
}

function asMicrousd(value: number | string | null): number | null {
  if (value === null) return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : null;
}

function asIso(value: string | Date | null): string | null {
  if (value === null) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Decides one Free request. Call inside the reservation transaction, after
 * the per-user lock, and insert the hold before the transaction commits.
 */
export async function admitFreeUsage(
  tx: DatabaseAdapter,
  input: {
    userId: string;
    provider: string;
    feature: FreeUsageFeature;
    routeClass: FreeRouteClass;
  },
): Promise<FreeUsageAdmission> {
  const [row] = await tx.query<AdmissionRow>(
    `select * from public.free_usage_admit($1, $2, $3, $4, $5)`,
    [input.userId, input.provider, input.feature, input.routeClass, OUTSIDE_COHORT_DEFAULT_MODE],
  );
  return parseAdmissionRow(row);
}

export function parseAdmissionRow(row: AdmissionRow | undefined): FreeUsageAdmission {
  if (!row || row.decision !== 'admit') {
    return {
      admitted: false,
      reason: asReason(row?.reason ?? null),
      resetAt: asIso(row?.reset_at ?? null),
    };
  }
  if (!isFreeFundingClass(row.funding_class)) {
    return { admitted: false, reason: 'controls_unavailable', resetAt: null };
  }
  const fiveHour = asMicrousd(row.five_hour_microusd);
  const weekly = asMicrousd(row.weekly_microusd);
  const monthly = asMicrousd(row.monthly_microusd);
  return {
    admitted: true,
    fundingClass: row.funding_class,
    ceilingMicrousd: asMicrousd(row.ceiling_microusd),
    windows:
      fiveHour === null || weekly === null || monthly === null
        ? null
        : {
            fiveHourBudgetMicrousd: fiveHour,
            weeklyBudgetMicrousd: weekly,
            monthlyBudgetMicrousd: monthly,
          },
    exitReason: row.reason === null ? null : asReason(row.reason),
    resetAt: asIso(row.reset_at),
    disabledFeatures: (row.disabled_features ?? []).filter((value): value is FreeUsageFeature =>
      FEATURE_SET.has(value),
    ),
    networkDailyMicrousd: asMicrousd(row.network_daily_microusd ?? null),
  };
}

/**
 * Records that a global budget line refused a Free request for want of room,
 * so a stop that trips before its holds reach 100% is still paged. Call inside
 * the admission transaction that refused, which holds the class's counter
 * locks (migration 0462).
 */
export async function recordFreeBudgetStop(
  tx: DatabaseAdapter,
  input: { fundingClass: FreeFundingClass; provider: string },
): Promise<void> {
  await tx.execute('select public.free_usage_record_stop($1, $2)', [
    input.fundingClass,
    input.provider,
  ]);
}

/**
 * Whether a Free entry point that holds no Free-window reservation of its own
 * (voice, image search, places) may run now. Fails closed.
 */
export async function freeFeatureAdmission(
  db: DatabaseAdapter,
  input: {
    userId: string;
    provider: string;
    feature: FreeUsageFeature;
    routeClass?: FreeRouteClass;
  },
): Promise<FreeUsageAdmission> {
  try {
    return await db.transaction((tx) =>
      admitFreeUsage(tx, { ...input, routeClass: input.routeClass ?? 'metered' }),
    );
  } catch (error) {
    logger.error(
      { error, userId: input.userId, feature: input.feature },
      '[free-usage] admission could not be read; the Free request is refused',
    );
    return { admitted: false, reason: 'controls_unavailable', resetAt: null };
  }
}

const DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
const TIME_FORMAT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function onDate(at: string | null): string {
  if (!at) return '';
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? '' : ` on ${DATE_FORMAT.format(date)}`;
}

function untilMoment(at: string | null): string {
  if (!at) return '';
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '';
  return ` until ${DATE_FORMAT.format(date)}, ${TIME_FORMAT.format(date)} UTC`;
}

const FEATURE_NAMES: Readonly<Record<FreeUsageFeature, string>> = {
  chat: 'Cloud chat',
  background: 'Cloud chat',
  search: 'Web search',
  image: 'Image search',
  voice: 'Voice',
  sandbox: 'Code sandboxes',
  places: 'Places search',
};

/**
 * One line for a refused Free request: the reason, the date it changes when
 * there is one, and the upgrade path. No meter, no amount (recorded
 * instruction R-05: Free usage screens show only Upgrade).
 */
export function freeUsageRefusalMessage(
  reason: FreeUsageRefusalReason,
  at: string | null,
  feature: FreeUsageFeature = 'chat',
): string {
  switch (reason) {
    case 'budget_exhausted':
      return `Early access testing has used its shared budget and is paused${untilMoment(at)}. Upgrade to keep going.`;
    case 'public_budget_exhausted':
      return `Free cloud usage has reached today's shared limit and is paused${untilMoment(at)}. Upgrade to keep going.`;
    case 'cohort_ended':
      return `Early access ended${onDate(at)}. Upgrade to keep using cloud models.`;
    case 'member_expired':
      return `Your early access ended${onDate(at)}. Upgrade to keep using cloud models.`;
    case 'member_revoked':
    case 'cohort_paused':
      return 'Early access is paused for now. Upgrade to keep using cloud models.';
    case 'feature_paused':
      return `${FEATURE_NAMES[feature]} is paused on the Free plan for now. Upgrade to keep using it.`;
    case 'provider_paused':
      return 'This model is paused on the Free plan for now. Try another model or upgrade.';
    case 'network_limit':
      return `Free cloud usage from this network has reached today's limit${untilMoment(at)}. Upgrade to keep going.`;
    case 'waitlist':
    case 'provisional_unconfigured':
      return 'Cloud models on the Free plan are open by invitation for now. Upgrade to use them today.';
    case 'budget_unconfigured':
    case 'controls_unavailable':
      return 'Free cloud usage is unavailable right now. Try again shortly, or upgrade.';
  }
}

/**
 * The reset the client may show as a countdown: only a refusal that ends by
 * itself has one. An ended cohort names its date in the message instead.
 */
export function freeUsageRefusalResetAt(
  reason: FreeUsageRefusalReason,
  at: string | null,
): string | null {
  return reason === 'budget_exhausted' ||
    reason === 'public_budget_exhausted' ||
    reason === 'network_limit'
    ? at
    : null;
}

export interface FreeAlertRow {
  line_id: string;
  /** The period's UTC day as text, so it goes back to settle the alert unchanged. */
  period_day: string;
  threshold_pct: number;
  /** For a trip, whether the line had reached its ceiling, so no new account reopens it. */
  at_ceiling: boolean;
  committed_microusd: number | string;
  limit_microusd: number | string;
}

const MICROUSD_PER_USD = 1_000_000;

function usd(microusd: number | null): string {
  return microusd === null ? 'unknown' : `$${(microusd / MICROUSD_PER_USD).toFixed(2)}`;
}

/**
 * Pages the owner through PAGER_WEBHOOK_URL when a global Free budget line
 * trips (D-2026-12-02-08). A scaled line pages once when it closes below its
 * ceiling, where newly active accounts reopen it, and once more when it closes
 * at its ceiling, where nothing does until the period ends (migration 0462).
 * Best-effort like every page; the caller retries an alert that was not paged.
 */
export async function pageFreeUsageStop(alert: FreeAlertRow): Promise<PageOutcome> {
  const environment = deploymentEnvironment();
  const outcome = await pageOnCall(
    'warning',
    `[AGI WARNING] ${environment} Free budget stop ${alert.at_ceiling ? 'at its ceiling' : 'tripped'} · ${alert.line_id}`,
    [
      `Environment: ${environment}`,
      `Budget line: ${alert.line_id}`,
      `Period starting: ${alert.period_day} (UTC)`,
      `Committed: ${usd(asMicrousd(alert.committed_microusd))} of ${usd(asMicrousd(alert.limit_microusd))}`,
      '',
      alert.at_ceiling
        ? 'The line is at its ceiling: Free requests it covers are refused until its period ends.'
        : 'The line is below its ceiling: it reopens as newly active Free accounts raise it, and pages again if it closes at its ceiling.',
    ].join('\n'),
    undefined,
    'free-usage-budget',
  );
  if (outcome !== 'paged') {
    logger.error(
      { event: 'free_usage_budget_stop_unpaged', lineId: alert.line_id, outcome },
      outcome === 'unconfigured'
        ? 'PAGER_WEBHOOK_URL is unset · a tripped Free budget stop reached no one'
        : 'A tripped Free budget stop could not be paged; the next sweep tries again',
    );
  }
  return outcome;
}

interface BreakerAlertRow {
  plan_tier: string;
  day: string | Date;
  kind: string;
  committed_microusd: number | string;
  threshold_microusd: number | string;
}

/**
 * Raises budget alerts recorded since the last sweep as error-level events,
 * which is what the operator alerting reads, and pages a spent line. Each Free
 * alert is claimed while it is raised and settled as reported only once it
 * reached someone, so a page that failed or reached no one is raised again on
 * the next sweep (migration 0462). Uses the unscoped handle: the alert tables
 * are closed to app_rls.
 */
export async function raiseFreeUsageAlerts(db: DatabaseAdapter, limit = 50): Promise<number> {
  const [freeAlerts, breakerAlerts] = await Promise.all([
    db.query<FreeAlertRow>(
      `select line_id, period_start::text as period_day, threshold_pct, at_ceiling,
              committed_microusd, limit_microusd
         from public.free_usage_take_alerts($1)`,
      [limit],
    ),
    db.query<BreakerAlertRow>('select * from public.managed_usage_take_plan_breaker_alerts($1)', [
      limit,
    ]),
  ]);
  for (const alert of freeAlerts) {
    const spent = alert.threshold_pct >= 100;
    logger.error(
      {
        event: 'free_usage_budget_alert',
        lineId: alert.line_id,
        periodStart: alert.period_day,
        thresholdPct: alert.threshold_pct,
        atCeiling: alert.at_ceiling,
        committedMicrousd: asMicrousd(alert.committed_microusd),
        limitMicrousd: asMicrousd(alert.limit_microusd),
      },
      spent
        ? '[free-usage] a global Free budget line is spent; its class is cut off'
        : '[free-usage] a global Free budget line crossed an alert threshold',
    );
    const delivered = spent ? (await pageFreeUsageStop(alert)) === 'paged' : true;
    await db.execute('select public.free_usage_settle_alert($1, $2::date, $3, $4, $5)', [
      alert.line_id,
      alert.period_day,
      alert.threshold_pct,
      alert.at_ceiling,
      delivered,
    ]);
  }
  for (const alert of breakerAlerts) {
    logger.error(
      {
        event: 'managed_usage_plan_breaker_alert',
        planTier: alert.plan_tier,
        day: asIso(alert.day),
        kind: alert.kind,
        committedMicrousd: asMicrousd(alert.committed_microusd),
        thresholdMicrousd: asMicrousd(alert.threshold_microusd),
      },
      alert.kind === 'trip'
        ? '[managed-usage] a plan tripped its daily spend breaker; new managed work is refused'
        : '[managed-usage] a plan crossed its daily spend alert',
    );
  }
  return freeAlerts.length + breakerAlerts.length;
}

/**
 * Cost-outlier detection for Free accounts, from the reservation ledger only
 * (no new signal is collected): an account that spent at least this many
 * times its class median over the window, and at least the floor, is flagged.
 */
export const FREE_USAGE_OUTLIER_POLICY = Object.freeze({
  windowHours: 24,
  medianMultiple: 10,
  floorMicrousd: 500_000,
});

/** Logs each Free cost outlier as an error-level event for the operator. */
export async function flagFreeUsageCostOutliers(
  db: DatabaseAdapter,
  nowMs: number = Date.now(),
): Promise<number> {
  const rows = await db.query<{
    user_id: string;
    funding_class: string;
    spent_microusd: number | string;
    median_microusd: number | string;
  }>('select * from public.free_usage_cost_outliers($1, $2, $3)', [
    new Date(nowMs - FREE_USAGE_OUTLIER_POLICY.windowHours * 3_600_000).toISOString(),
    FREE_USAGE_OUTLIER_POLICY.medianMultiple,
    FREE_USAGE_OUTLIER_POLICY.floorMicrousd,
  ]);
  for (const row of rows) {
    logger.error(
      {
        event: 'free_usage_cost_outlier',
        userId: row.user_id,
        fundingClass: row.funding_class,
        spentMicrousd: asMicrousd(row.spent_microusd),
        medianMicrousd: asMicrousd(row.median_microusd),
        windowHours: FREE_USAGE_OUTLIER_POLICY.windowHours,
      },
      '[free-usage] a Free account spent far above its class median',
    );
  }
  return rows.length;
}

const NETWORK_SPEND_KEY_PREFIX = 'free-usage:network-spend:';
/** Two days, so a key outlives its UTC day; the day is in the key. */
const NETWORK_SPEND_TTL_SECONDS = 2 * 24 * 60 * 60;

export interface FreeNetworkSpendStore {
  increment(key: string, amount: number): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
}

/**
 * Cross-account Free spend from one network in a UTC day, on the guest chat
 * pattern: a short-lived rate-limiting counter keyed by the request's network,
 * which the privacy policy covers as rate-limiting state. Counted at the hold,
 * never refunded, so it errs toward refusing. A store that cannot count
 * refuses.
 */
export async function reserveFreeNetworkSpend(input: {
  store: FreeNetworkSpendStore | null;
  networkId: string;
  amountMicrousd: number;
  capMicrousd: number;
  now?: Date;
}): Promise<{ ok: true } | { ok: false; resetAt: string }> {
  const now = input.now ?? new Date();
  const day = now.toISOString().slice(0, 10);
  const resetAt = new Date(`${day}T00:00:00.000Z`);
  resetAt.setUTCDate(resetAt.getUTCDate() + 1);
  const refused = { ok: false as const, resetAt: resetAt.toISOString() };
  if (!input.store) return refused;
  const amount = Math.max(0, Math.ceil(input.amountMicrousd));
  const key = `${NETWORK_SPEND_KEY_PREFIX}${day}:${input.networkId}`;
  try {
    const total = await input.store.increment(key, amount);
    await input.store.expire(key, NETWORK_SPEND_TTL_SECONDS);
    if (total > input.capMicrousd) {
      await input.store.increment(key, -amount);
      return refused;
    }
    return { ok: true };
  } catch (error) {
    logger.warn({ error }, '[free-usage] network spend could not be counted; refusing');
    return refused;
  }
}

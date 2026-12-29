import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { isFreeFundingClass, type FreeFundingClass } from '@/lib/billing/funding-class';
import { deploymentEnvironment } from '@/lib/config/runtime-environment';
import { logger } from '@/lib/logger';
import { notifyIncident } from '@/lib/server/incident/dispatch';
import { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';

import {
  FREE_CAPACITY_RETRY_SECONDS,
  FREE_CAPACITY_UNAVAILABLE_CODE,
  FREE_CAPACITY_UNAVAILABLE_MESSAGE,
} from './free-capacity-busy';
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
  'capacity_busy',
  'provisional_unconfigured',
  'provider_paused',
  'feature_paused',
  'network_limit',
  'controls_unavailable',
] as const;
export type FreeUsageRefusalReason = (typeof FREE_USAGE_REFUSAL_REASONS)[number];

const FREE_USAGE_REFUSAL_CODE = 'free_trial_token_budget_reached';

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
      /** Windows stored for this class, which only tighten the plan's own; null means the plan's own. */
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

interface StoredWindowsRow {
  five_hour_microusd: number | string | null;
  weekly_microusd: number | string | null;
  monthly_microusd: number | string | null;
}

export interface AdmissionRow extends StoredWindowsRow {
  decision: string | null;
  reason: string | null;
  funding_class: string | null;
  ceiling_microusd: number | string | null;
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
 * What the program decides for one Free request now, reading only: it locks no
 * shared counter, so any number of accounts can ask at once. A metered turn is
 * decided again, under the lock, by `reserveFreeUsage`.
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
    `select * from public.free_usage_admission_decide($1, $2, $3, $4, $5, false)`,
    [input.userId, input.provider, input.feature, input.routeClass, OUTSIDE_COHORT_DEFAULT_MODE],
  );
  return parseAdmissionRow(row);
}

/** The class whose budget lines a refusal is about; null when it is not about a budget line. */
const BUDGET_REFUSAL_CLASS: Partial<Record<FreeUsageRefusalReason, FreeFundingClass>> = {
  public_budget_exhausted: 'public_free',
  budget_exhausted: 'early_access',
};

/**
 * Whether a refusal for a full budget line lifts within seconds: the holds of turns in flight
 * fill the line, and releasing them would leave at least `leastMicrousd` for this account. A hold
 * is an upper bound and settles at a small part of itself, so such a line is busy, not spent.
 */
export async function freeCapacityIsBusy(
  tx: Pick<DatabaseAdapter, 'query'>,
  input: { reason: FreeUsageRefusalReason; provider: string; leastMicrousd: number },
): Promise<boolean> {
  const fundingClass = BUDGET_REFUSAL_CLASS[input.reason];
  if (!fundingClass) return false;
  const [row] = await tx.query<{ room: number | string | null }>(
    'select public.free_usage_room_after_holds($1, $2) as room',
    [fundingClass, input.provider],
  );
  const room = asMicrousd(row?.room ?? null);
  return room !== null && room >= Math.max(1, input.leastMicrousd);
}

export interface FreeUsageHoldResult {
  admission: FreeUsageAdmission;
  /** The most one hold may take (0463); null when no line caps it. */
  holdCapMicrousd: number | null;
  /** What was held; null when the turn was refused, for the reason the other fields give. */
  reservedMicrousd: number | null;
}

/**
 * Decides a metered Free turn and inserts its hold in one statement (0515), so
 * the shared counters stay locked only for it and the commit. Call it last in
 * the reservation transaction, after the per-user lock.
 */
export async function reserveFreeUsage(
  tx: DatabaseAdapter,
  input: {
    userId: string;
    requestId: string;
    provider: string;
    model: string;
    feature: FreeUsageFeature;
    conversationId?: string;
    leaseSeconds: number;
    /** What the account's own windows leave. */
    accountRoomMicrousd: number;
    /** Null holds all the room there is. */
    requestedMicrousd: number | null;
    /** The least worth holding when the request does not fit; null refuses it instead. */
    leastMicrousd: number | null;
  },
): Promise<FreeUsageHoldResult> {
  const [row] = await tx.query<
    AdmissionRow & {
      hold_cap_microusd: number | string | null;
      reserved_microusd: number | string | null;
    }
  >(
    `select * from public.free_usage_reserve(
       $1, $2, $3, $4, $5, $6, $7::uuid, $8, $9::bigint, $10::bigint, $11::bigint)`,
    [
      input.userId,
      input.requestId,
      input.provider,
      input.model,
      input.feature,
      OUTSIDE_COHORT_DEFAULT_MODE,
      input.conversationId ?? null,
      input.leaseSeconds,
      input.accountRoomMicrousd,
      input.requestedMicrousd,
      input.leastMicrousd,
    ],
  );
  return {
    admission: parseAdmissionRow(row),
    holdCapMicrousd: asMicrousd(row?.hold_cap_microusd ?? null),
    reservedMicrousd: asMicrousd(row?.reserved_microusd ?? null),
  };
}

/** One row per provider asked about, in the order asked: the first names the stop that is shown. */
const FREE_USAGE_PREVIEW_STATEMENT = `select preview.decision, preview.reason, preview.reset_at
  from unnest($2::text[]) with ordinality as asked(provider, position)
  cross join lateral public.free_usage_admission_preview($1, asked.provider, $3, $4) as preview
  order by asked.position`;

export interface FreeUsageStop {
  reason: FreeUsageRefusalReason;
  /** When the stop lifts by itself, as a turn refused for it would name; null when it does not. */
  resetAt: string | null;
}

/**
 * The Free program stop the account's next metered turn would meet on every one of these
 * providers, read without admitting it (0485, free_usage_admission_preview: no counter lock, no
 * enrolment, no write) in one statement. Null when a provider would admit the turn, or when the
 * preview cannot be read: this only informs what the client shows, and the turn itself is still
 * decided, fail-closed, by free_usage_reserve. The function answers only for the account `db` is
 * claimed for; the caller chooses that connection.
 */
export async function previewFreeUsageStop(
  db: DatabaseAdapter,
  input: { userId: string; providers: readonly string[]; feature: FreeUsageFeature },
): Promise<FreeUsageStop | null> {
  if (input.providers.length === 0) return null;
  try {
    const rows = await db.query<{
      decision: string;
      reason: string | null;
      reset_at: string | Date | null;
    }>(FREE_USAGE_PREVIEW_STATEMENT, [
      input.userId,
      [...input.providers],
      input.feature,
      OUTSIDE_COHORT_DEFAULT_MODE,
    ]);
    const [first] = rows;
    if (!first || rows.length !== input.providers.length) return null;
    if (rows.some((row) => row.decision !== 'refuse')) return null;
    const reason = asReason(first.reason);
    // A busy line lifts before the reader could act on it: nothing to show.
    const [firstProvider] = input.providers;
    if (
      firstProvider !== undefined &&
      (await freeCapacityIsBusy(db, { reason, provider: firstProvider, leastMicrousd: 1 }))
    ) {
      return null;
    }
    const at =
      first.reset_at instanceof Date
        ? first.reset_at.toISOString()
        : typeof first.reset_at === 'string'
          ? first.reset_at
          : null;
    return { reason, resetAt: freeUsageRefusalResetAt(reason, at) };
  } catch (error) {
    logger.warn({ error, userId: input.userId }, 'Free admission preview could not be read');
    return null;
  }
}

function storedWindowsOf(row: StoredWindowsRow): FreeUsageWindows | null {
  const fiveHour = asMicrousd(row.five_hour_microusd);
  const weekly = asMicrousd(row.weekly_microusd);
  const monthly = asMicrousd(row.monthly_microusd);
  return fiveHour === null || weekly === null || monthly === null
    ? null
    : {
        fiveHourBudgetMicrousd: fiveHour,
        weeklyBudgetMicrousd: weekly,
        monthlyBudgetMicrousd: monthly,
      };
}

/**
 * The windows `free_usage_admission_decide` hands this account, for the readers that show
 * its usage without admitting a turn. Null when none apply: none are stored, or
 * the account is a current member of an open cohort. `db` is the unscoped
 * handle, because app_rls cannot read the controls row.
 */
export async function readStoredFreeWindows(
  db: DatabaseAdapter,
  userId: string,
): Promise<FreeUsageWindows | null> {
  const [row] = await db.query<StoredWindowsRow>(
    `select controls.provisional_five_hour_microusd as five_hour_microusd,
            controls.provisional_weekly_microusd as weekly_microusd,
            controls.provisional_monthly_microusd as monthly_microusd
       from public.free_usage_controls controls
      where controls.id
        and not (controls.cohort_enabled and now() < controls.cohort_ends_at and exists (
          select 1 from public.early_access_cohort_members member
           where member.user_id = $1 and member.revoked_at is null and now() < member.expires_at
        ))`,
    [userId],
  );
  return row ? storedWindowsOf(row) : null;
}

/**
 * Which of these providers an operator has paused for Free, asked for the ones a Free turn may
 * fail over to: the reservation was admitted on the turn's first provider only. Read through the
 * same preview, on a connection claimed for the account. Fails closed: an answer that cannot be
 * read counts every provider as paused, so the turn stays where it was admitted.
 */
export async function providersPausedForFree(
  db: Pick<DatabaseAdapter, 'query'>,
  input: { userId: string; providers: readonly string[] },
): Promise<ReadonlySet<string>> {
  if (input.providers.length === 0) return new Set();
  try {
    const rows = await db.query<{ decision: string; reason: string | null }>(
      FREE_USAGE_PREVIEW_STATEMENT,
      [input.userId, [...input.providers], 'chat', OUTSIDE_COHORT_DEFAULT_MODE],
    );
    if (rows.length !== input.providers.length) return new Set(input.providers);
    return new Set(
      input.providers.filter(
        (_, index) =>
          rows[index]?.decision !== 'admit' &&
          asReason(rows[index]?.reason ?? null) === 'provider_paused',
      ),
    );
  } catch (error) {
    logger.warn({ error, userId: input.userId }, 'Free fallback providers could not be checked');
    return new Set(input.providers);
  }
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
  return {
    admitted: true,
    fundingClass: row.funding_class,
    ceilingMicrousd: asMicrousd(row.ceiling_microusd),
    windows: storedWindowsOf(row),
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
 * so a stop that trips before its holds reach 100% is still paged. A refusal at
 * the account's own share of the line, or while open holds fill it, is not a
 * trip and records nothing. It locks the class's counters only for a state not
 * recorded yet (0515).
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
    return await db.transaction(async (tx) => {
      const admission = await admitFreeUsage(tx, {
        ...input,
        routeClass: input.routeClass ?? 'metered',
      });
      return !admission.admitted &&
        (await freeCapacityIsBusy(tx, {
          reason: admission.reason,
          provider: input.provider,
          leastMicrousd: 1,
        }))
        ? { admitted: false, reason: 'capacity_busy', resetAt: null }
        : admission;
    });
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
    case 'capacity_busy':
      return FREE_CAPACITY_UNAVAILABLE_MESSAGE;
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

/**
 * The one refusal every Free program entry point sends (chat, provider pools,
 * live voice). It keeps the Free limit code clients already know and adds the
 * reason, so a client can tell shared Free capacity being used up from its own
 * allowance and word that itself. A busy line is no limit: it carries the
 * free-capacity code and the time to try again instead.
 */
export function freeUsageRefusalError(
  reason: FreeUsageRefusalReason,
  at: string | null,
  feature: FreeUsageFeature = 'chat',
): ManagedUsageRequestError {
  const busy = reason === 'capacity_busy';
  const error = new ManagedUsageRequestError(
    freeUsageRefusalMessage(reason, at, feature),
    429,
    busy ? FREE_CAPACITY_UNAVAILABLE_CODE : FREE_USAGE_REFUSAL_CODE,
  );
  if (busy) {
    error.retryAt = new Date(Date.now() + FREE_CAPACITY_RETRY_SECONDS * 1_000).toISOString();
  }
  error.freeReason = reason;
  error.limitContext = { resetsAt: freeUsageRefusalResetAt(reason, at), alternativeModel: null };
  return error;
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
  /** When the threshold was crossed; an undelivered trip is raised again for 30 days (0516). */
  crossed_at: string | Date;
}

const MICROUSD_PER_USD = 1_000_000;

function usd(microusd: number | null): string {
  return microusd === null ? 'unknown' : `$${(microusd / MICROUSD_PER_USD).toFixed(2)}`;
}

/**
 * How many of a line's largest committers a tripped stop's alert lists,
 * whatever their share, so an attack made of holds each under the share
 * (0463's cap is below it) still shows who held the line.
 */
export const FREE_STOP_ALERT_TOP_ACCOUNTS = 5;

/** One account's commitment to a budget line in one period (0463, `free_usage_account_shares`). */
export interface FreeAccountShare {
  lineId: string;
  periodDay: string;
  userId: string;
  committedMicrousd: number | null;
  limitMicrousd: number | null;
  /** The line's `account_alert_pct`. */
  alertPct: number;
  /** Committed more than `alertPct` of the line's limit for the period. */
  overShare: boolean;
}

interface FreeAccountShareRow {
  line_id: string;
  period_day: string;
  user_id: string;
  committed_microusd: number | string;
  limit_microusd: number | string;
  alert_pct: number | string;
  over_share: boolean;
}

/**
 * The accounts over their line's share in one period, plus the `top` largest
 * committers of each line whatever their share (0 for the accounts over it
 * only): one line and period, or every active line in its current period when
 * both are null. A hold counts only while it is open. Uses the unscoped
 * handle: the function is closed to app_rls.
 */
export async function readFreeAccountShares(
  db: DatabaseAdapter,
  input: { lineId: string | null; periodDay: string | null; top: number },
): Promise<FreeAccountShare[]> {
  const rows = await db.query<FreeAccountShareRow>(
    `select line_id, period_start::text as period_day, user_id, committed_microusd,
            limit_microusd, alert_pct, over_share
       from public.free_usage_account_shares($1, $2::date, $3)`,
    [input.lineId, input.periodDay, Math.max(0, Math.trunc(input.top))],
  );
  return rows.map((row) => ({
    lineId: row.line_id,
    periodDay: row.period_day,
    userId: row.user_id,
    committedMicrousd: asMicrousd(row.committed_microusd),
    limitMicrousd: asMicrousd(row.limit_microusd),
    alertPct: Number(row.alert_pct),
    overShare: row.over_share === true,
  }));
}

function sharePercent(account: FreeAccountShare): string {
  if (account.committedMicrousd === null || !account.limitMicrousd) return 'unknown share';
  return `${Math.round((account.committedMicrousd / account.limitMicrousd) * 100)}% of the line`;
}

function heavyAccountLines(accounts: readonly FreeAccountShare[] | null): string[] {
  if (accounts === null) {
    return [
      'Accounts behind the stop: could not be read at this sweep; see the free_usage_account_share_outlier log.',
    ];
  }
  if (accounts.length === 0) {
    return ['Accounts behind the stop: no account had an amount committed at this sweep.'];
  }
  const over = accounts.filter((account) => account.overShare).length;
  return [
    `Accounts over ${accounts[0]?.alertPct ?? 'their'}% of the line at this sweep: ${over === 0 ? 'none' : over}.`,
    'Largest committers at this sweep (a hold counts only while it is open, so settled turns show their spend):',
    ...accounts.map(
      (account) =>
        `- ${account.userId}: ${usd(account.committedMicrousd)} committed, ${sharePercent(account)}${account.overShare ? ', over the share' : ''}`,
    ),
  ];
}

/**
 * Raises a tripped global Free budget line (D-2026-12-02-08) as an incident,
 * so it reaches every configured channel: the on-call email, the pager, the
 * incident channel and the out-of-band transport. A scaled line raises once
 * when it closes below its ceiling, where newly active accounts reopen it, and
 * once more when it closes at its ceiling, where nothing does until the period
 * ends (migration 0462); each state of each period is its own incident, so the
 * alert row's claim and settle de-duplicate it and escalation restarts every
 * period. The text lists the line's largest committers at the sweep and
 * which of them are over the line's share (0463). It stays
 * off the public status mirror: the amounts and account IDs are internal, and
 * a spend stop is not an outage. Returns whether anyone was reached; the
 * caller raises an undelivered alert again on the next sweep.
 */
export async function pageFreeUsageStop(
  alert: FreeAlertRow,
  heavyAccounts: readonly FreeAccountShare[] | null = [],
  now: Date = new Date(),
): Promise<boolean> {
  const environment = deploymentEnvironment();
  const result = await notifyIncident(
    {
      key: `free-usage-stop:${alert.line_id}:${alert.period_day}:${alert.at_ceiling ? 'ceiling' : 'below-ceiling'}`,
      severity: 'warning',
      subject: `[AGI WARNING] ${environment} Free budget stop ${alert.at_ceiling ? 'at its ceiling' : 'tripped'} · ${alert.line_id}`,
      text: [
        `Environment: ${environment}`,
        `Budget line: ${alert.line_id}`,
        `Period starting: ${alert.period_day} (UTC)`,
        `Crossed: ${asIso(alert.crossed_at)}`,
        `Committed: ${usd(asMicrousd(alert.committed_microusd))} of ${usd(asMicrousd(alert.limit_microusd))}`,
        '',
        alert.at_ceiling
          ? 'The line is at its ceiling: Free requests it covers are refused until its period ends.'
          : 'The line is below its ceiling: it reopens as newly active Free accounts raise it, and alerts again if it closes at its ceiling.',
        '',
        ...heavyAccountLines(heavyAccounts),
      ].join('\n'),
      source: 'free-usage-budget',
      publishStatus: false,
    },
    now,
  );
  const delivered = result.delivery === 'delivered';
  if (!delivered) {
    logger.error(
      {
        event: 'free_usage_budget_stop_unpaged',
        lineId: alert.line_id,
        paged: result.paged,
        channel: result.channel,
        outOfBand: result.outOfBand,
        reason: result.reason,
      },
      'A tripped Free budget stop reached no one on any incident channel; the next sweep tries again',
    );
  }
  return delivered;
}

interface BreakerAlertRow {
  plan_tier: string;
  day: string | Date;
  kind: string;
  committed_microusd: number | string;
  threshold_microusd: number | string;
}

/** The accounts a trip alert names; null when they could not be read, so the alert still goes out. */
async function heavyAccountsFor(
  db: DatabaseAdapter,
  alert: FreeAlertRow,
): Promise<FreeAccountShare[] | null> {
  try {
    return await readFreeAccountShares(db, {
      lineId: alert.line_id,
      periodDay: alert.period_day,
      top: FREE_STOP_ALERT_TOP_ACCOUNTS,
    });
  } catch (error) {
    logger.error(
      { error, lineId: alert.line_id },
      '[free-usage] the accounts behind a tripped stop could not be read',
    );
    return null;
  }
}

/**
 * Raises budget alerts recorded since the last sweep as error-level events,
 * which is what the operator alerting reads, and pages a spent line. Each Free
 * alert is claimed while it is raised and settled as reported only once it
 * reached someone, so a page that failed or reached no one is raised again on
 * the next sweep, and hourly after a day for up to 30 days (migrations 0462
 * and 0516). Uses the unscoped handle: the alert tables
 * are closed to app_rls.
 */
export async function raiseFreeUsageAlerts(db: DatabaseAdapter, limit = 50): Promise<number> {
  const [freeAlerts, breakerAlerts] = await Promise.all([
    db.query<FreeAlertRow>(
      `select line_id, period_start::text as period_day, threshold_pct, at_ceiling,
              committed_microusd, limit_microusd, crossed_at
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
    const delivered = spent
      ? await pageFreeUsageStop(alert, await heavyAccountsFor(db, alert))
      : true;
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
 * A second rule, which needs no median, flags any account that committed more
 * than its budget line's `account_alert_pct` of the line's current period
 * (migration 0463): when a few heavy accounts are most of a quiet day's
 * spenders, the median is their own spend and the first rule names no one.
 */
export const FREE_USAGE_OUTLIER_POLICY = Object.freeze({
  windowHours: 24,
  medianMultiple: 10,
  floorMicrousd: 500_000,
});

const SHARE_OUTLIER_LOGGED_KEY_PREFIX = 'free-usage:share-outlier-logged:';
/** Two days, so a key outlives its line's daily period; the period is in the key. */
const SHARE_OUTLIER_LOGGED_TTL_SECONDS = 2 * 24 * 60 * 60;

/** The key-value port the sweep uses to log an account over its share once per line and period. */
export interface FreeShareOutlierLogStore {
  set(
    key: string,
    value: unknown,
    options: { onlyIfAbsent: true; ttlSeconds: number },
  ): Promise<boolean>;
}

/**
 * Whether this sweep is the first to see the account over its share in this
 * line's period. A missing or failing store answers yes: a repeated log line
 * is better than an account never named.
 */
async function firstShareSighting(
  store: FreeShareOutlierLogStore | null,
  account: FreeAccountShare,
): Promise<boolean> {
  if (!store) return true;
  try {
    return await store.set(
      `${SHARE_OUTLIER_LOGGED_KEY_PREFIX}${account.lineId}:${account.periodDay}:${account.userId}`,
      '1',
      { onlyIfAbsent: true, ttlSeconds: SHARE_OUTLIER_LOGGED_TTL_SECONDS },
    );
  } catch (error) {
    logger.warn({ error }, '[free-usage] share outlier de-duplication unavailable; logging anyway');
    return true;
  }
}

/**
 * Logs each Free cost outlier, by either rule, as an error-level event for the
 * operator. The median rule logs on every sweep; an account over its line's
 * share is logged once per line and period when `store` can remember it.
 */
export async function flagFreeUsageCostOutliers(
  db: DatabaseAdapter,
  nowMs: number = Date.now(),
  store: FreeShareOutlierLogStore | null = null,
): Promise<number> {
  // Each rule runs on its own, so a failure of one still leaves the other's
  // accounts named; only when both fail does the sweep see an error.
  const [shares, medians] = await Promise.allSettled([
    readFreeAccountShares(db, { lineId: null, periodDay: null, top: 0 }),
    db.query<{
      user_id: string;
      funding_class: string;
      spent_microusd: number | string;
      median_microusd: number | string;
    }>('select * from public.free_usage_cost_outliers($1, $2, $3)', [
      new Date(nowMs - FREE_USAGE_OUTLIER_POLICY.windowHours * 3_600_000).toISOString(),
      FREE_USAGE_OUTLIER_POLICY.medianMultiple,
      FREE_USAGE_OUTLIER_POLICY.floorMicrousd,
    ]),
  ]);
  if (shares.status === 'rejected' && medians.status === 'rejected') throw shares.reason;
  for (const [rule, outcome] of [
    ['line_share', shares],
    ['class_median', medians],
  ] as const) {
    if (outcome.status === 'rejected') {
      logger.error(
        { error: outcome.reason, rule },
        '[free-usage] a cost-outlier rule could not run',
      );
    }
  }
  const shareOutliers =
    shares.status === 'fulfilled' ? shares.value.filter((account) => account.overShare) : [];
  const rows = medians.status === 'fulfilled' ? medians.value : [];
  for (const account of shareOutliers) {
    if (!(await firstShareSighting(store, account))) continue;
    logger.error(
      {
        event: 'free_usage_account_share_outlier',
        rule: 'line_share',
        userId: account.userId,
        lineId: account.lineId,
        periodStart: account.periodDay,
        committedMicrousd: account.committedMicrousd,
        limitMicrousd: account.limitMicrousd,
        alertPct: account.alertPct,
      },
      '[free-usage] a Free account committed more than its share of a shared budget line',
    );
  }
  for (const row of rows) {
    logger.error(
      {
        event: 'free_usage_cost_outlier',
        userId: row.user_id,
        fundingClass: row.funding_class,
        spentMicrousd: asMicrousd(row.spent_microusd),
        medianMicrousd: asMicrousd(row.median_microusd),
        windowHours: FREE_USAGE_OUTLIER_POLICY.windowHours,
        rule: 'class_median',
      },
      '[free-usage] a Free account spent far above its class median',
    );
  }
  return shareOutliers.length + rows.length;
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

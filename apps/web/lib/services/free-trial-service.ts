import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { getNeonDb } from '@/lib/server/neon-db';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { logger } from '@/lib/logger';
import type { SubscriptionInfo } from '@/lib/services/subscription-service';
import {
  isFreeBillingPlanTier,
  chargeMicrousdForProviderCost,
  getModelMetadataById,
  FREE_ALLOWANCE_CHANGES_AT,
  freeManagedUsageLimit,
  MANAGED_USAGE_LIMITS,
  microusdFromCredits,
  shortWindowHoursFor,
  type ProductAnalyticsSurface,
} from '@agiworkforce/types';
import { FREE_TRIAL_MODELS } from '@/lib/free-trial-config';
import { eventAllowsModel } from '@/lib/server/event-access';
import { rollingResetAt, toIsoTimestamp } from '@/lib/server/capability-limit-resets';
import {
  reserveEventSpend,
  settleEventSpend,
  type EventBudgetReservation,
} from '@/lib/server/event-budget';
import {
  getPlanFiveHourUsageBudgetMicrousd,
  getPlanMonthlyUsageBudgetMicrousd,
  getPlanWeeklyUsageBudgetMicrousd,
  toPublicUsagePercentage,
} from '@/lib/server/managed-usage-policy';
import { LLMCostCalculator, type TokenUsage } from '@/lib/services/llm-cost-calculator';
import {
  recordSettledProviderCost,
  type CogsTaskOutcome,
} from '@/lib/services/cogs-ledger-service';
import { ledgerCentsFromMicrousd } from '@/lib/services/credit-service';
import {
  attemptErrorClass,
  type GenerationAttempt,
  type GenerationAttemptOutcome,
} from '@/lib/services/generation-attempt';
import {
  fitFreeModelPromotionOutput,
  freeModelPromotionSpendMicrousd,
  type FreeModelPromotionFit,
  type FreeModelPromotionReservation,
} from '@/lib/server/free-model-promotion';
import { settleFreeModelPromotionTurn } from '@/lib/server/free-model-promotion-ledger';
import { withoutNativeDocumentData } from '@/app/api/llm/v1/chat/completions/lib/media-input';
import { DEFAULT_CHAT_TOOL_MAX_STEPS } from '@agiworkforce/cloud-contracts';
import { isFreeFundingClass, type FreeFundingClass } from '@/lib/billing/funding-class';
import { getKeyValueStore } from '@/lib/server/key-value';
import { endSecondTry, staysUncharged, unchargedDayMicrousd } from '@/lib/services/uncharged-day';
import {
  admitFreeUsage,
  readStoredFreeWindows,
  freeCapacityIsBusy,
  recordFreeBudgetStop,
  reserveFreeUsage,
  type FreeRouteClass,
  type FreeUsageAdmission,
  type FreeUsageFeature,
  type FreeUsageRefusalReason,
  type FreeUsageWindows,
} from '@/lib/early-access/free-usage-program';
import {
  recoverFreeNetworkHolds,
  reserveFreeNetworkSpend,
  settleFreeNetworkSpend,
  shareFreeNetworkHold,
  type FreeNetworkBooking,
  type FreeNetworkRequest,
} from '@/lib/early-access/free-network-spend';

export const FREE_TRIAL_INTERNAL_USAGE_POLICY = Object.freeze({
  get fiveHourBudgetMicrousd() {
    return getPlanFiveHourUsageBudgetMicrousd('free');
  },
  get fiveHourWindowHours() {
    return shortWindowHoursFor(MANAGED_USAGE_LIMITS.free);
  },
  get weeklyBudgetMicrousd() {
    return getPlanWeeklyUsageBudgetMicrousd('free');
  },
  weeklyWindowHours: 7 * 24,
  get monthlyBudgetMicrousd() {
    return getPlanMonthlyUsageBudgetMicrousd('free');
  },
});

/**
 * The windows one Free account has now, for admission and for everything that
 * shows its usage. The plan table is the ceiling: windows stored on the Free
 * controls row (`stored`) may only tighten it. A month that began under the
 * earlier allowance keeps every limit of it to its end, the day's and the
 * week's too, so the change of 2027-01-01 never shuts out someone for use they
 * were promised.
 */
function freeWindowsFor(
  snapshot: Pick<FreeTrialUsageSnapshotRow, 'account_period_end'>,
  stored: FreeUsageWindows | null,
): FreeUsageWindows {
  const plan = planFreeWindows(snapshot);
  if (stored === null) return plan;
  return {
    fiveHourBudgetMicrousd: Math.min(plan.fiveHourBudgetMicrousd, stored.fiveHourBudgetMicrousd),
    weeklyBudgetMicrousd: Math.min(plan.weeklyBudgetMicrousd, stored.weeklyBudgetMicrousd),
    monthlyBudgetMicrousd: Math.min(plan.monthlyBudgetMicrousd, stored.monthlyBudgetMicrousd),
  };
}

function planFreeWindows(
  snapshot: Pick<FreeTrialUsageSnapshotRow, 'account_period_end'>,
): FreeUsageWindows {
  const current = FREE_TRIAL_INTERNAL_USAGE_POLICY;
  const periodStart = new Date(snapshot.account_period_end);
  if (Number.isNaN(periodStart.getTime())) return current;
  periodStart.setUTCMonth(periodStart.getUTCMonth() - 1);
  const promised = freeManagedUsageLimit(periodStart);
  return {
    fiveHourBudgetMicrousd: Math.max(
      current.fiveHourBudgetMicrousd,
      microusdFromCredits(promised.fiveHourCredits ?? 0),
    ),
    weeklyBudgetMicrousd: Math.max(
      current.weeklyBudgetMicrousd,
      microusdFromCredits(promised.weeklyCredits),
    ),
    monthlyBudgetMicrousd: Math.max(
      current.monthlyBudgetMicrousd,
      microusdFromCredits(promised.monthlyCredits),
    ),
  };
}

/** The stored windows for a reader that only shows usage: unreadable ones leave the plan table. */
async function storedWindowsToShow(userId: string): Promise<FreeUsageWindows | null> {
  try {
    return await readStoredFreeWindows(getNeonDb(), userId);
  } catch (error) {
    logger.warn(
      { error, userId },
      'Stored Free windows could not be read; the plan table is shown',
    );
    return null;
  }
}

export type FreeTrialReservation = {
  kind: 'free_trial';
  userId: string;
  requestId: string;
  reservedMicrousd: number;
  unmetered?: true;
  /**
   * Present only for a turn served by an event-promoted model, which spends the
   * global event ceiling. Permanently free models carry none: their cost
   * predates the event and is not charged to it.
   */
  eventBudget?: EventBudgetReservation;
  /**
   * Present only for a turn the free model promotion pays for. Its token cost
   * is the promotion's, never the account's Free windows, so the reservation
   * is unmetered and this carries the spend the promotion holds for it.
   */
  promotion?: FreeModelPromotionReservation;
  /** Who funds the reservation, decided at reserve time (0440). */
  fundingClass?: FreeFundingClass;
  /** Free features switched off when the turn was admitted. */
  disabledFeatures?: readonly FreeUsageFeature[];
  /** The chat the turn served, carried onto its cost row. A call with no chat has none. */
  conversationId?: string;
  /** The app a chat turn came from, carried onto its cost row, which the turn's product event is derived from. */
  surface?: ProductAnalyticsSurface;
  /**
   * The hold was cut to 0463's per-hold cap while the account's windows and
   * the shared stop both had more room, so running out of it says nothing
   * about when the account can go on: it is never answered with the
   * account's reset time.
   */
  heldAtCap?: true;
  /** An app asked again by itself (`admitSecondTry`), so a turn that gives nothing is never charged. */
  secondTry?: true;
};

type FreeTrialSettlementOutcome = 'completed' | 'failed' | 'cancelled';

/** As the paid ledger records them: a turn its person stopped is neither delivered nor AGI's loss. */
const TASK_OUTCOMES = {
  completed: 'delivered',
  cancelled: 'stopped',
  failed: 'undelivered',
} as const satisfies Record<FreeTrialSettlementOutcome, CogsTaskOutcome>;

export const FREE_BUDGET_REACHED_ERROR_CLASS = 'free_trial_token_budget_reached';

const CHARGE_STEP_MICROUSD = chargeMicrousdForProviderCost(1);

export type FreeTrialCost = {
  tokenMicrousd: number;
  toolMicrousd: number;
  /**
   * Provider spend of a turn that failed after the provider produced tokens, or
   * of a page repair: never charged to the windows, but AGI paid it, so the
   * budget lines and the cost ledger count it.
   */
  absorbedMicrousd?: number;
  /**
   * What one of the calls behind `absorbedMicrousd` cost. A turn that gave nothing may have been
   * asked of several models, and past the account's day it is charged for one of them.
   */
  oneCallMicrousd?: number;
  /** The part of `toolMicrousd` the model provider bills on the same account as the tokens. */
  serverToolMicrousd?: number;
};

export interface FreeTrialToolSpend {
  /** Refused when the hold cannot cover it, or when `feature` is switched off for Free. */
  hold(providerMicrousd: number, feature?: FreeUsageFeature): boolean;
  settle(heldMicrousd: number, spentMicrousd: number): void;
  exhausted(): boolean;
  /** The most provider cost one more `hold` can still take. */
  headroomMicrousd(): number;
}

type FreeTrialUsageSnapshotRow = {
  five_hour_used_microusd: number | string;
  weekly_used_microusd: number | string;
  monthly_used_microusd: number | string;
  five_hour_half_used_at: string | Date | null;
  weekly_half_used_at: string | Date | null;
  account_period_end: string | Date;
};

type FreeAdmissionSnapshotRow = FreeTrialUsageSnapshotRow & {
  hold_cap_microusd: number | string | null;
};

type FreeTrialReservationRow = {
  window_started_at: string | Date;
  reserved_microusd: number | string;
  settled_at: string | Date | null;
  funding_class?: string | null;
};

type ReserveResult =
  | { ok: true; reservation: FreeTrialReservation }
  | {
      ok: false;
      code: 'budget_reached';
      resetAt: string | null;
      /**
       * Set only when this request id already holds a reservation: a resend,
       * not the account running out. `in_progress` while its lease is live
       * and unsettled, `settled` once it settled or the lease lapsed.
       */
      repeated?: 'in_progress' | 'settled';
    }
  | {
      ok: false;
      code: 'program_refused';
      reason: FreeUsageRefusalReason;
      /** When the refusal changes: a budget reset, or the date the cohort or the account ended. */
      resetAt: string | null;
      feature: FreeUsageFeature;
    };

export type FreeTrialPublicUsage = {
  usagePercentage: number;
  resetAt: string | null;
  sessionUsagePercentage: number;
  sessionResetAt: string | null;
  weeklyUsagePercentage: number;
  weeklyResetAt: string | null;
  hasUsageRemaining: boolean;
  monthlyUsedMicrousd: number;
  weeklyUsedMicrousd: number;
  fiveHourUsedMicrousd: number;
};

/**
 * What an account used in its trailing day and week and in its month.
 * `rolling_floor` starts the day and the week with the month in one case only:
 * the first month under the allowance of `FREE_ALLOWANCE_CHANGES_AT`, for an
 * account whose month before it began earlier. What that month was allowed to
 * use would otherwise fill the smaller day and week before the new month began.
 * Months are counted in UTC, as `planFreeWindows` counts them: in the time zone
 * of the database session, a month that begins at midnight UTC on the first
 * could begin a day early, before the change.
 */
const FREE_USAGE_SNAPSHOT_SQL = `
  with account_anchor as (
    select anchored_at,
           read_at,
           greatest(
             0,
             (extract(year from read_at)::integer - extract(year from anchored_at)::integer) * 12
               + extract(month from read_at)::integer
               - extract(month from anchored_at)::integer
           ) as month_guess
    from (
      select created_at at time zone 'UTC' as anchored_at, now() at time zone 'UTC' as read_at
      from public.profiles
      where id = $1
    ) as utc_clock
  ),
  account_month as (
    select anchored_at,
           greatest(
             0,
             month_guess - case
               when anchored_at + make_interval(months => month_guess) > read_at then 1
               else 0
             end
           ) as elapsed_months
    from account_anchor
  ),
  month_bounds as (
    select elapsed_months,
           (anchored_at + make_interval(months => elapsed_months - 1)) at time zone 'UTC'
             as previous_start,
           (anchored_at + make_interval(months => elapsed_months)) at time zone 'UTC'
             as period_start,
           (anchored_at + make_interval(months => elapsed_months + 1)) at time zone 'UTC'
             as period_end
    from account_month
  ),
  account_period as (
    select period_start,
           period_end,
           case
             when elapsed_months > 0
               and period_start >= '${FREE_ALLOWANCE_CHANGES_AT}'::timestamptz
               and previous_start < '${FREE_ALLOWANCE_CHANGES_AT}'::timestamptz
               then period_start
             else '-infinity'::timestamptz
           end as rolling_floor
    from month_bounds
  ),
  relevant_usage as (
    select reservation.created_at,
           coalesce(
             reservation.actual_cost_microusd,
             case when $4::boolean then reservation.reserved_microusd else 0 end
           ) as used_microusd
    from public.free_daily_usage_reservations as reservation
    cross join account_period
    where reservation.user_id = $1
      and reservation.created_at >= least(
        now() - $3 * interval '1 hour',
        account_period.period_start
      )
  ),
  windowed_usage as (
    select relevant_usage.created_at,
           relevant_usage.used_microusd,
           relevant_usage.created_at >= greatest(
             now() - $2 * interval '1 hour', account_period.rolling_floor) as in_five_hours,
           relevant_usage.created_at >= greatest(
             now() - $3 * interval '1 hour', account_period.rolling_floor) as in_week
    from relevant_usage
    cross join account_period
  ),
  -- A window resets when half of what it counts has left it, as in rolling-usage.ts.
  running_usage as (
    select windowed_usage.*,
           coalesce(sum(used_microusd) filter (where in_five_hours) over newer_rows, 0) * 2
             <= sum(used_microusd) filter (where in_five_hours) over () as frees_five_hours,
           coalesce(sum(used_microusd) filter (where in_week) over newer_rows, 0) * 2
             <= sum(used_microusd) filter (where in_week) over () as frees_week
    from windowed_usage
    window newer_rows as (
      order by created_at desc rows between unbounded preceding and 1 preceding)
  )
  select coalesce(sum(used_microusd) filter (where in_five_hours), 0)::bigint
           as five_hour_used_microusd,
         coalesce(sum(used_microusd) filter (where in_week), 0)::bigint as weekly_used_microusd,
         coalesce(sum(used_microusd) filter (
           where created_at >= account_period.period_start
         ), 0)::bigint as monthly_used_microusd,
         min(created_at) filter (
           where in_five_hours and used_microusd > 0 and frees_five_hours
         ) as five_hour_half_used_at,
         min(created_at) filter (
           where in_week and used_microusd > 0 and frees_week
         ) as weekly_half_used_at,
         account_period.period_end as account_period_end
  from account_period
  left join running_usage on true
  group by account_period.period_start, account_period.period_end`;

/**
 * The admission snapshot of a turn a budget line meters: the account's
 * windows and, in the same statement, the most one hold may take
 * (`free_usage_hold_cap`, 0463, NULL when no line caps it). $5 and $6 are the
 * funding class and the provider.
 */
const FREE_ADMISSION_SNAPSHOT_SQL = `
  select snapshot.*, public.free_usage_hold_cap($5, $6) as hold_cap_microusd
  from (${FREE_USAGE_SNAPSHOT_SQL}) as snapshot`;

type FreeTrialBudgetResult =
  | { ok: true; maxOutputTokens: number }
  | { ok: false; code: 'budget_reached' }
  | Extract<FreeModelPromotionFit, { ok: false }>;

const PROMPT_FRAMING_TOKENS = 64;

// An image or a PDF page is billed by its pixels, so its base64 length says
// nothing about its cost; the catalogue's per-image bound does. A PDF's text
// layer stays bounded by the bytes of its complete extracted text.
export function estimateConservativeFreeInputTokens(input: {
  model: string;
  messages: unknown;
  tools?: unknown;
}): number {
  const payload = { messages: input.messages, ...(input.tools ? { tools: input.tools } : {}) };
  const metadata = getModelMetadataById(input.model);
  const imageTokenCeiling = metadata?.imageInput?.maxInputTokensPerImage;

  if (imageTokenCeiling === undefined) {
    const serializedBytes = utf8ByteLength(JSON.stringify(payload));
    if (!containsImageInput(payload)) return serializedBytes + PROMPT_FRAMING_TOKENS;
    return Math.max(serializedBytes + PROMPT_FRAMING_TOKENS, metadata?.contextWindow ?? 1_000_000);
  }

  const pageImageTokenCeiling =
    metadata?.documentInput?.maxInputTokensPerPageImage ?? imageTokenCeiling;
  let imageTokens = 0;
  const serializedWithoutEncodedMedia = JSON.stringify(payload, (_key, value: unknown) => {
    if (isImageInputPart(value)) {
      imageTokens += imageTokenCeiling;
      return { type: 'image_url' };
    }
    const document = withoutNativeDocumentData(value);
    if (!document) return value;
    imageTokens += document.pageCount * pageImageTokenCeiling;
    return document.part;
  });
  return utf8ByteLength(serializedWithoutEncodedMedia) + PROMPT_FRAMING_TOKENS + imageTokens;
}

/**
 * The tokens of a request's system text and tools, the only part a provider's
 * cache keeps at a long lifetime, or undefined when the call writes no cache.
 * An adapter may mark its breakpoints whatever the request's flag says, so a
 * model the catalog gives a write price always counts as writing.
 */
function cachePrefixTokens(
  modelId: string,
  request: { messages: unknown; tools?: unknown; usePromptCache?: boolean },
): number | undefined {
  if (request.usePromptCache !== true && !getModelMetadataById(modelId)?.cachePolicy) {
    return undefined;
  }
  const messages: unknown[] = Array.isArray(request.messages) ? request.messages : [];
  const system = messages.filter(
    (message) => (message as { role?: unknown } | null)?.role === 'system',
  );
  return utf8ByteLength(JSON.stringify([system, request.tools ?? null])) + PROMPT_FRAMING_TOKENS;
}

function providerCallCeilingMicrousd(
  call: { provider: string; model: string; cachePrefixTokens?: number },
  usage: Pick<TokenUsage, 'promptTokens' | 'completionTokens' | 'totalTokens'>,
): number {
  return call.cachePrefixTokens === undefined
    ? LLMCostCalculator.calculateCostMicrousd(call.provider, call.model, usage)
    : LLMCostCalculator.calculateCacheWriteCeilingMicrousd(
        call.provider,
        call.model,
        usage,
        call.cachePrefixTokens,
      );
}

export function fitFreeTrialOutputBudget(input: {
  reservation: FreeTrialReservation;
  provider: string;
  model: string;
  estimatedInputTokens: number;
  requestedMaxOutputTokens: number;
  priorCostMicrousd?: number;
  /** Set when the call may write to the provider's prompt cache: see `cachePrefixTokens`. */
  cachePrefixTokens?: number;
}): FreeTrialBudgetResult {
  const promptTokens = toNonNegativeInteger(input.estimatedInputTokens);
  const priorCostMicrousd = nonNegativeMicrousd(input.priorCostMicrousd);
  const requestedMaxOutputTokens = toNonNegativeInteger(input.requestedMaxOutputTokens);
  if (requestedMaxOutputTokens === 0) {
    return { ok: false, code: 'budget_reached' };
  }
  if (input.reservation.unmetered) {
    return { ok: true, maxOutputTokens: requestedMaxOutputTokens };
  }
  if (input.reservation.reservedMicrousd <= 0) return { ok: false, code: 'budget_reached' };

  const costFor = (nextOutputTokens: number): number =>
    chargeMicrousdForProviderCost(
      priorCostMicrousd +
        providerCallCeilingMicrousd(input, {
          promptTokens,
          completionTokens: nextOutputTokens,
          totalTokens: promptTokens + nextOutputTokens,
        }),
    );

  if (costFor(1) > input.reservation.reservedMicrousd) {
    return { ok: false, code: 'budget_reached' };
  }
  if (costFor(requestedMaxOutputTokens) <= input.reservation.reservedMicrousd) {
    return { ok: true, maxOutputTokens: requestedMaxOutputTokens };
  }

  let low = 1;
  let high = requestedMaxOutputTokens - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (costFor(middle) <= input.reservation.reservedMicrousd) low = middle;
    else high = middle - 1;
  }
  return { ok: true, maxOutputTokens: low };
}

/**
 * How much a Free chat turn holds: enough for every provider step the turn may
 * take at this request's size and output cap, never the whole remaining
 * window. A whole-window hold (about $1 against a typical $0.0001 turn) left
 * nothing for the turn's own title and follow-up calls and tied up the shared
 * early-access budget. The hold is still an upper bound: each step's output is
 * fitted to what the hold has left, so a turn that outgrows it stops rather
 * than overspends. The minimum is one step, so a nearly spent window still
 * serves a short answer.
 */
const FREE_TOOL_STEP_GROWTH = 2;

export function estimateFreeTurnHoldMicrousd(input: {
  provider: string;
  model: string;
  request: {
    model: string;
    messages: unknown;
    tools?: unknown;
    max_tokens: number;
    usePromptCache?: boolean;
  };
  priorCostMicrousd?: number;
}): { estimatedMicrousd: number; minimumMicrousd: number } {
  const promptTokens = estimateConservativeFreeInputTokens({
    model: input.request.model,
    messages: input.request.messages,
    tools: input.request.tools,
  });
  const completionTokens = toNonNegativeInteger(input.request.max_tokens);
  const stepUsage = {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
  };
  const stepMicrousd = LLMCostCalculator.calculateCostMicrousd(
    input.provider,
    input.model,
    stepUsage,
  );
  // Only the first step can write the whole prompt to the cache; a later one
  // reads it back at a fraction of the plain price and writes what was added.
  const firstStepMicrousd = providerCallCeilingMicrousd(
    {
      provider: input.provider,
      model: input.model,
      cachePrefixTokens: cachePrefixTokens(input.request.model, input.request),
    },
    stepUsage,
  );
  const hasTools = Array.isArray(input.request.tools) && input.request.tools.length > 0;
  // A tool turn's later steps resend its tool results and earlier output, so
  // each is allowed twice the first step's size; one step with no tools.
  const steps = hasTools ? DEFAULT_CHAT_TOOL_MAX_STEPS * FREE_TOOL_STEP_GROWTH : 1;
  const prior = nonNegativeMicrousd(input.priorCostMicrousd);
  return {
    estimatedMicrousd: Math.max(
      1,
      Math.ceil(prior + firstStepMicrousd + (steps - 1) * stepMicrousd),
    ),
    minimumMicrousd: Math.max(1, Math.ceil(prior + firstStepMicrousd)),
  };
}

export function applyFreeTrialProviderBudget(input: {
  reservation: FreeTrialReservation;
  provider: string;
  request: {
    model: string;
    messages: unknown;
    tools?: unknown;
    max_tokens: number;
    usePromptCache?: boolean;
  };
  priorCostMicrousd?: number;
}): FreeTrialBudgetResult {
  const result = input.reservation.promotion
    ? fitFreeModelPromotionOutput({
        reservation: input.reservation.promotion,
        provider: input.provider,
        model: input.request.model,
        request: input.request,
        requestedMaxOutputTokens: input.request.max_tokens,
        priorCostMicrousd: input.priorCostMicrousd,
      })
    : fitFreeTrialOutputBudget({
        reservation: input.reservation,
        provider: input.provider,
        model: input.request.model,
        estimatedInputTokens: estimateConservativeFreeInputTokens({
          model: input.request.model,
          messages: input.request.messages,
          tools: input.request.tools,
        }),
        requestedMaxOutputTokens: input.request.max_tokens,
        priorCostMicrousd: input.priorCostMicrousd,
        cachePrefixTokens: cachePrefixTokens(input.request.model, input.request),
      });
  if (result.ok) {
    input.request.max_tokens = result.maxOutputTokens;
    // The promotion reserves its turns at the plain input price, and its models
    // are Anthropic's, whose adapter writes no cache without this flag.
    if (input.reservation.promotion) input.request.usePromptCache = false;
  }
  return result;
}

/**
 * Fits a call on another model inside the hold a turn already has, or null when that hold cannot
 * cover the call: a prompt past the model's price step, say. The hold is never raised for it, so
 * the turn keeps one reservation and settles once at what the serving model cost.
 */
export function fitFreeTrialFallback<
  Request extends Parameters<typeof applyFreeTrialProviderBudget>[0]['request'],
>(input: {
  reservation: FreeTrialReservation;
  provider: string;
  request: Request;
  priorCostMicrousd?: number;
}): Request | null {
  const request = { ...input.request };
  return applyFreeTrialProviderBudget({ ...input, request }).ok ? request : null;
}

export function freeTrialSpendMicrousd(
  reservation: FreeTrialReservation,
  cost: FreeTrialCost,
): number {
  const toolMicrousd = nonNegativeMicrousd(cost.toolMicrousd);
  const promotionPaidToolMicrousd = reservation.promotion
    ? Math.min(nonNegativeMicrousd(cost.serverToolMicrousd), toolMicrousd)
    : 0;
  return (
    (reservation.unmetered ? 0 : nonNegativeMicrousd(cost.tokenMicrousd)) +
    toolMicrousd -
    promotionPaidToolMicrousd
  );
}

export function createFreeTrialToolSpend(input: {
  reservation: FreeTrialReservation;
  spent: () => FreeTrialCost;
  record: (spentMicrousd: number) => void;
}): FreeTrialToolSpend {
  let heldMicrousd = 0;
  let exhausted = false;
  return {
    headroomMicrousd() {
      const spent = input.spent();
      const committed = freeTrialSpendMicrousd(input.reservation, {
        ...spent,
        toolMicrousd: spent.toolMicrousd + heldMicrousd,
      });
      const left = input.reservation.reservedMicrousd - chargeMicrousdForProviderCost(committed);
      return Math.max(0, Math.floor(left / CHARGE_STEP_MICROUSD) * CHARGE_STEP_MICROUSD);
    },
    hold(providerMicrousd, feature) {
      if (feature && input.reservation.disabledFeatures?.includes(feature)) return false;
      const spent = input.spent();
      const committed = freeTrialSpendMicrousd(input.reservation, {
        ...spent,
        toolMicrousd: spent.toolMicrousd + heldMicrousd + nonNegativeMicrousd(providerMicrousd),
      });
      if (chargeMicrousdForProviderCost(committed) > input.reservation.reservedMicrousd) {
        exhausted = true;
        return false;
      }
      heldMicrousd += nonNegativeMicrousd(providerMicrousd);
      return true;
    },
    settle(released, spentMicrousd) {
      heldMicrousd = Math.max(0, heldMicrousd - nonNegativeMicrousd(released));
      input.record(nonNegativeMicrousd(spentMicrousd));
    },
    exhausted: () => exhausted,
  };
}

export function scopeFreeTrialToolSpend(
  parent: FreeTrialToolSpend,
): FreeTrialToolSpend & { spentMicrousd(): number } {
  let spentMicrousd = 0;
  return {
    hold: (providerMicrousd, feature) => parent.hold(providerMicrousd, feature),
    settle(heldMicrousd, spent) {
      spentMicrousd += nonNegativeMicrousd(spent);
      parent.settle(heldMicrousd, spent);
    },
    exhausted: () => parent.exhausted(),
    headroomMicrousd: () => parent.headroomMicrousd(),
    spentMicrousd: () => spentMicrousd,
  };
}

export function fitsFreeTrialWindow(providerMicrousd: number): boolean {
  const { fiveHourBudgetMicrousd, weeklyBudgetMicrousd, monthlyBudgetMicrousd } =
    FREE_TRIAL_INTERNAL_USAGE_POLICY;
  return (
    chargeMicrousdForProviderCost(providerMicrousd) <=
    Math.min(fiveHourBudgetMicrousd, weeklyBudgetMicrousd, monthlyBudgetMicrousd)
  );
}

export function freeTrialRetryAfterSeconds(
  resetAt: string | null,
  nowMs: number = Date.now(),
): number | undefined {
  const resetMs = resetAt ? Date.parse(resetAt) : Number.NaN;
  if (!Number.isFinite(resetMs)) return undefined;
  return Math.max(1, Math.ceil((resetMs - nowMs) / 1_000));
}

export function buildFreeWebsiteSubscription(userId: string): SubscriptionInfo {
  const now = new Date();
  const periodEnd = new Date(now);
  periodEnd.setUTCDate(periodEnd.getUTCDate() + 30);

  return {
    id: `website-free:${userId}`,
    user_id: userId,
    plan_tier: 'free',
    status: 'active',
    current_period_start: now,
    current_period_end: periodEnd,
    stripe_subscription_id: null,
    stripe_price_id: null,
  };
}

export function isFreePlanTier(planTier: string | null | undefined): boolean {
  return isFreeBillingPlanTier((planTier ?? '').toLowerCase());
}

/**
 * Whether this request is served through Free access.
 *
 * An active event promotion answers yes for the models it covers. The
 * promotion widens which models a Free account may name and remains bounded by
 * its shared event ceiling and by the account's Free windows.
 */
export function isFreeTrialRequest(params: {
  requestedModel: string;
  planTier: string | null | undefined;
}): boolean {
  if (!isFreePlanTier(params.planTier)) return false;
  const requestedModel = params.requestedModel.trim().toLowerCase();
  if (FREE_TRIAL_MODELS.includes(requestedModel)) return true;
  return eventAllowsModel(requestedModel, params.planTier);
}

/**
 * Reachable ONLY because the promotion is running, as opposed to free on its
 * own merits. This is what the global event ceiling is charged for: a
 * permanently free model costs what it has always cost, and billing that to the
 * event would exhaust the event budget on traffic the event did not create.
 */
export function isEventPromotedRequest(params: {
  requestedModel: string;
  planTier: string | null | undefined;
}): boolean {
  if (!isFreePlanTier(params.planTier)) return false;
  const requestedModel = params.requestedModel.trim().toLowerCase();
  if (FREE_TRIAL_MODELS.includes(requestedModel)) return false;
  return eventAllowsModel(requestedModel, params.planTier);
}

function usageFromSnapshot(snapshot: FreeTrialUsageSnapshotRow): {
  fiveHourUsed: number;
  weeklyUsed: number;
  monthlyUsed: number;
} {
  return {
    fiveHourUsed: toNonNegativeInteger(snapshot.five_hour_used_microusd),
    weeklyUsed: toNonNegativeInteger(snapshot.weekly_used_microusd),
    monthlyUsed: toNonNegativeInteger(snapshot.monthly_used_microusd),
  };
}

function remainingFromSnapshot(
  snapshot: FreeTrialUsageSnapshotRow,
  windows: FreeUsageWindows,
): number {
  const { fiveHourBudgetMicrousd, weeklyBudgetMicrousd, monthlyBudgetMicrousd } = windows;
  const { fiveHourUsed, weeklyUsed, monthlyUsed } = usageFromSnapshot(snapshot);
  return Math.max(
    0,
    Math.min(
      fiveHourBudgetMicrousd - fiveHourUsed,
      weeklyBudgetMicrousd - weeklyUsed,
      monthlyBudgetMicrousd - monthlyUsed,
    ),
  );
}

function bindingResetAt(
  snapshot: FreeTrialUsageSnapshotRow,
  budgets: FreeUsageWindows,
): string | null {
  const { fiveHourWindowHours, weeklyWindowHours } = FREE_TRIAL_INTERNAL_USAGE_POLICY;
  const { fiveHourBudgetMicrousd, weeklyBudgetMicrousd, monthlyBudgetMicrousd } = budgets;
  const { fiveHourUsed, weeklyUsed, monthlyUsed } = usageFromSnapshot(snapshot);
  const windows = [
    {
      remaining: fiveHourBudgetMicrousd - fiveHourUsed,
      resetAt: getRollingResetAt(snapshot.five_hour_half_used_at, fiveHourWindowHours),
    },
    {
      remaining: weeklyBudgetMicrousd - weeklyUsed,
      resetAt: getRollingResetAt(snapshot.weekly_half_used_at, weeklyWindowHours),
    },
    {
      remaining: monthlyBudgetMicrousd - monthlyUsed,
      resetAt: toIsoTimestamp(snapshot.account_period_end),
    },
  ];
  // Every spent window must reopen before a send is admitted, so the wait is
  // the latest of their resets even when a shorter one is overspent by more.
  // With none spent, the tightest window (or windows) is the one that binds.
  const spent = windows.filter((window) => window.remaining <= 0);
  const least = Math.min(...windows.map((window) => window.remaining));
  return (spent.length > 0 ? spent : windows.filter((window) => window.remaining === least))
    .map((window) => window.resetAt)
    .filter((reset): reset is string => reset !== null)
    .reduce<string | null>(
      (latest, reset) => (latest === null || reset > latest ? reset : latest),
      null,
    );
}

async function readFreeUsageSnapshot(
  db: DatabaseAdapter,
  userId: string,
  countHolds: boolean,
): Promise<FreeTrialUsageSnapshotRow | undefined> {
  const { fiveHourWindowHours, weeklyWindowHours } = FREE_TRIAL_INTERNAL_USAGE_POLICY;
  const [snapshot] = await db.query<FreeTrialUsageSnapshotRow>(FREE_USAGE_SNAPSHOT_SQL, [
    userId,
    fiveHourWindowHours,
    weeklyWindowHours,
    countHolds,
  ]);
  return snapshot;
}

export async function getFreeTrialPublicUsage(
  db: DatabaseAdapter,
  userId: string,
): Promise<FreeTrialPublicUsage> {
  const { fiveHourWindowHours, weeklyWindowHours } = FREE_TRIAL_INTERNAL_USAGE_POLICY;
  const snapshot = await readFreeUsageSnapshot(db, userId, false);

  if (!snapshot) {
    return {
      usagePercentage: 0,
      resetAt: null,
      sessionUsagePercentage: 0,
      sessionResetAt: null,
      weeklyUsagePercentage: 0,
      weeklyResetAt: null,
      hasUsageRemaining: true,
      monthlyUsedMicrousd: 0,
      weeklyUsedMicrousd: 0,
      fiveHourUsedMicrousd: 0,
    };
  }

  const { fiveHourUsed, weeklyUsed, monthlyUsed } = usageFromSnapshot(snapshot);
  const windows = freeWindowsFor(snapshot, await storedWindowsToShow(userId));
  const { fiveHourBudgetMicrousd, weeklyBudgetMicrousd, monthlyBudgetMicrousd } = windows;

  return {
    usagePercentage: toPublicUsagePercentage(monthlyUsed, monthlyBudgetMicrousd),
    resetAt: toIsoTimestamp(snapshot.account_period_end),
    sessionUsagePercentage: toPublicUsagePercentage(fiveHourUsed, fiveHourBudgetMicrousd),
    sessionResetAt: getRollingResetAt(snapshot.five_hour_half_used_at, fiveHourWindowHours),
    weeklyUsagePercentage: toPublicUsagePercentage(weeklyUsed, weeklyBudgetMicrousd),
    weeklyResetAt: getRollingResetAt(snapshot.weekly_half_used_at, weeklyWindowHours),
    hasUsageRemaining: remainingFromSnapshot(snapshot, windows) > 0,
    monthlyUsedMicrousd: monthlyUsed,
    weeklyUsedMicrousd: weeklyUsed,
    fiveHourUsedMicrousd: fiveHourUsed,
  };
}

export async function freeTrialResetAt(userId: string): Promise<string | null> {
  const db = createClaimedUserScopedDb(getNeonDb(), { userId, organizationId: null });
  try {
    const snapshot = await readFreeUsageSnapshot(db, userId, true);
    if (!snapshot) return null;
    return bindingResetAt(snapshot, freeWindowsFor(snapshot, await storedWindowsToShow(userId)));
  } catch (error) {
    logger.warn({ error, userId }, 'Free-tier reset time could not be read');
    return null;
  }
}

async function readFreeAdmissionSnapshot(
  tx: DatabaseAdapter,
  userId: string,
  line: { fundingClass: FreeFundingClass; provider: string },
): Promise<FreeAdmissionSnapshotRow | undefined> {
  const { fiveHourWindowHours, weeklyWindowHours } = FREE_TRIAL_INTERNAL_USAGE_POLICY;
  const [snapshot] = await tx.query<FreeAdmissionSnapshotRow>(FREE_ADMISSION_SNAPSHOT_SQL, [
    userId,
    fiveHourWindowHours,
    weeklyWindowHours,
    true,
    line.fundingClass,
    line.provider,
  ]);
  return snapshot;
}

function holdCapFrom(
  snapshot: FreeTrialUsageSnapshotRow | FreeAdmissionSnapshotRow,
): number | null {
  const value = 'hold_cap_microusd' in snapshot ? snapshot.hold_cap_microusd : null;
  return value === null || value === undefined ? null : toNonNegativeInteger(value);
}

async function insertFreeReservation(
  tx: DatabaseAdapter,
  params: {
    userId: string;
    requestId: string;
    leaseSeconds: number;
    provider: string;
    model: string;
    conversationId?: string;
    fundingClass?: FreeFundingClass;
    feature?: FreeUsageFeature;
  },
  reservedMicrousd: number,
): Promise<void> {
  const reserved = await tx.execute(
    `insert into public.free_daily_usage_reservations
       (user_id, request_id, window_started_at, reserved_microusd,
        lease_expires_at, provider, model, conversation_id, funding_class, feature)
     values ($1, $2, now(), $3, now() + make_interval(secs => $4), $5, $6, $7::uuid, $8, $9)`,
    [
      params.userId,
      params.requestId,
      reservedMicrousd,
      params.leaseSeconds,
      params.provider,
      params.model,
      params.conversationId ?? null,
      params.fundingClass ?? null,
      params.feature ?? null,
    ],
  );
  if (reserved !== 1) throw new Error('Free-tier usage reservation failed');
}

interface FreeHoldChoice {
  /** What to hold; null when the request does not fit. */
  reservedMicrousd: number | null;
  /** What the turn asked for, or all the room there was. */
  wantedMicrousd: number;
  /** The least that would have been worth holding. */
  leastMicrousd: number;
}

/** The rule free_usage_reserve (0515) applies under the lock, here for a quote and for a refusal's reason. */
function chooseFreeHold(input: {
  accountRemaining: number;
  ceilingMicrousd: number | null;
  holdCapMicrousd: number | null;
  /** Null holds all the room there is. */
  requestedMicrousd: number | null;
  /** The least worth holding when the request does not fit; null refuses it instead. */
  minimumMicrousd: number | null;
}): FreeHoldChoice {
  const remaining = Math.min(
    input.accountRemaining,
    input.ceilingMicrousd ?? Number.MAX_SAFE_INTEGER,
    input.holdCapMicrousd ?? Number.MAX_SAFE_INTEGER,
  );
  const requested = input.requestedMicrousd ?? remaining;
  const least = input.minimumMicrousd ?? requested;
  const wanted =
    input.minimumMicrousd !== null && requested > remaining && remaining >= least
      ? remaining
      : requested;
  return {
    reservedMicrousd: remaining === 0 || wanted > remaining ? null : wanted,
    wantedMicrousd: wanted,
    leastMicrousd: least,
  };
}

export async function beginFreeTrialRequest(params: {
  userId: string;
  requestId: string;
  /** The requested model is selectable only because the event promotes it. */
  eventPromoted?: boolean;
  freePoolRoute?: boolean;
  /** The free model promotion holds this turn's token spend, so the windows do not. */
  promotion?: FreeModelPromotionReservation;
  estimatedMicrousd?: number;
  /** Below the estimate, the least that is still worth holding: the window's remainder is held instead when it covers this. */
  minimumMicrousd?: number;
  leaseSeconds: number;
  provider: string;
  model: string;
  conversationId?: string;
  /** The Free entry point, for the per-feature kill switch and attribution. Defaults to chat. */
  feature?: FreeUsageFeature;
  /** The app the turn came from. A call no person asked for, such as a title, names none. */
  surface?: ProductAnalyticsSurface | undefined;
  /** The request's network (`clientNetworkIdentifier`), for the Free per-network cap. */
  networkId?: string | undefined;
}): Promise<ReserveResult> {
  const feature: FreeUsageFeature = params.feature ?? 'chat';
  // Event-promoted turns are founder-funded: the event ceiling bounds them,
  // not the cohort budget. Free-pool turns are provider-funded.
  const routeClass: FreeRouteClass =
    params.freePoolRoute === true
      ? 'provider_pool'
      : params.promotion || params.eventPromoted === true
        ? 'founder_promotion'
        : 'metered';
  const db = createClaimedUserScopedDb(getNeonDb(), {
    userId: params.userId,
    organizationId: null,
  });
  const unmetered =
    params.freePoolRoute === true || params.promotion ? { unmetered: true as const } : {};
  const promotion = params.promotion ? { promotion: params.promotion } : {};

  const programRefusal = (
    admission: Extract<FreeUsageAdmission, { admitted: false }>,
  ): ReserveResult => ({
    ok: false,
    code: 'program_refused',
    reason: admission.reason,
    resetAt: admission.resetAt,
    feature,
  });

  const requestedMicrousd =
    params.estimatedMicrousd === undefined
      ? null
      : Math.max(1, chargeMicrousdForProviderCost(params.estimatedMicrousd));
  const minimumMicrousd =
    params.minimumMicrousd === undefined
      ? null
      : Math.max(1, chargeMicrousdForProviderCost(params.minimumMicrousd));

  /**
   * The busy answer when the holds of turns in flight are what refuses this
   * one, null when the refusal stands.
   */
  const busyRefusal = async (
    tx: DatabaseAdapter,
    reason: FreeUsageRefusalReason,
    leastMicrousd: number = minimumMicrousd ?? requestedMicrousd ?? 1,
  ): Promise<ReserveResult | null> => {
    if (!(await freeCapacityIsBusy(tx, { reason, provider: params.provider, leastMicrousd }))) {
      return null;
    }
    logger.warn(
      { event: 'free_usage_capacity_busy', reason, provider: params.provider, feature },
      '[free-usage] open holds fill a shared Free budget line; the turn is asked to try again',
    );
    return programRefusal({ admitted: false, reason: 'capacity_busy', resetAt: null });
  };

  let networkHeld = false;
  const releaseNetworkHold = async () => {
    if (!networkHeld) return;
    await settleFreeNetworkSpend({
      store: getKeyValueStore(),
      userId: params.userId,
      requestId: params.requestId,
      usedMicrousd: 0,
    });
  };
  const reserve = async (tx: DatabaseAdapter): Promise<ReserveResult> => {
    await tx.execute('insert into public.profiles (id) values ($1) on conflict (id) do nothing', [
      params.userId,
    ]);

    await tx.execute(
      `insert into public.website_auto_economy_trial_usage
         (user_id, prompt_count, period_tokens_used, period_started_at,
          daily_cost_microusd, daily_reserved_microusd, daily_started_at,
          first_prompt_at, last_prompt_at)
       values ($1, 0, 0, now(), 0, 0, now(), now(), now())
       on conflict (user_id) do nothing`,
      [params.userId],
    );

    const [lockedUsage] = await tx.query<{ user_id: string }>(
      `select user_id
       from public.website_auto_economy_trial_usage
       where user_id = $1
       for update`,
      [params.userId],
    );
    if (!lockedUsage) throw new Error('Free-tier usage ledger unavailable');

    const [existingReservation] = await tx.query<
      FreeTrialReservationRow & { lease_live?: boolean | null }
    >(
      `select window_started_at, reserved_microusd, settled_at,
              lease_expires_at > now() as lease_live
       from public.free_daily_usage_reservations
       where user_id = $1 and request_id = $2
       for update`,
      [params.userId, params.requestId],
    );
    if (existingReservation) {
      return {
        ok: false,
        code: 'budget_reached',
        resetAt: null,
        repeated:
          !existingReservation.settled_at && existingReservation.lease_live === true
            ? 'in_progress'
            : 'settled',
      };
    }

    // Cohort, outside-cohort mode, kill switches and the global budget, all
    // before the free-pool and promotion branch below, which would otherwise
    // admit a turn with nothing left. Nothing shared is locked yet: every Free
    // request in the world meets on the class's counters, so a turn that will
    // be refused never waits there, and one that fits takes the lock in the
    // last statement only (reserveFreeUsage).
    const admission = await admitFreeUsage(tx, {
      userId: params.userId,
      provider: params.provider,
      feature,
      routeClass,
    });
    if (!admission.admitted) {
      return (await busyRefusal(tx, admission.reason)) ?? programRefusal(admission);
    }

    const { fundingClass } = admission;
    // Only a turn a budget line meters has a ceiling, and only such a turn
    // reads 0463's per-hold cap.
    const snapshot =
      admission.ceilingMicrousd === null
        ? await readFreeUsageSnapshot(tx, params.userId, true)
        : await readFreeAdmissionSnapshot(tx, params.userId, {
            fundingClass,
            provider: params.provider,
          });
    if (!snapshot) throw new Error('Free-tier usage snapshot unavailable');

    const windows = freeWindowsFor(snapshot, admission.windows);
    const accountRemaining = remainingFromSnapshot(snapshot, windows);
    const admitted = (
      by: Extract<FreeUsageAdmission, { admitted: true }>,
      reservedMicrousd: number,
      heldAtCap: boolean,
    ): ReserveResult => ({
      ok: true,
      reservation: {
        kind: 'free_trial',
        userId: params.userId,
        requestId: params.requestId,
        reservedMicrousd,
        ...unmetered,
        ...promotion,
        fundingClass: by.fundingClass,
        ...(by.disabledFeatures.length > 0 ? { disabledFeatures: by.disabledFeatures } : {}),
        ...(params.conversationId ? { conversationId: params.conversationId } : {}),
        ...(params.surface ? { surface: params.surface } : {}),
        ...(heldAtCap ? { heldAtCap: true as const } : {}),
      },
    });

    if (params.freePoolRoute === true || params.promotion) {
      const hold = chooseFreeHold({
        accountRemaining,
        ceilingMicrousd: admission.ceilingMicrousd,
        holdCapMicrousd: null,
        requestedMicrousd,
        minimumMicrousd,
      });
      const reservedMicrousd = hold.reservedMicrousd ?? 0;
      await insertFreeReservation(tx, { ...params, fundingClass, feature }, reservedMicrousd);
      return admitted(admission, reservedMicrousd, false);
    }

    const refused = async (
      by: Extract<FreeUsageAdmission, { admitted: true }>,
      hold: FreeHoldChoice,
      holdCapMicrousd: number | null,
    ): Promise<ReserveResult> => {
      if (holdCapMicrousd !== null && holdCapMicrousd < hold.leastMicrousd) {
        // Too large for one Free hold whatever the stop and the windows
        // hold, so no reset would admit it: plain Free-limit wording, no
        // reset time, and no trip recorded.
        return { ok: false, code: 'budget_reached', resetAt: null };
      }
      if (
        by.ceilingMicrousd !== null &&
        by.ceilingMicrousd < Math.min(hold.wantedMicrousd, accountRemaining)
      ) {
        // The account still has room; the shared budget does not.
        const reason =
          by.fundingClass === 'public_free' ? 'public_budget_exhausted' : 'budget_exhausted';
        const busy = await busyRefusal(tx, reason, hold.leastMicrousd);
        if (busy) return busy;
        await recordFreeBudgetStop(tx, {
          fundingClass: by.fundingClass,
          provider: params.provider,
        });
        return programRefusal({ admitted: false, reason, resetAt: by.resetAt });
      }
      return { ok: false, code: 'budget_reached', resetAt: bindingResetAt(snapshot, windows) };
    };

    // One hold may take only a share of the shared stop (0463), kept apart
    // from the stop's room: a turn too large for the cap is refused as too
    // large for Free, never recorded as a trip of the stop.
    const quotedCapMicrousd = holdCapFrom(snapshot);
    const quoted = chooseFreeHold({
      accountRemaining,
      ceilingMicrousd: admission.ceilingMicrousd,
      holdCapMicrousd: quotedCapMicrousd,
      requestedMicrousd,
      minimumMicrousd,
    });
    if (quoted.reservedMicrousd === null) return refused(admission, quoted, quotedCapMicrousd);

    // Before the hold is written, so a turn refused here leaves no reservation
    // and the same request can come again, and before the shared counters lock.
    if (
      admission.networkDailyMicrousd !== null &&
      params.networkId !== undefined &&
      fundingClass === 'public_free'
    ) {
      const network = await reserveFreeNetworkSpend({
        store: getKeyValueStore(),
        userId: params.userId,
        requestId: params.requestId,
        networkId: params.networkId,
        amountMicrousd: quoted.reservedMicrousd,
        capMicrousd: admission.networkDailyMicrousd,
        leaseSeconds: params.leaseSeconds,
      });
      if (!network.ok) {
        return programRefusal({
          admitted: false,
          reason: network.reason,
          resetAt: network.resetAt,
        });
      }
      networkHeld = true;
    }

    if (admission.ceilingMicrousd === null) {
      await insertFreeReservation(
        tx,
        { ...params, fundingClass, feature },
        quoted.reservedMicrousd,
      );
      return admitted(admission, quoted.reservedMicrousd, false);
    }

    const held = await reserveFreeUsage(tx, {
      userId: params.userId,
      requestId: params.requestId,
      provider: params.provider,
      model: params.model,
      feature,
      ...(params.conversationId ? { conversationId: params.conversationId } : {}),
      leaseSeconds: params.leaseSeconds,
      accountRoomMicrousd: accountRemaining,
      requestedMicrousd,
      leastMicrousd: minimumMicrousd,
    });
    if (!held.admission.admitted) {
      return (await busyRefusal(tx, held.admission.reason)) ?? programRefusal(held.admission);
    }
    if (held.reservedMicrousd === null) {
      return refused(
        held.admission,
        chooseFreeHold({
          accountRemaining,
          ceilingMicrousd: held.admission.ceilingMicrousd,
          holdCapMicrousd: held.holdCapMicrousd,
          requestedMicrousd,
          minimumMicrousd,
        }),
        held.holdCapMicrousd,
      );
    }

    // Cut by the cap alone: the turn asked for more, and the windows and the
    // stop would have held more.
    const heldAtCap =
      held.holdCapMicrousd !== null &&
      held.reservedMicrousd === held.holdCapMicrousd &&
      held.holdCapMicrousd <
        Math.min(accountRemaining, held.admission.ceilingMicrousd ?? Number.MAX_SAFE_INTEGER) &&
      (requestedMicrousd === null || requestedMicrousd > held.holdCapMicrousd);
    return admitted(held.admission, held.reservedMicrousd, heldAtCap);
  };
  const userReservation = await db.transaction(reserve).catch(async (error: unknown) => {
    await releaseNetworkHold();
    throw error;
  });
  if (!userReservation.ok) await releaseNetworkHold();

  if (
    !userReservation.ok ||
    params.eventPromoted !== true ||
    userReservation.reservation.reservedMicrousd === 0
  ) {
    return userReservation;
  }

  const eventBudget = await reserveEventSpend(userReservation.reservation.reservedMicrousd);
  if (!eventBudget) {
    await settleFreeTrialRequest({
      reservation: userReservation.reservation,
      outcome: 'failed',
      attempt: { outcome: 'failed', errorClass: FREE_BUDGET_REACHED_ERROR_CLASS },
    });
    return { ok: false, code: 'budget_reached', resetAt: null };
  }

  return { ok: true, reservation: { ...userReservation.reservation, eventBudget } };
}

/**
 * Moves part of a turn's Free-window hold onto a reservation of its own, for
 * spend that outlives the turn (a sandbox runs until its lifetime ends). A turn
 * holds the whole remaining window, so a separate reservation made during it
 * would find nothing left; the moved amount leaves the turn's hold instead.
 */
export async function transferFreeTrialHold(params: {
  parent: FreeTrialReservation;
  requestId: string;
  reservedMicrousd: number;
  leaseSeconds: number;
  provider: string;
  model: string;
  conversationId?: string;
}): Promise<FreeTrialReservation | null> {
  const amount = Math.max(1, Math.ceil(params.reservedMicrousd));
  const userId = params.parent.userId;
  const db = createClaimedUserScopedDb(getNeonDb(), { userId, organizationId: null });
  const moved = await db.transaction(async (tx): Promise<FreeTrialReservation | null> => {
    const [lockedUsage] = await tx.query<{ user_id: string }>(
      `select user_id
       from public.website_auto_economy_trial_usage
       where user_id = $1
       for update`,
      [userId],
    );
    if (!lockedUsage) return null;
    const updated = await tx.execute(
      `update public.free_daily_usage_reservations
          set reserved_microusd = reserved_microusd - $3
        where user_id = $1 and request_id = $2
          and settled_at is null and reserved_microusd >= $3`,
      [userId, params.parent.requestId, amount],
    );
    if (updated !== 1) return null;
    await insertFreeReservation(
      tx,
      {
        userId,
        requestId: params.requestId,
        leaseSeconds: params.leaseSeconds,
        provider: params.provider,
        model: params.model,
        ...(params.conversationId ? { conversationId: params.conversationId } : {}),
        // The moved amount stays on the parent's budget lines (0440 trigger).
        ...(params.parent.fundingClass ? { fundingClass: params.parent.fundingClass } : {}),
        feature: 'sandbox',
      },
      amount,
    );
    return {
      kind: 'free_trial',
      userId,
      requestId: params.requestId,
      reservedMicrousd: amount,
      ...(params.parent.fundingClass ? { fundingClass: params.parent.fundingClass } : {}),
    };
  });
  if (moved) {
    await shareFreeNetworkHold({
      store: getKeyValueStore(),
      parent: { userId, requestId: params.parent.requestId },
      child: { userId, requestId: params.requestId },
      amountMicrousd: amount,
      leaseSeconds: params.leaseSeconds,
    });
  }
  return moved;
}

async function settleUnmeteredFreeTurn(
  reservation: FreeTrialReservation,
  outcome: FreeTrialSettlementOutcome,
  attemptOutcome: GenerationAttemptOutcome | null,
  errorClass: string | null,
): Promise<boolean> {
  const db = createClaimedUserScopedDb(getNeonDb(), {
    userId: reservation.userId,
    organizationId: null,
  });
  try {
    const settled = await db.execute(
      `update public.free_daily_usage_reservations
          set actual_cost_microusd = 0,
              outcome = $3,
              settled_at = now(),
              attempt_outcome = $4,
              attempt_error_class = $5
        where user_id = $1 and request_id = $2
          and reserved_microusd = 0 and settled_at is null`,
      [reservation.userId, reservation.requestId, outcome, attemptOutcome, errorClass],
    );
    return settled === 1;
  } catch (error) {
    logger.warn(
      { error, userId: reservation.userId, requestId: reservation.requestId },
      'Free-pool turn outcome could not be recorded',
    );
    return false;
  }
}

interface FreeTrialSettlement {
  reservation: FreeTrialReservation;
  outcome: FreeTrialSettlementOutcome;
  provider?: string;
  model?: string;
  usage?: TokenUsage;
  cost?: FreeTrialCost;
  attempt?: GenerationAttempt | null;
  /** The provider or the platform failed by itself, so the day's allowance never charges the turn. */
  neverCharged?: boolean;
}

export async function settleFreeTrialRequest(params: FreeTrialSettlement): Promise<number | null> {
  try {
    return await settleFreeTurn(params);
  } finally {
    const { secondTry, userId, requestId } = params.reservation;
    if (secondTry) await endSecondTry({ userId, requestId });
  }
}

async function settleFreeTurn(params: FreeTrialSettlement): Promise<number | null> {
  const attempt = params.attempt === undefined ? { outcome: params.outcome } : params.attempt;
  const attemptOutcome = attempt?.outcome ?? null;
  const errorClass = attempt ? attemptErrorClass(attempt) : null;
  if (params.reservation.reservedMicrousd <= 0) {
    if (
      (await settleUnmeteredFreeTurn(
        params.reservation,
        params.outcome,
        attemptOutcome,
        errorClass,
      )) &&
      params.reservation.promotion
    ) {
      await settlePromotion(params.reservation, params);
    }
    return null;
  }

  const usage = params.usage ?? { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  const tokens = Math.max(0, Math.floor(usage.totalTokens));
  const cost = params.cost ?? {
    tokenMicrousd:
      params.provider && params.model
        ? LLMCostCalculator.calculateCostMicrousd(params.provider, params.model, usage)
        : 0,
    toolMicrousd: 0,
  };
  const spentMicrousd = chargeMicrousdForProviderCost(
    Math.ceil(freeTrialSpendMicrousd(params.reservation, cost)),
  );
  // The tool part of the charge (search, grounding), so the budget lines can
  // count it against the cash providers rather than the model provider.
  const toolChargedMicrousd = Math.ceil(
    freeTrialSpendMicrousd(params.reservation, { ...cost, tokenMicrousd: 0 }),
  );
  const providerAbsorbedMicrousd = params.reservation.unmetered
    ? 0
    : Math.ceil(nonNegativeMicrousd(cost.absorbedMicrousd));
  // A turn that gave nothing uses the windows once the account's day for such
  // turns is spent: at what one call of it cost, and never above its hold.
  const overDayMicrousd =
    params.outcome === 'completed' ||
    spentMicrousd > 0 ||
    (await staysUncharged({
      userId: params.reservation.userId,
      turnId: params.reservation.requestId,
      costMicrousd: providerAbsorbedMicrousd,
      allowanceMicrousd: unchargedDayMicrousd('free'),
      neverCharged: params.neverCharged === true || params.reservation.secondTry === true,
    }))
      ? 0
      : Math.min(
          Math.ceil(nonNegativeMicrousd(cost.oneCallMicrousd)) || providerAbsorbedMicrousd,
          providerAbsorbedMicrousd,
          Math.floor(params.reservation.reservedMicrousd),
        );
  const chargedMicrousd = spentMicrousd + overDayMicrousd;
  const absorbedMicrousd = providerAbsorbedMicrousd - overDayMicrousd;
  // Settlement is reached from stream teardown and from a durable workflow
  // step, neither of which carries the request's connection, so the scope is
  // derived from the reservation's own owner rather than left unbound.
  const db = createClaimedUserScopedDb(getNeonDb(), {
    userId: params.reservation.userId,
    organizationId: null,
  });

  // Null unless THIS call is the one that settled the row. A turn settled by an
  // earlier caller must not refund the global ceiling a second time.
  let settledCostMicrousd: number | null = null;
  let settledFundingClass: FreeFundingClass | null = null;

  try {
    await db.transaction(async (tx) => {
      // The usage row first, as admission and the sandbox transfer take it: the
      // same request sent again while it settles would otherwise deadlock here.
      await tx.query(
        `select user_id
         from public.website_auto_economy_trial_usage
         where user_id = $1
         for update`,
        [params.reservation.userId],
      );
      const [reservation] = await tx.query<FreeTrialReservationRow>(
        `select window_started_at, reserved_microusd, settled_at, funding_class
         from public.free_daily_usage_reservations
         where user_id = $1 and request_id = $2
         for update`,
        [params.reservation.userId, params.reservation.requestId],
      );
      if (!reservation || reservation.settled_at) return;

      const costMicrousd = Math.min(
        toNonNegativeInteger(reservation.reserved_microusd),
        chargedMicrousd,
      );

      await tx.execute(
        `update public.website_auto_economy_trial_usage
         set period_tokens_used = period_tokens_used + $2,
             prompt_count = prompt_count + 1,
             last_prompt_at = now()
         where user_id = $1`,
        [params.reservation.userId, tokens],
      );

      const metadata = JSON.stringify({
        requestId: params.reservation.requestId,
        outcome: params.outcome,
        ...(params.provider ? { provider: params.provider } : {}),
        ...(params.model ? { model: params.model } : {}),
        recordedTokens: tokens,
      });
      await tx.execute(
        `with settled as (
           update public.free_daily_usage_reservations
           set actual_cost_microusd = $3,
               tool_cost_microusd = least($3::bigint, $8::bigint),
               absorbed_cost_microusd = $9::bigint,
               outcome = $4,
               settled_at = now(),
               attempt_outcome = $6,
               attempt_error_class = $7
           where user_id = $1 and request_id = $2 and settled_at is null
           returning 1
         )
         insert into public.usage_events (user_id, event_type, quantity, metadata)
         select $1, 'website_auto_economy_trial_usage_settled', $3, $5::jsonb
         from settled
         on conflict do nothing`,
        [
          params.reservation.userId,
          params.reservation.requestId,
          costMicrousd,
          params.outcome,
          metadata,
          attemptOutcome,
          errorClass,
          toolChargedMicrousd,
          absorbedMicrousd,
        ],
      );
      settledCostMicrousd = costMicrousd;
      settledFundingClass = isFreeFundingClass(reservation.funding_class)
        ? reservation.funding_class
        : null;
    });
  } catch (error) {
    logger.warn(
      {
        error,
        userId: params.reservation.userId,
        requestId: params.reservation.requestId,
      },
      'Free-tier usage settlement failed',
    );
  }

  // Hand the unspent remainder back to the global event ceiling. Reservations
  // are sized from the user's whole remaining window, so nearly all of each one
  // is returned; without this the event would stop at a fraction of its budget.
  // A settlement that threw leaves the reservation standing, which overstates
  // spend and ends the event early: the safe direction to be wrong.
  if (params.reservation.eventBudget && settledCostMicrousd !== null) {
    await settleEventSpend(params.reservation.eventBudget, settledCostMicrousd);
  }
  if (params.reservation.promotion && settledCostMicrousd !== null) {
    await settlePromotion(params.reservation, params);
  }
  if (settledCostMicrousd !== null) {
    await settleFreeNetworkSpend({
      store: getKeyValueStore(),
      userId: params.reservation.userId,
      requestId: params.reservation.requestId,
      usedMicrousd: settledCostMicrousd + absorbedMicrousd,
    });
  }
  if (settledCostMicrousd !== null && params.usage && params.provider) {
    await recordFreeTurnProviderCost({
      reservation: params.reservation,
      fundingClass: settledFundingClass,
      provider: params.provider,
      model: params.model ?? null,
      usage: params.usage,
      tokenMicrousd: params.reservation.unmetered
        ? 0
        : nonNegativeMicrousd(cost.tokenMicrousd) + providerAbsorbedMicrousd,
      outcome: params.outcome,
    });
  }
  return settledCostMicrousd;
}

/**
 * The cost-of-goods row for a Free model call, which had none: Free settles
 * on its own table, so Free chat cost never reached provider_cost_events. Only
 * the model tokens go here; search and sandbox calls write their own rows.
 * Free pays nothing, so the customer charge is zero.
 */
async function recordFreeTurnProviderCost(input: {
  reservation: FreeTrialReservation;
  fundingClass: FreeFundingClass | null;
  provider: string;
  model: string | null;
  usage: TokenUsage;
  tokenMicrousd: number;
  outcome: FreeTrialSettlementOutcome;
}): Promise<void> {
  const tokenMicrousd = Math.max(0, Math.ceil(input.tokenMicrousd));
  await recordSettledProviderCost({
    userId: input.reservation.userId,
    organizationId: null,
    provider: input.provider,
    model: input.model,
    actualCostCents: ledgerCentsFromMicrousd(tokenMicrousd),
    providerEstimatedCostMicrousd: tokenMicrousd,
    customerCanonicalMicrousd: 0,
    billedCents: 0,
    fundingClass: input.fundingClass,
    sourceRef: `free_trial:${input.reservation.userId}:${input.reservation.requestId}`,
    taskOutcome: TASK_OUTCOMES[input.outcome],
    taskRef: input.reservation.requestId,
    surface: input.reservation.surface ?? null,
    ...(input.reservation.conversationId ? { sessionId: input.reservation.conversationId } : {}),
    usage: { ...input.usage, operation: 'chat' },
  });
}

async function settlePromotion(
  reservation: FreeTrialReservation,
  params: {
    provider?: string;
    model?: string;
    usage?: TokenUsage;
    cost?: FreeTrialCost;
  },
): Promise<void> {
  if (!reservation.promotion) return;
  const toolMicrousd =
    params.cost?.serverToolMicrousd === undefined
      ? nonNegativeMicrousd(params.cost?.toolMicrousd)
      : nonNegativeMicrousd(params.cost.serverToolMicrousd);
  await settleFreeModelPromotionTurn(
    reservation.promotion,
    freeModelPromotionSpendMicrousd({
      ...(params.provider ? { provider: params.provider } : {}),
      ...(params.model ? { model: params.model } : {}),
      ...(params.usage ? { usage: params.usage } : {}),
      reportedMicrousd: nonNegativeMicrousd(params.cost?.tokenMicrousd) + toolMicrousd,
      toolMicrousd,
    }),
  );
}

export async function releaseExpiredFreeTrialReservations(
  db: DatabaseAdapter,
  limit: number,
): Promise<{ released: number; absorbedMicrousd: number }> {
  const rows = await db.transaction(async (tx) => {
    const released = await tx.query<{
      user_id: string;
      request_id: string;
      reserved_microusd: number | string;
      provider: string | null;
      model: string | null;
      funding_class: string | null;
      conversation_id: string | null;
    }>(
      `with expired as (
         select id
           from public.free_daily_usage_reservations
          where settled_at is null
            and (lease_expires_at is null or lease_expires_at <= now())
          order by created_at
          limit $1
          for update skip locked
       )
       update public.free_daily_usage_reservations reservation
          set actual_cost_microusd = 0,
              outcome = 'failed',
              settled_at = now()
         from expired
        where reservation.id = expired.id
          and reservation.settled_at is null
       returning reservation.user_id, reservation.request_id, reservation.reserved_microusd,
                 reservation.provider, reservation.model, reservation.funding_class,
                 reservation.conversation_id`,
      [limit],
    );
    const metered = released.filter((row) => toNonNegativeInteger(row.reserved_microusd) > 0);
    if (metered.length > 0) {
      await tx.execute(
        `insert into public.usage_events (user_id, event_type, quantity, metadata)
         select released.user_id, 'website_auto_economy_trial_usage_settled', 0,
                jsonb_build_object('requestId', released.request_id, 'outcome', 'failed',
                                   'recordedTokens', 0, 'leaseExpired', true)
           from unnest($1::text[], $2::text[]) as released(user_id, request_id)
         on conflict do nothing`,
        [metered.map((row) => row.user_id), metered.map((row) => row.request_id)],
      );
    }
    return released;
  });

  let absorbedMicrousd = 0;
  for (const row of rows) {
    const reservedMicrousd = toNonNegativeInteger(row.reserved_microusd);
    if (reservedMicrousd === 0) continue;
    absorbedMicrousd += reservedMicrousd;
    await recordSettledProviderCost({
      userId: row.user_id,
      organizationId: null,
      provider: row.provider ?? 'unknown',
      model: row.model,
      actualCostCents: ledgerCentsFromMicrousd(reservedMicrousd),
      providerEstimatedCostMicrousd: reservedMicrousd,
      fundingClass: isFreeFundingClass(row.funding_class) ? row.funding_class : null,
      sourceRef: `free_trial_lease_expired:${row.user_id}:${row.request_id}`,
      taskOutcome: 'undelivered',
      taskRef: row.request_id,
      ...(row.conversation_id ? { sessionId: row.conversation_id } : {}),
      usage: { type: 'free_trial_lease_expired', reservedMicrousd },
      db,
    });
  }
  // An abandoned turn costs its network what it cost the shared line: nothing.
  await recoverFreeNetworkHolds({
    store: getKeyValueStore(),
    limit,
    readBookings: (requests) => readFreeBookings(db, requests),
  });
  return { released: rows.length, absorbedMicrousd };
}

/** What each request's reservation was booked at, in the amounts the Free budget lines count. */
async function readFreeBookings(
  db: DatabaseAdapter,
  requests: readonly FreeNetworkRequest[],
): Promise<FreeNetworkBooking[]> {
  const rows = await db.query<{
    user_id: string;
    request_id: string;
    booked_microusd: number | string | null;
  }>(
    `select reservation.user_id, reservation.request_id,
            case when reservation.settled_at is not null
                 then coalesce(reservation.actual_cost_microusd, 0)
                      + coalesce(reservation.absorbed_cost_microusd, 0)
            end as booked_microusd
       from unnest($1::text[], $2::text[]) as due(user_id, request_id)
       join public.free_daily_usage_reservations reservation
         on reservation.user_id = due.user_id and reservation.request_id = due.request_id`,
    [requests.map((request) => request.userId), requests.map((request) => request.requestId)],
  );
  return rows.map((row) => ({
    userId: row.user_id,
    requestId: row.request_id,
    bookedMicrousd: row.booked_microusd === null ? null : toNonNegativeInteger(row.booked_microusd),
  }));
}

function getRollingResetAt(halfUsedAt: string | Date | null, windowHours: number): string | null {
  return rollingResetAt(toIsoTimestamp(halfUsedAt), windowHours);
}

function nonNegativeMicrousd(value: number | undefined): number {
  return Number.isFinite(value) ? Math.max(0, value ?? 0) : 0;
}

function toNonNegativeInteger(value: number | string): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.floor(parsed));
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

function isImageInputPart(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return record['type'] === 'image_url' && Boolean(record['image_url']);
}

function containsImageInput(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsImageInput);
  if (!value || typeof value !== 'object') return false;
  if (isImageInputPart(value)) return true;
  return Object.values(value as Record<string, unknown>).some(containsImageInput);
}

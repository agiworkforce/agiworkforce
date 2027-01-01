import 'server-only';

import { createHash } from 'node:crypto';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  getPlanFeatureCountLimits,
  normalizeBillingPlanTier,
  planCountWindowStart,
  type RateCardFeature,
} from '@agiworkforce/types';

import {
  findPlanCountRefusal,
  type PlanCountRefusalDetail,
} from '@/lib/billing/plan-feature-count';
import type { UsageAttribution } from '@/lib/billing/usage-attribution';
import { logger } from '@/lib/logger';
import type { SearchAllowance } from './search-allowance';
import {
  countUserFeatureUnitsSince,
  managedUsageCostSourceRef,
  recordSettledProviderCost,
} from '@/lib/services/cogs-ledger-service';
import { CreditService, ledgerCentsFromMicrousd } from '@/lib/services/credit-service';
import { isFreePlanTier } from '@/lib/services/free-trial-service';
import { isManagedUsageIdempotencyKey } from '@/lib/services/managed-usage-key-format';
import { SEARCH_QUOTA_FEATURE } from '@/lib/services/usage-aggregation';
import {
  finalizeManagedUsageRequest,
  fingerprintManagedUsageRequest,
  ManagedUsageRequestError,
  estimateMicrousdOf,
  markManagedUsageProviderStarted,
  reserveManagedUsageRequest,
  type ManagedUsageRequestReservation,
} from '@/lib/services/managed-usage-request-service';

export const SEARCH_RATE_CARD_FEATURES = [
  'web_search_perplexity',
  'web_search_perplexity_fast',
  'web_search_grounding',
] as const satisfies readonly RateCardFeature[];

const SEARCH_COST_OPERATION = 'tool';

/**
 * Surfaces where nobody is watching the turn and search is not an included
 * courtesy: a developer credential, a scheduled run, an AGI Work run, or a
 * deep research run, each of which can issue search calls without a person
 * deciding to.
 */
export type SearchCallerKind = 'interactive' | 'automated';

const AUTOMATED_SURFACES = new Set(['api', 'cli', 'vscode']);

export function resolveSearchCallerKind(input: {
  surface?: string | null;
  agiWork?: boolean;
  research?: boolean;
  scheduled?: boolean;
}): SearchCallerKind {
  if (input.agiWork === true || input.research === true || input.scheduled === true) {
    return 'automated';
  }
  return AUTOMATED_SURFACES.has((input.surface ?? '').toLowerCase()) ? 'automated' : 'interactive';
}

export type SearchBudgetDecision =
  | { outcome: 'free_windows' }
  | { outcome: 'charge' }
  | { outcome: 'blocked'; reason: 'plan_bound'; refusal: PlanCountRefusalDetail }
  | { outcome: 'blocked'; reason: 'count_unavailable' | 'insufficient_credits' };

export interface SearchBudgetInput {
  userId: string;
  planTier: string | null | undefined;
  callerKind: SearchCallerKind;
  /**
   * A Deep Research run's own searches. The run is counted as a run, so its
   * searches are charged but not refused by the plan's search count; they still
   * appear in that count, because every search call is recorded the same way.
   */
  research?: boolean;
  db?: DatabaseAdapter;
  now?: Date;
}

const DAYS_PER_WINDOW = { day: 1, week: 7, month: 30 } as const;

/**
 * Search is bought per call and never resold, so every plan counts it per
 * user over fixed UTC windows (the catalog's dailyWebSearches and
 * weeklyWebSearches), on top of the credits each call spends. These are not
 * per-turn caps: those in `web-search-tool.ts` bound one answer's token cost.
 */
async function readSearchCountRefusal(
  input: Pick<SearchBudgetInput, 'userId' | 'planTier' | 'db' | 'now'>,
): Promise<PlanCountRefusalDetail | null | 'unreadable'> {
  try {
    return await findPlanCountRefusal({
      plan: input.planTier,
      feature: 'web_search',
      ...(input.now ? { now: input.now } : {}),
      countSince: (since) =>
        countUserFeatureUnitsSince(input.userId, SEARCH_RATE_CARD_FEATURES, since, input.db),
    });
  } catch (error) {
    logger.error(
      { event: 'search_budget_count_unreadable', error, userId: input.userId },
      '[web-search] search call count could not be read',
    );
    return 'unreadable';
  }
}

export async function readSearchAllowance(
  input: Pick<SearchBudgetInput, 'userId' | 'planTier' | 'db' | 'now'>,
): Promise<SearchAllowance> {
  if (!isFreePlanTier(input.planTier)) return { status: 'paid' };
  const now = input.now ?? new Date();
  const [shortest] = getPlanFeatureCountLimits(input.planTier, 'web_search');
  const refusal = await readSearchCountRefusal({ ...input, now });
  if (refusal === 'unreadable' || !shortest) {
    return {
      status: 'unknown',
      limit: shortest?.limit ?? 0,
      windowDays: DAYS_PER_WINDOW[shortest?.window ?? 'day'],
    };
  }
  if (refusal) {
    return {
      status: 'exhausted',
      used: refusal.used,
      limit: refusal.limit,
      windowDays: DAYS_PER_WINDOW[refusal.window],
      resetsAt: refusal.resetsAt,
    };
  }
  const used = await countUserFeatureUnitsSince(
    input.userId,
    SEARCH_RATE_CARD_FEATURES,
    planCountWindowStart(shortest.window, now),
    input.db,
  ).catch(() => null);
  if (used === null || !Number.isFinite(used)) {
    return {
      status: 'unknown',
      limit: shortest.limit,
      windowDays: DAYS_PER_WINDOW[shortest.window],
    };
  }
  return {
    status: 'available',
    used,
    limit: shortest.limit,
    windowDays: DAYS_PER_WINDOW[shortest.window],
  };
}

/**
 * Who pays for a search call, without asking whether the plan's count has
 * room: paid plans and automated callers charge managed credits, and an
 * interactive Free call is held against the Free usage windows. Grounding is
 * priced after the model already ran it, so it is settled on this alone.
 */
export function searchPaymentRoute(
  input: Pick<SearchBudgetInput, 'planTier' | 'callerKind'>,
): 'charge' | 'free_windows' {
  return input.callerKind === 'automated' || !isFreePlanTier(input.planTier)
    ? 'charge'
    : 'free_windows';
}

/**
 * How this search call is paid for, or that it is refused, before it runs.
 * Every plan's search count is checked first (a Deep Research run's searches
 * excepted), and a count that cannot be read refuses the call; then the call
 * is charged or held against the Free usage windows by `searchPaymentRoute`.
 */
export async function resolveSearchBudget(input: SearchBudgetInput): Promise<SearchBudgetDecision> {
  if (input.research !== true) {
    const refusal = await readSearchCountRefusal(input);
    if (refusal === 'unreadable') return { outcome: 'blocked', reason: 'count_unavailable' };
    if (refusal) return { outcome: 'blocked', reason: 'plan_bound', refusal };
  }
  return { outcome: searchPaymentRoute(input) };
}

/** Why a search admission was refused, in the terms the model may repeat to the user. */
export type SearchRefusalCause = 'credits' | 'limit' | 'unavailable';

const CREDIT_REFUSAL_CODES: ReadonlySet<string> = new Set(['insufficient_credits']);

/**
 * Only a refusal the ledger made for want of credits is a credit refusal; a
 * rolling window or workspace cap is a limit, and anything else (a replayed or
 * conflicting key, billing that could not be reached) says nothing about the
 * account at all.
 */
export function classifySearchRefusal(error: unknown): SearchRefusalCause {
  if (!(error instanceof ManagedUsageRequestError)) return 'unavailable';
  if (CREDIT_REFUSAL_CODES.has(error.code)) return 'credits';
  if (error.status === 402 || error.status === 429) return 'limit';
  return 'unavailable';
}

export interface SearchCharge {
  idempotencyKey: string;
  chargeMicrousd: number;
  provider: string;
  feature: RateCardFeature;
}

export type SearchAdmission =
  | { kind: 'included' }
  | { kind: 'reserved'; charge: SearchCharge; requestHash: string; leaseToken: string }
  | { kind: 'deferred'; charge: SearchCharge };

export const INCLUDED_SEARCH_ADMISSION: SearchAdmission = { kind: 'included' };

export type SearchChargeReservationOutcome =
  | { outcome: 'admitted'; admission: SearchAdmission }
  | { outcome: 'refused'; error: ManagedUsageRequestError };

/**
 * Provider-native grounding settles once at the end of a turn rather than per
 * tool call, so it needs its own key space; without one it would collide with
 * the turn's first `web_search` call and one of the two would go uncharged.
 */
export type SearchChargeScope = 'tool' | 'grounding' | 'places' | 'images';

const SEARCH_KEY_DIGEST_CHARS = 48;

export function searchChargeIdempotencyKey(
  requestId: string,
  callRef: number | string,
  scope: SearchChargeScope = 'tool',
): string {
  const key =
    scope === 'tool' ? `search:${requestId}:${callRef}` : `search:${requestId}:${scope}:${callRef}`;
  if (isManagedUsageIdempotencyKey(key)) return key;
  const digest = createHash('sha256').update(key).digest('hex').slice(0, SEARCH_KEY_DIGEST_CHARS);
  return `search.${digest}`;
}

/**
 * Grounding is priced after the model already ran it, so a hold that cannot be
 * placed queues the charge; every other scope is held before the call runs and
 * is refused instead.
 */
function callRunsBeforeHold(scope: SearchChargeScope): boolean {
  return scope === 'grounding';
}

export interface SearchReservationInput {
  userId: string;
  organizationId?: string | null;
  planTier: string | null | undefined;
  requestId: string;
  callRef: number | string;
  feature: RateCardFeature;
  /** Who sells the call. The rate card names the price, not the seller. */
  provider: string;
  chargeMicrousd: number;
  scope?: SearchChargeScope;
  attribution?: UsageAttribution;
  /** Part of a run its plan admitted to finish, such as research. */
  continuesAdmittedRun?: boolean;
  db: DatabaseAdapter;
}

/**
 * One search call is bought per lease, and the whole exchange is short.
 */
const SEARCH_LEASE_SECONDS = 300;

export async function reserveSearchCharge(
  input: SearchReservationInput,
): Promise<SearchChargeReservationOutcome> {
  const chargeMicrousd = Math.round(input.chargeMicrousd);
  if (chargeMicrousd <= 0) return { outcome: 'admitted', admission: INCLUDED_SEARCH_ADMISSION };

  const scope = input.scope ?? 'tool';
  const charge: SearchCharge = {
    idempotencyKey: searchChargeIdempotencyKey(input.requestId, input.callRef, scope),
    chargeMicrousd,
    provider: input.provider,
    feature: input.feature,
  };
  try {
    const reservation = await reserveManagedUsageRequest({
      db: input.db,
      userId: input.userId,
      organizationId: input.organizationId ?? null,
      idempotencyKey: charge.idempotencyKey,
      requestHash: fingerprintManagedUsageRequest({
        feature: input.feature,
        scope,
        callRef: input.callRef,
      }),
      provider: input.provider,
      model: input.feature,
      estimatedCostMicrousd: chargeMicrousd,
      leaseSeconds: SEARCH_LEASE_SECONDS,
      planTier: normalizeBillingPlanTier(input.planTier),
      isFlagship: false,
      quotaFeature: SEARCH_QUOTA_FEATURE,
      parentIdempotencyKey: input.requestId,
      ...(input.continuesAdmittedRun ? { continuesAdmittedRun: true } : {}),
      ...(input.attribution ? { attribution: input.attribution } : {}),
    });
    return {
      outcome: 'admitted',
      admission: {
        kind: 'reserved',
        charge: {
          ...charge,
          idempotencyKey: reservation.idempotencyKey,
          chargeMicrousd: estimateMicrousdOf(reservation),
        },
        requestHash: reservation.requestHash,
        leaseToken: reservation.leaseToken,
      },
    };
  } catch (error) {
    const managed = error instanceof ManagedUsageRequestError ? error : null;
    if (managed && (managed.status === 402 || managed.status === 429)) {
      logger.warn(
        {
          event: 'search_charge_refused',
          userId: input.userId,
          code: managed.code,
          feature: input.feature,
        },
        '[web-search] search reservation refused; the call will not run',
      );
      return { outcome: 'refused', error: managed };
    }
    if (!callRunsBeforeHold(scope)) {
      logger.error(
        {
          event: 'search_charge_unheld',
          error,
          userId: input.userId,
          code: managed?.code ?? null,
          feature: input.feature,
          chargeMicrousd,
        },
        '[web-search] search charge could not be held; the call will not run',
      );
      return {
        outcome: 'refused',
        error:
          managed ??
          new ManagedUsageRequestError(
            'Search billing is unavailable right now.',
            503,
            'search_billing_unavailable',
          ),
      };
    }
    logger.error(
      {
        event: 'search_charge_deferred',
        error,
        userId: input.userId,
        code: managed?.code ?? null,
        feature: input.feature,
        chargeMicrousd,
      },
      '[web-search] grounding charge could not be held; its charge is queued',
    );
    return { outcome: 'admitted', admission: { kind: 'deferred', charge } };
  }
}

export interface SearchCallSettlement {
  userId: string;
  organizationId?: string | null;
  admission: SearchAdmission;
  feature: RateCardFeature;
  provider: string;
  model?: string | null;
  tool: string;
  calls: number;
  providerCostMicrousd: number;
  charged: boolean;
  delivered: boolean;
  /** The turn was stopped by then: the call is charged, and recorded as stopped rather than delivered. */
  stopped?: boolean;
  costRef: string;
  taskRef: string;
  surface?: string | null;
  attribution?: UsageAttribution;
  db: DatabaseAdapter;
}

function searchUsage(input: SearchCallSettlement): Record<string, unknown> {
  return {
    operation: SEARCH_COST_OPERATION,
    tool: input.tool,
    requests: input.calls,
    feature: input.feature,
    ...(input.surface ? { surface: input.surface } : {}),
  };
}

async function recordSearchCost(
  input: SearchCallSettlement,
  row: { chargeMicrousd: number; sourceRef: string },
): Promise<void> {
  await recordSettledProviderCost({
    userId: input.userId,
    organizationId: input.organizationId ?? null,
    provider: input.provider,
    model: input.model ?? null,
    actualCostCents: ledgerCentsFromMicrousd(input.providerCostMicrousd),
    providerEstimatedCostMicrousd: input.providerCostMicrousd,
    customerCanonicalMicrousd: row.chargeMicrousd,
    sourceRef: row.sourceRef,
    taskOutcome: input.delivered
      ? input.stopped === true
        ? 'stopped'
        : 'delivered'
      : 'undelivered',
    taskRef: input.taskRef,
    feature: input.feature,
    surface: input.surface ?? null,
    ...(input.attribution ?? {}),
    usage: searchUsage(input),
  });
}

async function finalizeSearchHold(
  input: SearchCallSettlement,
  admission: Extract<SearchAdmission, { kind: 'reserved' }>,
  chargeMicrousd: number,
): Promise<void> {
  const reservation: ManagedUsageRequestReservation = {
    db: input.db,
    userId: input.userId,
    idempotencyKey: admission.charge.idempotencyKey,
    requestHash: admission.requestHash,
    leaseToken: admission.leaseToken,
    estimatedCostMicrousd: admission.charge.chargeMicrousd,
    estimatedCostCents: ledgerCentsFromMicrousd(admission.charge.chargeMicrousd),
    quotaFeature: SEARCH_QUOTA_FEATURE,
    provider: admission.charge.provider,
    model: admission.charge.feature,
    ...(input.attribution ? { attribution: input.attribution } : {}),
  };
  try {
    if (chargeMicrousd > 0) await markManagedUsageProviderStarted(reservation);
    await finalizeManagedUsageRequest({
      ...reservation,
      outcome: chargeMicrousd > 0 ? 'completed' : 'failed',
      actualCostMicrousd: chargeMicrousd,
      providerCostMicrousd: input.providerCostMicrousd,
      usage: searchUsage(input),
    });
  } catch (error) {
    logger.error(
      {
        event: 'search_charge_unsettled',
        error,
        userId: input.userId,
        feature: input.feature,
        chargeMicrousd,
      },
      '[web-search] search charge could not be settled; the lease recovery sweep releases the hold',
    );
  }
}

async function queueDeferredSearchCharge(
  input: SearchCallSettlement,
  charge: SearchCharge,
): Promise<void> {
  try {
    await CreditService.settleCreditsDurably(
      {
        userId: input.userId,
        amountMicrousd: charge.chargeMicrousd,
        description: 'Search charge settled after its hold could not be placed',
        metadata: {
          quotaFeature: SEARCH_QUOTA_FEATURE,
          feature: charge.feature,
          provider: charge.provider,
          idempotency_key: charge.idempotencyKey,
        },
        idempotencyKey: CreditService.generateIdempotencyKey(
          input.userId,
          'reconciliation',
          `${charge.idempotencyKey}:deferred`,
        ),
      },
      input.db,
    );
  } catch (error) {
    logger.error(
      {
        event: 'search_charge_unqueued',
        error,
        userId: input.userId,
        feature: charge.feature,
        chargeMicrousd: charge.chargeMicrousd,
      },
      '[web-search] deferred search charge could not be queued; this call is unbilled',
    );
  }
}

export async function settleSearchCall(input: SearchCallSettlement): Promise<void> {
  const admission = input.admission;
  const chargeMicrousd =
    input.charged && admission.kind !== 'included' ? admission.charge.chargeMicrousd : 0;

  if (input.providerCostMicrousd > 0 || chargeMicrousd > 0) {
    await recordSearchCost(input, {
      chargeMicrousd,
      sourceRef:
        admission.kind === 'reserved' && chargeMicrousd > 0
          ? managedUsageCostSourceRef({
              userId: input.userId,
              idempotencyKey: admission.charge.idempotencyKey,
              requestHash: admission.requestHash,
            })
          : input.costRef,
    });
  }

  if (admission.kind === 'reserved') {
    await finalizeSearchHold(input, admission, chargeMicrousd);
  } else if (admission.kind === 'deferred' && chargeMicrousd > 0) {
    await queueDeferredSearchCharge(input, admission.charge);
  }
}

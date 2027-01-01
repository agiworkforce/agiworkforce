import 'server-only';

import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { FreeUsageRefusalReason } from '@/lib/early-access/free-usage-program';
import {
  USAGE_CREDITS_SPENT_CODE,
  BILLING_PERIOD_NOT_RENEWED_CODE,
  classifyManagedQuotaErrorCode,
  formatUsageResetIn,
  getNextUpgradeTier,
  isContractPricedPlan,
  isFreeOfChargePlanTier,
  isSelfServePaidPlanTier,
  MODEL_EXCEEDS_REMAINING_USAGE_CODE,
  requireBillingPlanTier,
} from '@agiworkforce/types';
import {
  getArtifactRuntimeUsageLimits,
  getPlanFlagshipWeeklyUsageCapMicrousd,
  getPlanSessionUsageCapMicrousd,
  getPlanWeeklyUsageCapMicrousd,
  type VersionedPlanTier,
} from '@/lib/server/managed-usage-policy';
import {
  legitimateDailySpendMicrousd,
  withPlanBreakerAllowance,
} from '@/lib/server/plan-spend-breaker';
import { withDeveloperKey } from '@/lib/server/developer-key-admission';
import { withSeatAllowances } from '@/lib/server/seat-allowance-admission';
import { SubscriptionService } from '@/lib/services/subscription-service';
import { logger } from '@/lib/logger';
import { LOCK_CONFLICT_CODES, lockConflictPause } from '@/lib/server/lock-conflict-retry';
import {
  recordSettledProviderCost,
  supersedeRecoveryCostEstimates,
} from '@/lib/services/cogs-ledger-service';
import { normalizeUsageAttribution, type UsageAttribution } from '@/lib/billing/usage-attribution';
import {
  CreditService,
  ledgerCentsFromMicrousd,
  microusdFromLedgerCents,
  type CreditSettlementResult,
} from '@/lib/services/credit-service';
import { BLOCK_APPEAL_PATH, recordAuditEvent } from '@/lib/security-audit';
import { resolveEnterpriseFundingOrganizationId } from '@/lib/services/enterprise-funding-organization';
import { maybeTriggerAutoReload } from '@/lib/services/auto-reload-service';
import {
  CREDIT_CALL_ALIVE_SECONDS,
  creditCallServer,
  endCreditCall,
} from '@/lib/services/credit-call-life';
import { getRollingUsage } from '@/lib/server/rolling-usage';
import { getSpendableCredits } from '@/lib/server/spendable-credits';
import { upgradeOfferOpenFor } from '@/lib/server/billing-waitlist-access';
import {
  ROLLING_SESSION_WINDOW_HOURS,
  ROLLING_WEEKLY_WINDOW_HOURS,
  rollingResetAt,
  toIsoTimestamp,
} from '@/lib/server/capability-limit-resets';
import {
  resolvePlanLimitAlternativeModel,
  type PlanLimitAlternativeKind,
} from '@/lib/server/plan-limit-alternative';
import { currentScheduleRun } from '@/lib/schedules/schedule-run-scope';
import { endSecondTry, staysUncharged, unchargedDayMicrousd } from '@/lib/services/uncharged-day';
import { attemptErrorClass, type GenerationAttempt } from '@/lib/services/generation-attempt';
import {
  resolvePromotionalCaps,
  type LimitCaps,
} from '@/lib/services/usage-limit-promotion-service';
import { readManagedUsageAttempts } from '@/lib/services/managed-usage-attempts';
import {
  isManagedUsageIdempotencyKey,
  managedUsageAttemptKeys,
} from '@/lib/services/managed-usage-key-format';

export const MANAGED_CHAT_CONTRACT_VERSION = '2026-07-15' as const;

export const TOP_UP_HREF = '/settings/billing';
export const UPGRADE_HREF = '/pricing';
export const USAGE_HREF = '/settings/usage';

export const PROJECT_SPEND_HELD_CODE = 'project_spend_limit_held';

const PROVIDER_OPERATION_KEY_PATTERN = /^provider:[1-9]\d{0,8}$/;

export interface ManagedUsageLimitContext {
  resetsAt: string | null;
  alternativeModel: string | null;
}

/**
 * What the ledger knew about the account's usage credits when it refused:
 * `spent` when they are on and do not cover the message, `switched_off` when
 * it holds credits it has not turned on. `selfServe` is false for a plan whose
 * billing someone else manages, which can neither buy nor switch them itself.
 */
export interface UsageCreditsRefusalState {
  state: 'spent' | 'switched_off';
  selfServe: boolean;
}

export class ManagedUsageRequestError extends Error {
  limitContext: ManagedUsageLimitContext | null = null;
  usageCredits: UsageCreditsRefusalState | null = null;
  /**
   * Why the Free program refused, sent as `free_reason`: the code alone cannot
   * tell a spent personal allowance from shared Free capacity being used up.
   */
  freeReason: FreeUsageRefusalReason | null = null;
  /** Set when the refusal is a wait of seconds, not a limit: when to try again, sent as `retry_at`. */
  retryAt: string | null = null;

  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly contractVersion: string = MANAGED_CHAT_CONTRACT_VERSION,
  ) {
    super(message);
    this.name = 'ManagedUsageRequestError';
  }
}

/** How many chat turns an account that lives on credits, with no plan, may run at once. */
export const CREDIT_CALLS_AT_ONCE = 2;

/**
 * Bought credits were to pay and the balance does not cover it. Before a turn
 * starts nothing was spent; between two steps the finished ones are paid and kept.
 */
export function usageCreditsSpentError(
  when: 'before_start' | 'mid_turn',
): ManagedUsageRequestError {
  return new ManagedUsageRequestError(
    when === 'before_start'
      ? 'Your credits do not cover this message, so nothing was sent or charged. Buy more credits, or pick a model your plan includes.'
      : 'Your credits ran out, so this stopped here. What was finished is kept. Buy more credits to go on.',
    402,
    USAGE_CREDITS_SPENT_CODE,
  );
}

export interface ManagedQuotaRecovery {
  action: 'top_up' | 'upgrade' | 'view_usage' | 'contact_support' | 'manage_billing';
  href: string;
}

export function resolveManagedQuotaRecovery(input: {
  code: string | null | undefined;
  planTier: string | null | undefined;
  billedByStripe: boolean;
}): ManagedQuotaRecovery | null {
  const block = classifyManagedQuotaErrorCode(input.code);
  if (!block) return null;
  if (input.code?.trim().toLowerCase() === BILLING_PERIOD_NOT_RENEWED_CODE) {
    return input.billedByStripe
      ? { action: 'manage_billing', href: TOP_UP_HREF }
      : { action: 'contact_support', href: BLOCK_APPEAL_PATH };
  }
  if (input.code?.trim().toLowerCase() === USAGE_CREDITS_SPENT_CODE) {
    return { action: 'top_up', href: TOP_UP_HREF };
  }
  const planTier = requireBillingPlanTier(input.planTier);
  if (block.clearedByCredits && input.billedByStripe && isSelfServePaidPlanTier(planTier)) {
    return { action: 'top_up', href: TOP_UP_HREF };
  }
  if (isContractPricedPlan(planTier)) {
    return { action: 'contact_support', href: BLOCK_APPEAL_PATH };
  }
  if (block.showUpgradeCta && getNextUpgradeTier(input.planTier) !== null) {
    return { action: 'upgrade', href: UPGRADE_HREF };
  }
  return { action: 'view_usage', href: USAGE_HREF };
}

export interface PlanUsageRefusalSubject {
  planTier: string | null | undefined;
  billedByStripe: boolean;
  /**
   * Holds a seat an organization pays for. The seat's subscription carries the
   * owner's Stripe id, so `billedByStripe` alone would offer the member a
   * purchase only the organization can make.
   */
  seatHolder: boolean;
  /** Whether paid upgrades are open to this account (`upgradeOfferOpenFor`, the gate checkout applies). */
  upgradesOpen: boolean;
}

export interface ModelExceedsRemainingUsageInput extends PlanUsageRefusalSubject {
  modelLabel: string;
  alternativeLabel: string;
}

function listChoices(choices: readonly string[]): string {
  if (choices.length <= 1) return choices[0] ?? '';
  if (choices.length === 2) return `${choices[0]} or ${choices[1]}`;
  return `${choices.slice(0, -1).join(', ')}, or ${choices.at(-1)}`;
}

function sentence(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

const PERIOD_USED_UP = 'Plan usage is used up.';
const WAIT_FOR_RESET = 'wait for the reset';
const ORGANIZATION_MANAGED_CHOICE = 'ask whoever manages your plan';
const ADD_CREDITS_CHOICE = 'add usage credits';
const TURN_ON_CREDITS_CHOICE = 'turn on credits';

/**
 * What each plan-usage refusal opens with; its choices follow in one sentence.
 * Kept short so the refusal and the reset time a client shows beside it fit
 * one line (docs/product/experience-contract.md, principle 13).
 */
const PLAN_USAGE_HEADLINES: ReadonlyMap<string, string> = new Map([
  ['insufficient_credits', PERIOD_USED_UP],
  ['monthly_limit_exceeded', PERIOD_USED_UP],
  ['monthly_credit_limit_reached', PERIOD_USED_UP],
  ['rolling_five_hour_limit_reached', '5-hour limit reached.'],
  ['rolling_weekly_limit_reached', 'Weekly limit reached.'],
]);

/**
 * The ledger's own wording for a plan-usage refusal, before anyone knows who
 * pays for the plan: no purchase, since a seat member would be offered one only
 * the organization can make.
 */
function accountNeutralPlanUsageMessage(code: string): string {
  return `${PLAN_USAGE_HEADLINES.get(code) ?? PERIOD_USED_UP} Wait for the reset.`;
}

/**
 * What a plan-usage refusal may offer this account: credits only when it can
 * buy them, an upgrade only when a higher plan exists and upgrades are open,
 * and for a plan an organization manages, neither, naming whoever manages it
 * as Settings > Billing does. Each refusal is one short line: what happened,
 * then the choices in one sentence.
 */
function planUsageOffer(
  code: string,
  subject: PlanUsageRefusalSubject,
): { recovery: ManagedQuotaRecovery | null; organizationManaged: boolean; choices: string[] } {
  const organizationManaged =
    subject.seatHolder || isContractPricedPlan(requireBillingPlanTier(subject.planTier));
  let recovery = resolveManagedQuotaRecovery({
    code,
    planTier: subject.planTier,
    billedByStripe: subject.billedByStripe,
  });
  const offersPurchase = recovery?.action === 'top_up' || recovery?.action === 'upgrade';
  // A lapsed period keeps its Billing recovery for a seat too: Billing names
  // whoever manages the plan, and a recovery outside the chat keeps the
  // composer open for the resend once the organization renews.
  if (
    offersPurchase &&
    (organizationManaged || (recovery?.action === 'upgrade' && !subject.upgradesOpen))
  ) {
    recovery = { action: 'view_usage', href: USAGE_HREF };
  }
  const choices: string[] = [];
  if (recovery?.action === 'top_up') choices.push(ADD_CREDITS_CHOICE);
  if (recovery?.action === 'upgrade') choices.push('upgrade');
  return { recovery, organizationManaged, choices };
}

/**
 * The choices sentence. A client that shows the reset time beside the refusal
 * (`resetShown`) already says when waiting ends, so the sentence leaves the
 * wait out rather than say it twice.
 */
function planUsageMessage(
  headline: string,
  offer: ReturnType<typeof planUsageOffer>,
  resetShown: boolean,
): string {
  const choices = [
    ...offer.choices,
    ...(resetShown ? [] : [WAIT_FOR_RESET]),
    ...(offer.organizationManaged ? [ORGANIZATION_MANAGED_CHOICE] : []),
  ];
  if (choices.length === 0) return headline;
  const purchaseOnly = choices.length === 1 && offer.choices.length === 1;
  return `${headline} ${sentence(purchaseOnly ? `${choices[0]} to keep going` : listChoices(choices))}`;
}

/**
 * The offer once the account's usage credits are known: a plan whose billing
 * someone else manages offers no purchase and names whoever manages it, and
 * credits held but switched off are offered as a switch, not a purchase. An
 * account the ledger marks self-serve buys and switches credits on Billing
 * whatever bills its plan (Stripe, Apple or Google), so both get that recovery.
 */
function withUsageCreditsOffer(
  offer: ReturnType<typeof planUsageOffer>,
  credits: UsageCreditsRefusalState,
): ReturnType<typeof planUsageOffer> {
  const offersPurchase =
    offer.recovery?.action === 'top_up' || offer.recovery?.action === 'upgrade';
  if (offer.organizationManaged || !credits.selfServe) {
    return {
      recovery: offersPurchase ? { action: 'view_usage', href: USAGE_HREF } : offer.recovery,
      organizationManaged: true,
      choices: [],
    };
  }
  return {
    recovery: { action: 'top_up', href: TOP_UP_HREF },
    organizationManaged: false,
    choices: [credits.state === 'switched_off' ? TURN_ON_CREDITS_CHOICE : ADD_CREDITS_CHOICE],
  };
}

/**
 * The recovery a refusal with this code may offer this account, under the same
 * seat, contract and upgrade-gate rules as the plan-usage refusals: for a
 * rolling-window or reservation refusal whose sentence is already written.
 */
export function planUsageRecovery(
  code: string,
  subject: PlanUsageRefusalSubject,
): ManagedQuotaRecovery | null {
  return planUsageOffer(code, subject).recovery;
}

/** A picked model whose worst case the period balance cannot hold, while a lighter one fits. */
export function modelExceedsRemainingUsageRefusal(input: ModelExceedsRemainingUsageInput): {
  message: string;
  recovery: ManagedQuotaRecovery | null;
} {
  const offer = planUsageOffer(MODEL_EXCEEDS_REMAINING_USAGE_CODE, input);
  const message = [
    `Your plan usage left cannot cover ${input.modelLabel}.`,
    sentence(
      listChoices([
        `switch to ${input.alternativeLabel}`,
        ...offer.choices,
        ...(offer.organizationManaged ? [ORGANIZATION_MANAGED_CHOICE] : []),
      ]),
    ),
  ].join(' ');
  return { message, recovery: offer.recovery };
}

/** The period balance cannot hold this message on any model the turn may use. */
export function periodUsageExhaustedRefusal(
  code: string,
  subject: PlanUsageRefusalSubject,
  options: { resetShown?: boolean } = {},
): { message: string; recovery: ManagedQuotaRecovery | null } {
  const offer = planUsageOffer(code, subject);
  return {
    message: planUsageMessage(PERIOD_USED_UP, offer, options.resetShown === true),
    recovery: offer.recovery,
  };
}

/** The refusal subject for an account, from its effective subscription and the upgrade gate. */
export function planUsageRefusalSubject(input: {
  planTier?: string | null | undefined;
  subscription:
    | {
        plan_tier?: string | null;
        stripe_subscription_id?: string | null;
        seat_source?: unknown;
      }
    | null
    | undefined;
  upgradesOpen: boolean;
}): PlanUsageRefusalSubject {
  return {
    planTier: input.planTier ?? input.subscription?.plan_tier,
    billedByStripe: Boolean(input.subscription?.stripe_subscription_id),
    seatHolder: Boolean(input.subscription?.seat_source),
    upgradesOpen: input.upgradesOpen,
  };
}

/**
 * The refusal subject for this account and refusal code. The upgrade gate,
 * the same one checkout applies, is read only when the refusal could offer an
 * upgrade, so every other refusal costs no lookup.
 */
export async function accountRefusalSubject(
  code: string,
  input: {
    db: DatabaseAdapter;
    userId: string;
    planTier?: string | null | undefined;
    subscription: Parameters<typeof planUsageRefusalSubject>[0]['subscription'];
  },
): Promise<PlanUsageRefusalSubject> {
  const open = planUsageRefusalSubject({ ...input, upgradesOpen: true });
  // Free keeps its Upgrade whatever the gate says; while paid upgrades are
  // closed it leads to the waitlist, as the chat's Free refusals do.
  if (isFreeOfChargePlanTier(requireBillingPlanTier(open.planTier))) return open;
  if (planUsageOffer(code, open).recovery?.action !== 'upgrade') {
    return { ...open, upgradesOpen: false };
  }
  return { ...open, upgradesOpen: await upgradeOfferOpenFor(input.db, input.userId) };
}

/**
 * A usage-ledger refusal worded and recovered for this account: the one owner
 * every surface that reserves usage (chat, code runs, sandboxes, Slack) sends
 * its refusal through, so a seat member or contract customer is never offered
 * a purchase and an upgrade is offered only where upgrades are open. What the
 * ledger knew about the account's usage credits shapes the choices, in the
 * same one short line. A surface that may sell nothing (the mobile app under
 * store rules) passes `purchaseOffered: false` and gets the sentence with no
 * purchase in it, credits wording included.
 */
export function managedUsageRefusalFor(
  error: ManagedUsageRequestError,
  subject: PlanUsageRefusalSubject,
  options: { resetShown: boolean; purchaseOffered?: boolean },
): { error: ManagedUsageRequestError; recovery: ManagedQuotaRecovery | null } {
  const planOffer = planUsageOffer(error.code, subject);
  const offer = error.usageCredits
    ? withUsageCreditsOffer(planOffer, error.usageCredits)
    : planOffer;
  const headline = PLAN_USAGE_HEADLINES.get(error.code);
  const purchaseOffered = options.purchaseOffered !== false;
  if (
    !headline ||
    (purchaseOffered &&
      !error.usageCredits &&
      error.message !== accountNeutralPlanUsageMessage(error.code))
  ) {
    return { error, recovery: offer.recovery };
  }
  const worded = new ManagedUsageRequestError(
    planUsageMessage(
      headline,
      purchaseOffered ? offer : { ...offer, choices: [] },
      options.resetShown,
    ),
    error.status,
    error.code,
    error.contractVersion,
  );
  worded.limitContext = error.limitContext;
  worded.usageCredits = error.usageCredits;
  worded.freeReason = error.freeReason;
  worded.retryAt = error.retryAt;
  return { error: worded, recovery: offer.recovery };
}

export function createManagedUsageErrorBody(
  error: ManagedUsageRequestError,
  type: 'invalid_request_error' | 'insufficient_quota',
  recovery?: ManagedQuotaRecovery | null,
) {
  return {
    error: {
      message: error.message,
      // A quota type tells a client that waiting does not help, so a short wait never carries it.
      type: error.retryAt ? 'rate_limit_error' : type,
      code: error.code,
      contract_version: error.contractVersion,
      ...(error.retryAt ? { retry_at: error.retryAt } : {}),
      ...(error.limitContext?.resetsAt ? { resets_at: error.limitContext.resetsAt } : {}),
      ...(error.limitContext?.alternativeModel
        ? { alternative_model: error.limitContext.alternativeModel }
        : {}),
      ...(recovery ? { recovery } : {}),
      ...(error.freeReason ? { free_reason: error.freeReason } : {}),
    },
  };
}

export interface ManagedUsageRequestReservation {
  db: DatabaseAdapter;
  userId: string;
  idempotencyKey: string;
  requestHash: string;
  leaseToken: string;
  /**
   * What the ledger reserved. The cents field is its round-half-up mirror.
   * Optional only so a reservation rebuilt from a record written before 0182
   * still satisfies the type; read it through `estimateMicrousdOf`, never
   * directly, so the cents fallback is always applied.
   */
  estimatedCostMicrousd?: number;
  estimatedCostCents: number;
  quotaFeature?: string;
  provider?: string;
  model?: string;
  routeId?: string | null;
  attribution?: UsageAttribution;
  /** The plan limit was reached and this request is paid for from usage credits. */
  fundedByUsageCredits?: boolean;
  /** The app whose page made this call, as recorded on the row; every provider step rechecks its cap. */
  artifactSubjectKey?: string;
  /** The account's daily allowance for uncharged turns, from the plan it was reserved on. */
  unchargedDayMicrousd?: number;
  /** An app asked again by itself (`admitSecondTry`), so a turn that gives nothing is never charged. */
  secondTry?: true;
}

/**
 * A caller supplies whichever unit it already holds. `*Cents` is the
 * deprecated alias: it is scaled by 10,000 and takes the same path, so a call
 * site that has not migrated bills exactly what it billed before 0182.
 */
export type ManagedUsageAmount =
  | { estimatedCostMicrousd: number; estimatedCostCents?: number }
  | { estimatedCostCents: number; estimatedCostMicrousd?: number };

/** Names a hold and no other: a key that is sent again after a release starts a hold of its own. */
export function managedTurnId(
  reservation: Pick<ManagedUsageRequestReservation, 'idempotencyKey' | 'leaseToken'>,
): string {
  return `${reservation.idempotencyKey}:${reservation.leaseToken}`;
}

/** The reserved amount in the ledger's unit, from whichever field carries it. */
export function estimateMicrousdOf(source: {
  estimatedCostMicrousd?: number | undefined;
  estimatedCostCents: number;
}): number {
  return source.estimatedCostMicrousd ?? microusdFromLedgerCents(source.estimatedCostCents);
}

function resolveEstimatedMicrousd(input: {
  estimatedCostMicrousd?: number | undefined;
  estimatedCostCents?: number | undefined;
}): number {
  if (input.estimatedCostMicrousd !== undefined) return Math.round(input.estimatedCostMicrousd);
  return microusdFromLedgerCents(input.estimatedCostCents ?? 0);
}

interface ServedRoute {
  provider: string | null;
  model: string | null;
  routeId: string | null;
}

function buildRouteId(
  provider: string | null | undefined,
  model: string | null | undefined,
): string | null {
  return provider && model ? `${provider}/${model}` : null;
}

function resolveServedRouteFromObservations(
  usage: Record<string, unknown> | null | undefined,
): ServedRoute | null {
  const observations = usage?.['providerCallObservations'];
  if (!Array.isArray(observations) || observations.length === 0) return null;

  const last = observations[observations.length - 1];
  if (!last || typeof last !== 'object') return null;

  const provider = (last as Record<string, unknown>)['provider'];
  if (typeof provider !== 'string' || provider.length === 0) return null;

  const model = (last as Record<string, unknown>)['model'];
  const modelId = typeof model === 'string' ? model : null;
  const observedRouteId = (last as Record<string, unknown>)['routeId'];
  const routeId =
    typeof observedRouteId === 'string' && observedRouteId.length > 0
      ? observedRouteId
      : buildRouteId(provider, modelId);
  return { provider, model: modelId, routeId };
}

export interface ManagedUsageFinalization {
  requestStatus: 'completed' | 'released' | 'outcome_unknown';
  operationResult: 'finalized' | 'already_finalized';
  settlementStatus: 'succeeded' | 'pending' | 'terminal' | null;
  actualCostMicrousd?: number;
  actualCostCents: number;
}

export interface ManagedUsageProviderStepReservation {
  operationResult: 'covered' | 'extended' | 'already_extended';
  estimatedCostMicrousd?: number;
  estimatedCostCents: number;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) result[key] = canonicalize(entry);
    }
    return result;
  }
  return value;
}

export function parseManagedUsageIdempotencyKey(header: string | null): string {
  if (header === null) {
    throw new ManagedUsageRequestError(
      'Idempotency-Key header is required for Managed Cloud chat. Reuse the same key only when retrying the same request body.',
      400,
      'idempotency_key_required',
    );
  }
  const key = header.trim();
  if (!isManagedUsageIdempotencyKey(key)) {
    throw new ManagedUsageRequestError(
      'Idempotency-Key must be 8-128 characters using letters, digits, dot, underscore, colon, or hyphen.',
      400,
      'invalid_idempotency_key',
    );
  }
  return key;
}

/**
 * The key to book this attempt under when an API client sends its key again.
 * An attempt that was released cost nothing and answered nothing, so the same
 * key and body start the next one. Any other state keeps its row, and the
 * reservation refuses the repeat from it: still running, already charged, or
 * sent with a different body. Two retries at once get the same key, so the
 * reservation admits one of them.
 */
export async function managedUsageAttemptKey(
  userId: string,
  idempotencyKey: string,
  requestHash: string,
): Promise<string> {
  const keys = managedUsageAttemptKeys(idempotencyKey);
  const rows = await readManagedUsageAttempts(userId, idempotencyKey);
  const attempts = new Map(rows.map((row) => [row.idempotency_key, row]));
  const open = keys.find((key) => {
    const attempt = attempts.get(key);
    return attempt?.status !== 'released' || attempt.request_hash !== requestHash;
  });
  return open ?? idempotencyKey;
}

export function fingerprintManagedUsageRequest(value: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(canonicalize(value)))
    .digest('hex');
}

const QUERY_LOG_PREVIEW_CHARS = 80;

/** A bigint column arrives as a string once it exceeds 2^31. */
function ledgerAmount(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function databaseErrorCode(error: unknown): string | undefined {
  return typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
    ? error.code
    : undefined;
}

/**
 * A deadlock (40P01) or serialization failure (40001) rolls the whole ledger
 * statement back, so running it once more is a fresh attempt, not a second
 * booking. Inside a caller's transaction the retry fails on the aborted
 * transaction instead, and the request is still refused.
 */
async function queryOne(
  db: DatabaseAdapter,
  sql: string,
  params: unknown[],
  options: { retryLockConflict?: boolean } = {},
): Promise<Record<string, unknown>> {
  const statement = sql.slice(0, QUERY_LOG_PREVIEW_CHARS);
  const attempts = options.retryLockConflict ? 2 : 1;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const rows = await db.query<Record<string, unknown>>(sql, params);
      const row = rows[0];
      if (row) return row;
      logger.error(
        { statement },
        '[managed-usage] usage query returned no row; billing unavailable',
      );
      break;
    } catch (error) {
      if (error instanceof ManagedUsageRequestError) throw error;
      const code = databaseErrorCode(error);
      if (attempt < attempts && code !== undefined && LOCK_CONFLICT_CODES.has(code)) {
        logger.warn(
          { code, statement, attempt },
          '[managed-usage] usage query lost a lock conflict; retrying once',
        );
        await lockConflictPause();
        continue;
      }
      logger.error(
        { error, code, statement, attempt },
        '[managed-usage] usage query failed; billing unavailable',
      );
      break;
    }
  }
  throw new ManagedUsageRequestError(
    'Managed usage billing is temporarily unavailable.',
    503,
    'billing_unavailable',
  );
}

/**
 * A ledger answer that is neither a hold nor a limit. Before migration 0517 a
 * settlement that caught a deadlock or timeout answers 'unavailable' with the
 * SQLSTATE as its error code, and nothing reaches the database log, so this
 * line is the only record.
 */
function logUnbookedHold(
  operation: 'reservation' | 'provider_step',
  userId: string,
  row: Record<string, unknown>,
): void {
  const text = (key: string) => (typeof row[key] === 'string' ? row[key] : null);
  logger.error(
    {
      operation,
      userId,
      decision: text('reservation_decision') ?? text('extension_decision'),
      errorCode: text('error_code'),
      requestStatus: text('request_status'),
      settlementStatus: text('settlement_status'),
    },
    '[managed-usage] hold was not booked; billing unavailable',
  );
}

/**
 * The error a caller returns when managed billing fails in a way it did not
 * expect. The cause is logged first, by class and database code only, because
 * the 503 the user sees names none of it.
 */
export function managedUsageFailure(
  error: unknown,
  context: { phase: string; userId?: string },
): ManagedUsageRequestError {
  if (error instanceof ManagedUsageRequestError) return error;
  logger.error(
    {
      ...context,
      errorClass: error instanceof Error ? error.name : typeof error,
      code: databaseErrorCode(error),
    },
    '[managed-usage] unexpected billing failure; billing unavailable',
  );
  return new ManagedUsageRequestError(
    'Managed usage billing is temporarily unavailable.',
    503,
    'billing_unavailable',
  );
}

/**
 * Whether the database counts an in-flight request at its recorded spend
 * (0429). Code runs against 0425 and against 0429+, so it asks rather than
 * assumes: without 0429 a parent key is not sent and no spend is recorded, and
 * the 0420 admission (every hold counts) applies. A positive answer is kept for
 * the process; a negative or failed probe is asked again after a minute, so an
 * applied migration is picked up without a deploy.
 */
const RECORD_SPEND_PROCEDURE =
  'public.record_managed_usage_observed_cost_microusd(text,text,text,text,bigint)';
const LEDGER_PROBE_RETRY_MS = 60_000;
let ledgerSpendProbe: { recordsSpend: boolean; checkedAt: number } | null = null;

async function ledgerRecordsSpend(db: DatabaseAdapter): Promise<boolean> {
  if (ledgerSpendProbe?.recordsSpend) return true;
  if (ledgerSpendProbe && Date.now() - ledgerSpendProbe.checkedAt < LEDGER_PROBE_RETRY_MS) {
    return false;
  }
  let recordsSpend = false;
  try {
    const [row] = await db.query<{ records_spend: boolean | null }>(
      'select to_regprocedure($1) is not null as records_spend',
      [RECORD_SPEND_PROCEDURE],
    );
    recordsSpend = row?.records_spend === true;
  } catch (error) {
    logger.warn(
      { error, code: databaseErrorCode(error) },
      '[managed-usage] ledger schema probe failed; every hold counts against the rolling windows',
    );
  }
  ledgerSpendProbe = { recordsSpend, checkedAt: Date.now() };
  return recordsSpend;
}

/** Test seam: forget the probed ledger schema. */
export function resetManagedUsageLedgerProbeForTests(): void {
  ledgerSpendProbe = null;
}

function reservationError(decision: string): ManagedUsageRequestError {
  switch (decision) {
    case 'in_progress':
      return new ManagedUsageRequestError(
        'An identical Managed Cloud request is already in progress.',
        409,
        'idempotency_in_progress',
      );
    case 'completed':
    case 'released':
    case 'outcome_unknown':
      return new ManagedUsageRequestError(
        'This idempotency key has already reached a terminal state. Start a deliberate new turn with a new key.',
        409,
        'idempotency_replay',
      );
    case 'conflict':
      return new ManagedUsageRequestError(
        'This idempotency key was already used for a different request body.',
        409,
        'idempotency_conflict',
      );
    // The plan-usage refusals name no purchase: a caller that knows the account
    // words them with `managedUsageRefusalFor`.
    case 'declined':
      return new ManagedUsageRequestError(
        accountNeutralPlanUsageMessage('insufficient_credits'),
        402,
        'insufficient_credits',
      );
    case 'extra_usage_required':
      return new ManagedUsageRequestError(
        'Fast mode is billed to usage credits, and they do not cover this message. Turn on usage credits or add more in Settings > Billing, or turn fast mode off.',
        402,
        'extra_usage_required',
      );
    case 'usage_credits_busy':
      return new ManagedUsageRequestError(
        'Two answers are already running on your credits. Wait until one is finished, then send this again.',
        429,
        'usage_credits_busy',
      );
    case 'artifact_limit':
      return new ManagedUsageRequestError(
        'This app has used as much AI as one app may in 5 hours. Your other chats and apps are not affected.',
        429,
        'artifact_runtime_limit_reached',
      );
    case 'session_limit':
      return new ManagedUsageRequestError(
        accountNeutralPlanUsageMessage('rolling_five_hour_limit_reached'),
        429,
        'rolling_five_hour_limit_reached',
      );
    case 'weekly_limit':
      return new ManagedUsageRequestError(
        accountNeutralPlanUsageMessage('rolling_weekly_limit_reached'),
        429,
        'rolling_weekly_limit_reached',
      );
    case 'flagship_weekly_limit':
      return new ManagedUsageRequestError(
        "You've used this week's share for proprietary models. Open models still work.",
        429,
        'flagship_weekly_limit_reached',
      );
    case 'organization_spend_cap':
      return new ManagedUsageRequestError(
        'Your workspace has reached its spending limit for this month. A workspace owner or admin can raise it, or it resets at the start of next month.',
        402,
        'organization_spend_cap_reached',
      );
    case SEAT_ALLOWANCE_DECISION:
      return new ManagedUsageRequestError(
        'People who left your workspace have used the usage its seats include for this billing period. It resets when the next period starts, or a workspace owner can add a seat.',
        402,
        'organization_seat_allowance_reached',
      );
    case 'organization_activation_limit':
      return new ManagedUsageRequestError(
        "Your workspace has used the usage available before its first invoice is paid. Usage opens up to the contract's allowance once that invoice is paid.",
        402,
        'organization_activation_limit_reached',
      );
    case 'organization_billing_restricted':
      return new ManagedUsageRequestError(
        "Your workspace's managed usage is paused because of its billing status. Chats, files and settings stay available; a workspace owner can contact support to restore it.",
        402,
        'organization_billing_restricted',
      );
    case 'developer_project_limit':
      return new ManagedUsageRequestError(
        "This API key's project has no room left under its monthly credit limit while other requests are running. Try again in a moment, or raise the limit in the developer console.",
        429,
        PROJECT_SPEND_HELD_CODE,
      );
    // The per-plan daily spend breaker (0441) in the platform admission hook.
    case 'platform_daily_limit':
      return new ManagedUsageRequestError(
        'Managed Cloud has paused new work on your plan for the rest of the day (UTC) as a spending safeguard. Your own provider key and Local mode keep working.',
        429,
        'platform_daily_limit_reached',
      );
    default:
      return new ManagedUsageRequestError(
        'Managed usage billing is temporarily unavailable.',
        503,
        'billing_unavailable',
      );
  }
}

/** What a Free request sent again under its id is told, which is what a paid one is told. */
export function repeatedRequestRefusal(
  repeated: 'in_progress' | 'settled',
): ManagedUsageRequestError {
  return reservationError(repeated === 'settled' ? 'completed' : repeated);
}

/** A new member's seat has no plan usage left, because of who held it before (0500). */
const SEAT_ALLOWANCE_DECISION = 'organization_seat_allowance';

type PlanLimitWindow =
  | {
      kind: 'rolling';
      hours: number;
      flagshipOnly: boolean;
      cap: keyof LimitCaps;
      alternative: PlanLimitAlternativeKind;
    }
  | { kind: 'billing_period'; alternative: PlanLimitAlternativeKind };

const PLAN_LIMIT_WINDOWS: ReadonlyMap<string, PlanLimitWindow> = new Map<string, PlanLimitWindow>([
  [
    'session_limit',
    {
      kind: 'rolling',
      hours: ROLLING_SESSION_WINDOW_HOURS,
      flagshipOnly: false,
      cap: 'session',
      alternative: 'free_pool',
    },
  ],
  [
    'weekly_limit',
    {
      kind: 'rolling',
      hours: ROLLING_WEEKLY_WINDOW_HOURS,
      flagshipOnly: false,
      cap: 'weekly',
      alternative: 'free_pool',
    },
  ],
  [
    'flagship_weekly_limit',
    {
      kind: 'rolling',
      hours: ROLLING_WEEKLY_WINDOW_HOURS,
      flagshipOnly: true,
      cap: 'flagshipWeekly',
      alternative: 'open_weight',
    },
  ],
  ['declined', { kind: 'billing_period', alternative: 'free_pool' }],
  [SEAT_ALLOWANCE_DECISION, { kind: 'billing_period', alternative: 'free_pool' }],
]);

async function readPlanLimitResetAt(
  db: DatabaseAdapter,
  userId: string,
  window: PlanLimitWindow,
  caps: LimitCaps | null,
): Promise<string | null> {
  if (window.kind === 'billing_period') {
    return toIsoTimestamp((await CreditService.getBalance(db, userId))?.period_end ?? null);
  }
  const usage = await getRollingUsage(
    db,
    userId,
    window.hours,
    window.flagshipOnly,
    caps?.[window.cap] ?? null,
  );
  return rollingResetAt(usage.halfUsedAt, window.hours);
}

/** The plan-limit decisions whose refusal depends on the account's usage credits. */
const USAGE_CREDITS_LIMITS: ReadonlySet<string> = new Set([
  'declined',
  'session_limit',
  'weekly_limit',
]);

/**
 * Purchased credits change what a plan-limit refusal can honestly offer: an
 * account that has them switched on has spent them, and one that holds them
 * switched off can keep going by turning them on. Only an account billed by
 * Stripe or an app store can buy or switch them itself; Settings > Billing hides
 * both from any other, so its refusal names whoever manages the plan instead.
 * The sentence is the same short line `managedUsageRefusalFor` writes, with
 * the wait in it because the ledger does not know whether a reset time shows.
 */
async function withUsageCreditsState(
  error: ManagedUsageRequestError,
  decision: string,
  db: DatabaseAdapter,
  userId: string,
): Promise<ManagedUsageRequestError> {
  const limitCredits = USAGE_CREDITS_LIMITS.has(decision);
  if (!limitCredits && decision !== 'extra_usage_required') return error;
  const credits = await getSpendableCredits(db, userId);
  let message: string | null = null;
  let usageCredits: UsageCreditsRefusalState | null = null;
  if (!limitCredits) {
    if (credits.availableMicrousd !== null && !credits.selfServe) {
      message =
        'Fast mode is billed to usage credits, and they do not cover this message. Turn fast mode off, or ask whoever manages your plan to add usage credits.';
    }
  } else if (credits.overageEnabled || (credits.availableMicrousd ?? 0) > 0) {
    usageCredits = {
      state: credits.overageEnabled ? 'spent' : 'switched_off',
      selfServe: credits.selfServe,
    };
    const offer = withUsageCreditsOffer(
      {
        recovery: credits.selfServe ? { action: 'top_up', href: TOP_UP_HREF } : null,
        organizationManaged: false,
        choices: credits.selfServe ? [ADD_CREDITS_CHOICE] : [],
      },
      usageCredits,
    );
    message = planUsageMessage(
      PLAN_USAGE_HEADLINES.get(error.code) ?? PERIOD_USED_UP,
      offer,
      false,
    );
  }
  if (message === null) return error;
  const refined = new ManagedUsageRequestError(message, error.status, error.code);
  refined.limitContext = error.limitContext;
  refined.usageCredits = usageCredits;
  return refined;
}

/** The refusals the organization admission hook (0436, 0500) makes, each one audited. */
const ORGANIZATION_REFUSALS: ReadonlySet<string> = new Set([
  SEAT_ALLOWANCE_DECISION,
  'organization_spend_cap',
  'organization_activation_limit',
  'organization_billing_restricted',
]);

/**
 * Records a turn the organization's ceiling or billing state refused, against
 * the organization that funds the member: the hook resolves that organization
 * itself (managed_usage_funding_organization_id), never the workspace the
 * request selected. Never throws: the refusal is answered either way.
 */
async function auditOrganizationRefusal(
  db: DatabaseAdapter,
  userId: string,
  decision: string,
): Promise<void> {
  try {
    const organizationId = await resolveEnterpriseFundingOrganizationId(db, userId);
    await recordAuditEvent({
      userId,
      organizationId,
      eventType: 'spend_cap_exceeded',
      outcome: 'denied',
      severity: 'warning',
      surface: 'spend_limit',
      detail: {
        resourceType: 'organization_spend_ceiling',
        ...(organizationId ? { resourceId: organizationId, organizationId } : {}),
        status: decision,
      },
    });
  } catch (error) {
    logger.error(
      { error, userId, decision },
      '[managed-usage] organization refusal audit event could not be recorded',
    );
  }
}

async function planLimitRefusal(
  decision: string,
  input: {
    db: DatabaseAdapter;
    userId: string;
    planTier: string;
    model: string | undefined;
    caps: LimitCaps | null;
  },
): Promise<ManagedUsageRequestError> {
  if (ORGANIZATION_REFUSALS.has(decision)) {
    await auditOrganizationRefusal(input.db, input.userId, decision);
  }
  const error = await withUsageCreditsState(
    reservationError(decision),
    decision,
    input.db,
    input.userId,
  );
  const window = PLAN_LIMIT_WINDOWS.get(decision);
  if (!window) return error;
  try {
    const [resetsAt, alternativeModel] = await Promise.all([
      readPlanLimitResetAt(input.db, input.userId, window, input.caps),
      input.model
        ? resolvePlanLimitAlternativeModel({
            planTier: input.planTier,
            refusedModelId: input.model,
            kind: window.alternative,
          })
        : Promise.resolve(null),
    ]);
    error.limitContext = { resetsAt, alternativeModel };
  } catch (contextError) {
    logger.warn(
      { error: contextError, userId: input.userId, decision },
      'Plan limit refusal context could not be read; the refusal is sent without it',
    );
  }
  return decision === 'flagship_weekly_limit'
    ? await proprietaryShareRefusal(error, input.db, input.userId)
    : error;
}

/**
 * The proprietary share's refusal, in one line: when it resets, that open
 * models still work, and what usage credits can still do. An explicit pick
 * past the share runs on usage credits that are turned on and cover it, so a
 * refusal here means they are off or short.
 */
async function proprietaryShareRefusal(
  error: ManagedUsageRequestError,
  db: DatabaseAdapter,
  userId: string,
): Promise<ManagedUsageRequestError> {
  let credits: Awaited<ReturnType<typeof getSpendableCredits>> | null = null;
  try {
    credits = await getSpendableCredits(db, userId);
  } catch (creditsError) {
    logger.warn(
      { error: creditsError, userId },
      'Usage credits could not be read for the proprietary share refusal',
    );
  }
  const reset = formatUsageResetIn(error.limitContext?.resetsAt ?? null);
  const when = reset ? `; it ${reset.charAt(0).toLowerCase()}${reset.slice(1)}` : '';
  let head = "You've used this week's share for proprietary models";
  let tail = 'Open models still work.';
  if (credits?.overageEnabled) {
    head += " and your usage credits don't cover this message";
    tail = credits.selfServe
      ? 'Open models still work, or buy more credits.'
      : 'Open models still work, or ask whoever manages your plan to add credits.';
  } else if ((credits?.availableMicrousd ?? 0) > 0) {
    tail = credits?.selfServe
      ? 'Open models still work, or turn on usage credits in Settings > Billing.'
      : 'Open models still work, or ask whoever manages your plan to turn on your usage credits.';
  }
  const refined = new ManagedUsageRequestError(`${head}${when}. ${tail}`, error.status, error.code);
  refined.limitContext = error.limitContext;
  return refined;
}

/**
 * True when the account's proprietary share for this week is spent, read the
 * way the reservation reads it: the plan's share against what the rolling week
 * has charged to proprietary models on the plan. Auto then considers only open
 * and everyday models, so it never draws usage credits for a model nobody
 * picked. Promotional uplifts are not read here: claiming one is a side effect
 * of a reservation, so a promotion can at most send Auto to an open model a
 * little early. Fails open to false: the reservation still enforces the share.
 */
export async function isProprietaryShareSpent(input: {
  db: DatabaseAdapter;
  userId: string;
  planTier: string;
}): Promise<boolean> {
  try {
    const allowance = await resolveReservationAllowance(input.db, input.userId, input.planTier);
    const cap = getPlanFlagshipWeeklyUsageCapMicrousd(allowance);
    if (cap === null) return false;
    const used = await getRollingUsage(input.db, input.userId, ROLLING_WEEKLY_WINDOW_HOURS, true);
    return used.usedMicrousd >= cap;
  } catch (error) {
    logger.warn({ error, userId: input.userId }, 'The proprietary share could not be read');
    return false;
  }
}

/** When the proprietary share opens again, or null when that cannot be read. */
export async function readProprietaryShareResetAt(input: {
  db: DatabaseAdapter;
  userId: string;
  planTier: string;
}): Promise<string | null> {
  try {
    const allowance = await resolveReservationAllowance(input.db, input.userId, input.planTier);
    const cap = getPlanFlagshipWeeklyUsageCapMicrousd(allowance);
    if (cap === null) return null;
    const usage = await getRollingUsage(
      input.db,
      input.userId,
      ROLLING_WEEKLY_WINDOW_HOURS,
      true,
      cap,
    );
    return rollingResetAt(usage.halfUsedAt, ROLLING_WEEKLY_WINDOW_HOURS);
  } catch (error) {
    logger.warn({ error, userId: input.userId }, 'The proprietary share reset could not be read');
    return null;
  }
}

/**
 * The plan catalog the caps come from. Purchased headroom is not read here: the
 * reservation functions read it under the per-user lock (0347), so concurrent
 * reservations never spend the same headroom twice.
 */
async function resolveReservationAllowance(
  db: DatabaseAdapter,
  userId: string,
  planTier: string,
): Promise<VersionedPlanTier> {
  try {
    return {
      tier: planTier,
      ...(await SubscriptionService.readOpenCreditPeriodAllowance(db, userId)),
    };
  } catch (error) {
    logger.warn({ error, userId }, 'Plan catalog lookup failed; using the current catalog');
    return { tier: planTier, catalogVersion: null };
  }
}

/** The daily allowance for uncharged turns a hold of this account would carry. */
export async function readUnchargedDayMicrousd(
  db: DatabaseAdapter,
  userId: string,
  planTier: string,
): Promise<number> {
  return unchargedDayMicrousd(await resolveReservationAllowance(db, userId, planTier));
}

async function attributeToScheduleRun(
  db: DatabaseAdapter,
  userId: string,
  idempotencyKey: string,
): Promise<void> {
  const run = currentScheduleRun();
  if (!run || run.userId !== userId) return;
  await db.execute(
    `update public.managed_usage_requests
        set scheduled_task_id = $3, scheduled_task_run_id = $4
      where user_id = $1 and idempotency_key = $2 and scheduled_task_id is null`,
    [userId, idempotencyKey, run.taskId, run.runId],
  );
}

async function recordReservedMeteredUsage(
  db: DatabaseAdapter,
  userId: string,
  idempotencyKey: string,
  usage: Record<string, unknown>,
): Promise<void> {
  if (Object.keys(usage).length === 0) return;
  try {
    await db.execute(
      `update public.managed_usage_requests
          set usage = usage || $3::jsonb
        where user_id = $1 and idempotency_key = $2 and status = 'reserved'`,
      [userId, idempotencyKey, JSON.stringify(usage)],
    );
  } catch (error) {
    logger.error(
      { event: 'managed_usage_metered_unit_unrecorded', error, userId, idempotencyKey },
      'The metered unit of an outstanding managed request could not be recorded; the allowance counts it once it settles',
    );
  }
}

async function attributeToConversation(
  db: DatabaseAdapter,
  userId: string,
  idempotencyKey: string,
  conversationId: string | undefined,
): Promise<void> {
  if (!conversationId) return;
  try {
    await db.execute(
      `update public.managed_usage_requests
          set conversation_id = $3::uuid
        where user_id = $1 and idempotency_key = $2 and conversation_id is null`,
      [userId, idempotencyKey, conversationId],
    );
  } catch (error) {
    logger.error(
      { event: 'managed_usage_conversation_unrecorded', error, userId, idempotencyKey },
      'The conversation of a managed generation attempt could not be recorded',
    );
  }
}

async function recordAttemptOutcome(
  reservation: ManagedUsageRequestReservation,
  attempt: GenerationAttempt,
): Promise<void> {
  const errorClass = attemptErrorClass(attempt);
  try {
    await reservation.db.execute(
      `update public.managed_usage_requests
          set attempt_outcome = $3, attempt_error_class = $4
        where user_id = $1 and idempotency_key = $2 and attempt_outcome is null`,
      [reservation.userId, reservation.idempotencyKey, attempt.outcome, errorClass],
    );
  } catch (error) {
    logger.error(
      {
        event: 'managed_usage_attempt_outcome_unrecorded',
        error,
        userId: reservation.userId,
        idempotencyKey: reservation.idempotencyKey,
        outcome: attempt.outcome,
      },
      'How a managed generation attempt ended could not be recorded',
    );
  }
}

/** Covers a database without 0497, where a row does not take its key as it is written. */
async function attributeToApiKey(
  db: DatabaseAdapter,
  userId: string,
  idempotencyKey: string,
  apiKeyId: string | undefined,
): Promise<void> {
  if (!apiKeyId) return;
  await db.execute(
    `update public.managed_usage_requests
        set api_key_id = $3
      where user_id = $1 and idempotency_key = $2 and api_key_id is null`,
    [userId, idempotencyKey, apiKeyId],
  );
}

/** Whether usage credits are turned on, which fast mode needs whatever bonus credits remain. */
export async function usageCreditsEnabled(db: DatabaseAdapter, userId: string): Promise<boolean> {
  const credits = await getSpendableCredits(db, userId);
  return credits.overageEnabled && !credits.onHold;
}

export type ArtifactRuntimeUsageSubject =
  { kind: 'published'; publishedArtifactId: string } | { kind: 'owned'; artifactId: string };

const ARTIFACT_USAGE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function artifactUsageSubjectKey(subject: ArtifactRuntimeUsageSubject): string {
  const id = (
    subject.kind === 'published' ? subject.publishedArtifactId : subject.artifactId
  ).toLowerCase();
  if (!ARTIFACT_USAGE_ID.test(id)) {
    throw new ManagedUsageRequestError(
      'This app could not be identified for billing. No model request was sent.',
      400,
      'artifact_runtime_subject_invalid',
    );
  }
  return `${subject.kind}:${id}`;
}

export async function reserveManagedUsageRequest(
  input: {
    db: DatabaseAdapter;
    userId: string;
    organizationId?: string | null;
    idempotencyKey: string;
    requestHash: string;
    provider: string;
    model: string;
    leaseToken?: string;
    leaseSeconds?: number;
    planTier: string;
    isFlagship: boolean;
    quotaFeature?: string;
    /** Metered-unit fields the monthly allowance reads, written while the request is still outstanding. */
    reservedUsage?: Record<string, unknown>;
    attribution?: UsageAttribution;
    apiKeyId?: string;
    conversationId?: string;
    /** Extra usage bills the request to usage credits whatever the plan windows hold, only while they are turned on. */
    funding?: 'plan' | 'extra_usage';
    /** A chat turn on credits without a plan: only a few run at once (`credit-call-life.ts`). */
    countsAsCreditTurn?: boolean;
    /** The app whose page made this call; its calls and spend are capped per app as well. */
    artifactSubject?: ArtifactRuntimeUsageSubject;
    /** The in-flight request this one runs inside; once it has recorded its spend, the rolling windows count it at that spend instead of its holds. */
    parentIdempotencyKey?: string;
    /** The parent was admitted to finish, so a window that fills on the way does not refuse this. */
    continuesAdmittedRun?: boolean;
  } & ManagedUsageAmount,
): Promise<ManagedUsageRequestReservation> {
  if (input.artifactSubject && input.funding === 'extra_usage') {
    throw new ManagedUsageRequestError(
      'An app cannot bill AI to usage credits.',
      400,
      'artifact_runtime_funding_unsupported',
    );
  }
  const artifactSubjectKey = input.artifactSubject
    ? artifactUsageSubjectKey(input.artifactSubject)
    : null;
  const idempotencyKey = parseManagedUsageIdempotencyKey(input.idempotencyKey);
  const leaseToken = input.leaseToken ?? randomUUID();
  // Before 0429 the parent key would exclude the parent's holds with nothing
  // counted in their place, so it is sent only where the parent's spend counts.
  const parentIdempotencyKey =
    input.parentIdempotencyKey && (await ledgerRecordsSpend(input.db))
      ? input.parentIdempotencyKey
      : undefined;
  const allowance = await resolveReservationAllowance(input.db, input.userId, input.planTier);
  const artifactLimits = artifactSubjectKey ? getArtifactRuntimeUsageLimits(allowance) : null;
  const caps =
    input.funding === 'extra_usage'
      ? null
      : await resolvePromotionalCaps({
          userId: input.userId,
          planTier: input.planTier,
          workload: input.attribution?.workload ?? null,
          isFlagship: input.isFlagship,
          caps: {
            session: getPlanSessionUsageCapMicrousd(allowance),
            weekly: getPlanWeeklyUsageCapMicrousd(allowance),
            flagshipWeekly: getPlanFlagshipWeeklyUsageCapMicrousd(allowance),
          },
        });
  const windowCaps = input.continuesAdmittedRun && parentIdempotencyKey ? null : caps;
  const breakerDailyMax =
    caps === null ? 'unbounded' : legitimateDailySpendMicrousd(allowance, caps);
  const queryBound = (sql: string, params: unknown[]) => {
    const keyed = withDeveloperKey(sql, params, input);
    const seated = parentIdempotencyKey ? keyed.sql : withSeatAllowances(keyed.sql, allowance);
    const wrapped = withPlanBreakerAllowance(seated, keyed.params, breakerDailyMax);
    return queryOne(input.db, wrapped.sql, wrapped.params, { retryLockConflict: true });
  };
  const queryOnCredits = (sql: string, params: unknown[]) => {
    const keyed = withDeveloperKey(sql, params, input);
    return queryOne(input.db, keyed.sql, keyed.params, { retryLockConflict: true });
  };
  const reserve = (sessionCap: number | null) =>
    artifactSubjectKey && artifactLimits
      ? queryBound(
          `select * from public.reserve_artifact_runtime_usage_microusd(
            $1::text, $2::text, $3::text, $4::text, $5::text, $6::bigint,
            $7::text, $8::integer, $9::bigint, $10::bigint, $11::bigint, $12::boolean,
            $13::text, $14::integer, $15::integer, $16::bigint
          )`,
          [
            input.userId,
            idempotencyKey,
            input.requestHash,
            input.provider,
            input.model,
            resolveEstimatedMicrousd(input),
            leaseToken,
            input.leaseSeconds ?? 900,
            sessionCap,
            caps?.weekly ?? null,
            caps?.flagshipWeekly ?? null,
            input.isFlagship,
            artifactSubjectKey,
            ROLLING_SESSION_WINDOW_HOURS,
            artifactLimits.maxCalls,
            artifactLimits.capMicrousd,
          ],
        )
      : input.funding === 'extra_usage'
        ? queryOnCredits(
            input.countsAsCreditTurn
              ? `select * from public.reserve_managed_usage_request_on_credits_microusd(
            $1::text, $2::text, $3::text, $4::text, $5::text, $6::bigint,
            $7::text, $8::integer, $9::boolean, $10::integer, $11::integer, $12::text
          )`
              : `select * from public.reserve_managed_usage_request_on_extra_usage_microusd(
            $1::text, $2::text, $3::text, $4::text, $5::text, $6::bigint,
            $7::text, $8::integer, $9::boolean
          )`,
            [
              input.userId,
              idempotencyKey,
              input.requestHash,
              input.provider,
              input.model,
              resolveEstimatedMicrousd(input),
              leaseToken,
              input.leaseSeconds ?? 900,
              input.isFlagship,
              ...(input.countsAsCreditTurn
                ? [CREDIT_CALLS_AT_ONCE, CREDIT_CALL_ALIVE_SECONDS, creditCallServer()]
                : []),
            ],
          )
        : queryBound(
            `select * from public.reserve_managed_usage_request_with_limits_microusd(
      $1::text, $2::text, $3::text, $4::text, $5::text, $6::bigint,
      $7::text, $8::integer, $9::bigint, $10::bigint, $11::bigint, $12::boolean${
        parentIdempotencyKey ? ', 0::bigint, $13::text' : ''
      }
    )`,
            [
              input.userId,
              idempotencyKey,
              input.requestHash,
              input.provider,
              input.model,
              resolveEstimatedMicrousd(input),
              leaseToken,
              input.leaseSeconds ?? 900,
              sessionCap,
              windowCaps?.weekly ?? null,
              windowCaps?.flagshipWeekly ?? null,
              input.isFlagship,
              ...(parentIdempotencyKey ? [parentIdempotencyKey] : []),
            ],
          );

  const decisionOf = (reserved: Record<string, unknown>) =>
    typeof reserved['reservation_decision'] === 'string' ? reserved['reservation_decision'] : '';
  let row = await reserve((artifactSubjectKey ? caps : windowCaps)?.session ?? null);
  let decision = decisionOf(row);
  if (decision === SEAT_ALLOWANCE_DECISION) {
    // A seat with no plan usage left is a plan whose window is full from the start. The
    // reservation then books bought or given credits as it does at any other limit.
    row = await reserve(0);
    decision = decisionOf(row);
    if (decision === 'session_limit') decision = SEAT_ALLOWANCE_DECISION;
  }
  if (decision !== 'acquired') {
    const refusal = await planLimitRefusal(decision, {
      db: input.db,
      userId: input.userId,
      planTier: input.planTier,
      model: input.model,
      caps,
    });
    // Before migration 0517 an unbooked hold answered 'unavailable' and left its
    // request row under this key, so that answer is not retried here.
    if (refusal.code === 'billing_unavailable') logUnbookedHold('reservation', input.userId, row);
    throw refusal;
  }
  await attributeToScheduleRun(input.db, input.userId, idempotencyKey);
  await attributeToApiKey(input.db, input.userId, idempotencyKey, input.apiKeyId);
  await attributeToConversation(input.db, input.userId, idempotencyKey, input.conversationId);
  await recordReservedMeteredUsage(input.db, input.userId, idempotencyKey, {
    ...input.reservedUsage,
    ...(input.quotaFeature ? { quotaFeature: input.quotaFeature } : {}),
  });
  const reservedMicrousd = ledgerAmount(row['estimated_cost_microusd']);
  if (
    row['request_status'] !== 'reserved' ||
    typeof row['lease_token'] !== 'string' ||
    reservedMicrousd === null
  ) {
    throw new ManagedUsageRequestError(
      'Managed usage billing returned an invalid reservation.',
      503,
      'billing_protocol_error',
    );
  }

  return {
    db: input.db,
    userId: input.userId,
    idempotencyKey,
    requestHash: input.requestHash,
    leaseToken: row['lease_token'],
    estimatedCostMicrousd: reservedMicrousd,
    estimatedCostCents: ledgerCentsFromMicrousd(reservedMicrousd),
    provider: input.provider,
    model: input.model,
    routeId: buildRouteId(input.provider, input.model),
    fundedByUsageCredits:
      input.funding === 'extra_usage' ||
      (await reservedOnUsageCredits(input.db, input.userId, idempotencyKey)),
    ...(input.quotaFeature ? { quotaFeature: input.quotaFeature } : {}),
    ...(input.attribution ? { attribution: input.attribution } : {}),
    ...(artifactSubjectKey ? { artifactSubjectKey } : {}),
    unchargedDayMicrousd: unchargedDayMicrousd(allowance),
  };
}

async function reservedOnUsageCredits(
  db: DatabaseAdapter,
  userId: string,
  idempotencyKey: string,
): Promise<boolean> {
  try {
    const [row] = await db.query<{ is_overage: boolean | null }>(
      `select is_overage from public.managed_usage_requests
        where user_id = $1 and idempotency_key = $2
        limit 1`,
      [userId, idempotencyKey],
    );
    return row?.is_overage === true;
  } catch (error) {
    logger.warn(
      { error, userId, idempotencyKey },
      'Whether usage credits fund this request could not be read; no notice is sent',
    );
    return false;
  }
}

/**
 * A step the organization hook (0436) declined is stored with the hook's error
 * code, and a replay of that step reports it as `declined`. The error code
 * still names the organization decision, so the replay gets the same answer.
 */
const ORGANIZATION_DECISION_BY_ERROR_CODE: ReadonlyMap<string, string> = new Map([
  ['ORGANIZATION_SPEND_CEILING_REACHED', 'organization_spend_cap'],
  ['ORGANIZATION_ACTIVATION_LIMIT_REACHED', 'organization_activation_limit'],
  ['ORGANIZATION_BILLING_RESTRICTED', 'organization_billing_restricted'],
]);

function providerStepDecision(row: Record<string, unknown>): string {
  const decision = typeof row['extension_decision'] === 'string' ? row['extension_decision'] : '';
  const errorCode = typeof row['error_code'] === 'string' ? row['error_code'] : null;
  if (decision === 'declined' && errorCode) {
    return ORGANIZATION_DECISION_BY_ERROR_CODE.get(errorCode) ?? decision;
  }
  return decision;
}

interface StepReservationInput {
  reservation: ManagedUsageRequestReservation;
  operationKey: string;
  planTier: string;
  isFlagship: boolean;
}

export async function reserveManagedUsageProviderStep(
  input: StepReservationInput & {
    /**
     * What the request has spent so far at the billed price, from the provider
     * calls that have returned. Recorded before the step is admitted, so the
     * rolling windows count the turn at this spend instead of its step holds.
     * Omitted, the turn's holds count.
     */
    observedCostMicrousd?: number;
  } & ManagedUsageAmount,
): Promise<ManagedUsageProviderStepReservation> {
  const stepMicrousd = resolveEstimatedMicrousd(input);
  assertStepReservation(input.operationKey, [stepMicrousd]);
  if (input.observedCostMicrousd !== undefined) {
    await recordManagedUsageObservedCost(input.reservation, input.observedCostMicrousd);
  }
  const booked = await bookProviderStep(
    input,
    input.reservation.artifactSubjectKey
      ? 'extend_artifact_runtime_usage_provider_step_microusd'
      : 'extend_managed_usage_request_provider_step_microusd',
    [stepMicrousd],
  );
  return booked.reservation;
}

export interface StepToCover extends StepReservationInput {
  /** The run's spend as far as the caller knows it; the ledger keeps the highest it was told. */
  spentMicrousd: number;
  /** What the step is expected to cost. That is held, or what is left when it is less. */
  expectedMicrousd: number;
  /** The least the room has to cover for the step to run. */
  minimumMicrousd: number;
  /** The run was admitted to finish: no window and no spent month refuses it any more. */
  hasToFinish: boolean;
}

/**
 * Holds what the next step of a run is expected to cost, on top of what the run
 * has spent, and answers what the step may use of the hold. The ledger compares
 * both with the hold it has on the request, so the answer is the same after a
 * handover to a new process, a pause or a restart.
 */
export async function coverManagedUsageStep(
  input: StepToCover,
): Promise<ManagedUsageProviderStepReservation & { availableMicrousd: number }> {
  const expected = Math.ceil(input.expectedMicrousd);
  const amounts = [
    Math.ceil(input.spentMicrousd),
    expected,
    Math.min(expected, Math.ceil(input.minimumMicrousd)),
  ];
  assertStepReservation(input.operationKey, amounts);
  const { reservation, row } = await bookProviderStep(
    input,
    'cover_managed_usage_step_microusd',
    amounts,
    input.hasToFinish,
  );
  return { ...reservation, availableMicrousd: ledgerAmount(row['available_microusd']) ?? 0 };
}

function assertStepReservation(operationKey: string, amounts: readonly number[]): void {
  if (
    PROVIDER_OPERATION_KEY_PATTERN.test(operationKey) &&
    amounts.every((amount) => Number.isSafeInteger(amount) && amount >= 0)
  ) {
    return;
  }
  throw new ManagedUsageRequestError(
    'Managed usage provider-step reservation is invalid.',
    503,
    'billing_protocol_error',
  );
}

async function bookProviderStep(
  input: StepReservationInput,
  functionName:
    | 'extend_managed_usage_request_provider_step_microusd'
    | 'extend_artifact_runtime_usage_provider_step_microusd'
    | 'cover_managed_usage_step_microusd',
  amounts: readonly number[],
  hasToFinish?: boolean,
): Promise<{
  reservation: ManagedUsageProviderStepReservation;
  row: Record<string, unknown>;
}> {
  const reservation = input.reservation;
  const allowance = await resolveReservationAllowance(
    reservation.db,
    reservation.userId,
    input.planTier,
  );
  const caps = await resolvePromotionalCaps({
    userId: reservation.userId,
    planTier: input.planTier,
    workload: reservation.attribution?.workload ?? null,
    isFlagship: input.isFlagship,
    caps: {
      session: getPlanSessionUsageCapMicrousd(allowance),
      weekly: getPlanWeeklyUsageCapMicrousd(allowance),
      flagshipWeekly: getPlanFlagshipWeeklyUsageCapMicrousd(allowance),
    },
  });
  const args: Array<[value: unknown, type: string]> = [
    [reservation.userId, 'text'],
    [reservation.idempotencyKey, 'text'],
    [reservation.requestHash, 'text'],
    [reservation.leaseToken, 'text'],
    [input.operationKey, 'text'],
    ...amounts.map((amount): [unknown, string] => [amount, 'bigint']),
    [caps.session, 'bigint'],
    [caps.weekly, 'bigint'],
    [caps.flagshipWeekly, 'bigint'],
    [input.isFlagship, 'boolean'],
    ...(hasToFinish === undefined ? [] : [[hasToFinish, 'boolean'] satisfies [boolean, string]]),
  ];
  if (reservation.artifactSubjectKey) {
    args.push(
      [reservation.artifactSubjectKey, 'text'],
      [ROLLING_SESSION_WINDOW_HOURS, 'integer'],
      [getArtifactRuntimeUsageLimits(allowance).capMicrousd, 'bigint'],
    );
  }
  const wrapped = withPlanBreakerAllowance(
    `select * from public.${functionName}(${args
      .map(([, type], index) => `$${index + 1}::${type}`)
      .join(', ')})`,
    args.map(([value]) => value),
    legitimateDailySpendMicrousd(allowance, caps),
  );
  const row = await queryOne(reservation.db, wrapped.sql, wrapped.params, {
    retryLockConflict: true,
  });

  const decision = providerStepDecision(row);
  if (decision !== 'covered' && decision !== 'extended' && decision !== 'already_extended') {
    if (decision === 'declined' && reservation.fundedByUsageCredits) {
      throw usageCreditsSpentError('mid_turn');
    }
    const refusal = await planLimitRefusal(decision, {
      db: reservation.db,
      userId: reservation.userId,
      planTier: input.planTier,
      model: reservation.model,
      caps,
    });
    if (refusal.code === 'billing_unavailable') {
      logUnbookedHold('provider_step', reservation.userId, row);
    }
    throw refusal;
  }
  const reservedMicrousd = ledgerAmount(row['estimated_cost_microusd']);
  if (row['request_status'] !== 'provider_started' || reservedMicrousd === null) {
    throw new ManagedUsageRequestError(
      'Managed usage billing returned an invalid provider-step reservation.',
      503,
      'billing_protocol_error',
    );
  }

  reservation.estimatedCostMicrousd = reservedMicrousd;
  reservation.estimatedCostCents = ledgerCentsFromMicrousd(reservedMicrousd);
  return {
    reservation: {
      operationResult: decision,
      estimatedCostMicrousd: reservedMicrousd,
      estimatedCostCents: reservation.estimatedCostCents,
    },
    row,
  };
}

/**
 * Records the request's spend so far. The figure only rises in the ledger. A
 * request no longer in flight answers `conflict`, which the step admission that
 * follows reports in its own terms. A failed write throws: the windows would
 * otherwise count a stale, lower spend.
 */
async function recordManagedUsageObservedCost(
  reservation: ManagedUsageRequestReservation,
  observedCostMicrousd: number,
): Promise<void> {
  const observed = Math.ceil(observedCostMicrousd);
  if (!Number.isFinite(observed) || observed < 0) {
    throw new ManagedUsageRequestError(
      'Managed usage spend report is invalid.',
      503,
      'billing_protocol_error',
    );
  }
  if (!(await ledgerRecordsSpend(reservation.db))) return;
  await queryOne(
    reservation.db,
    `select * from public.record_managed_usage_observed_cost_microusd(
      $1::text, $2::text, $3::text, $4::text, $5::bigint
    )`,
    [
      reservation.userId,
      reservation.idempotencyKey,
      reservation.requestHash,
      reservation.leaseToken,
      observed,
    ],
  );
}

/**
 * Records what a single-call turn spent once its provider call has returned,
 * before finalization: if the turn is lost after the provider billed it, lease
 * recovery (0431) settles this figure instead of refunding the whole hold.
 * Multi-step turns record the same figure at each step admission.
 */
export function recordManagedUsageSpend(
  reservation: ManagedUsageRequestReservation,
  spentMicrousd: number,
): Promise<void> {
  return recordManagedUsageObservedCost(reservation, spentMicrousd);
}

async function transition(
  reservation: ManagedUsageRequestReservation,
  functionName: 'mark_managed_usage_provider_started' | 'mark_managed_usage_client_delivered',
): Promise<void> {
  const row = await queryOne(
    reservation.db,
    `select * from public.${functionName}($1::text, $2::text, $3::text, $4::text)`,
    [
      reservation.userId,
      reservation.idempotencyKey,
      reservation.requestHash,
      reservation.leaseToken,
    ],
  );
  if (row['operation_result'] !== 'updated' && row['operation_result'] !== 'already_updated') {
    throw new ManagedUsageRequestError(
      'Managed usage lifecycle transition was rejected.',
      409,
      'billing_state_conflict',
    );
  }
}

export function markManagedUsageProviderStarted(
  reservation: ManagedUsageRequestReservation,
): Promise<void> {
  return transition(reservation, 'mark_managed_usage_provider_started');
}

export function markManagedUsageClientDelivered(
  reservation: ManagedUsageRequestReservation,
): Promise<void> {
  return transition(reservation, 'mark_managed_usage_client_delivered');
}

/**
 * Recovery refunded the reservation because the lease expired, then the turn
 * delivered anyway. The user has the work; without this the company pays the
 * provider and bills nothing. A separate durable settlement is the only way to
 * charge it, because the request's own finalization key is already consumed.
 *
 * It carries no managed-usage `type`, so `enqueue_credit_settlement` routes it
 * down the ordinary deduction path rather than the lifecycle helper, whose
 * idempotency keys are derived from the request id and already spent.
 */
async function settleLateManagedUsage(
  input: ManagedUsageRequestReservation & { outcome: 'completed' | 'failed' },
  amountMicrousd: number,
): Promise<CreditSettlementResult | null> {
  try {
    const result = await CreditService.settleCreditsDurably(
      {
        userId: input.userId,
        amountMicrousd,
        description: 'Managed usage late settlement after recovery',
        metadata: {
          idempotency_key: input.idempotencyKey,
          request_hash: input.requestHash,
          is_late_settlement: true,
          ...(input.quotaFeature ? { quotaFeature: input.quotaFeature } : {}),
        },
        idempotencyKey: CreditService.generateIdempotencyKey(
          input.userId,
          'reconciliation',
          `${input.idempotencyKey}:late`,
        ),
      },
      input.db,
    );
    if (!result.success) {
      logger.error(
        {
          event: 'managed_usage_late_settlement_rejected',
          userId: input.userId,
          idempotencyKey: input.idempotencyKey,
          amountMicrousd,
          code: result.code ?? null,
          settlementStatus: result.status,
        },
        'Late settlement for a recovered managed usage turn was rejected; the cost stays absorbed',
      );
    }
    return result;
  } catch (error) {
    logger.error(
      {
        event: 'managed_usage_late_settlement_failed',
        error,
        userId: input.userId,
        idempotencyKey: input.idempotencyKey,
        amountMicrousd,
      },
      'Late settlement for a recovered managed usage turn could not be enqueued',
    );
    return null;
  }
}

/** Cost-of-goods rows for provider spend the user was not charged for; kept apart from `managed_usage:` reconciliation. */
export const ABSORBED_MANAGED_USAGE_COST_SOURCE_PREFIX = 'absorbed_managed_usage:';

/** Why provider spend for a turn was absorbed rather than charged. */
export type AbsorbedManagedUsageReason =
  | 'provider_failed'
  | 'attempt_retried'
  | 'attempt_rotated'
  | 'attempt_abandoned'
  | 'artifact_repair'
  | 'superseded_execution'
  | 'process_lost';

export interface AbsorbedManagedUsageInput {
  /** The turn the spend belongs to; only its identity is used, never its lease. */
  reservation: Pick<
    ManagedUsageRequestReservation,
    | 'db'
    | 'userId'
    | 'idempotencyKey'
    | 'requestHash'
    | 'provider'
    | 'model'
    | 'routeId'
    | 'attribution'
  >;
  /** One provider attempt of the turn, unique within it; booking it twice grants it once. */
  attemptRef: string;
  /** An {@link AbsorbedManagedUsageReason}, or the finer reason a failed turn reports. */
  reason: string;
  /** What the attempt cost the company, an estimate when the provider reported nothing. */
  providerCostMicrousd: number;
  provider?: string;
  model?: string | null;
  usage?: Record<string, unknown>;
  /** Kept for the turn-failure row, whose reference predates attempt references. */
  sourceRef?: string;
}

export interface AbsorbedManagedUsageBooking {
  grantedMicrousd: number;
  beyondCapMicrousd: number;
  outcome: string;
}

/**
 * Books provider spend AGI pays for and never charges: the turn's hold caps
 * the total across every process that writes it (0444), and the row records
 * the booked amount with what the cap left out in its metadata. Never throws:
 * a turn is not failed by its own cost accounting.
 */
export async function recordAbsorbedManagedUsage(
  input: AbsorbedManagedUsageInput,
): Promise<AbsorbedManagedUsageBooking | null> {
  const requested = Math.max(0, Math.round(input.providerCostMicrousd));
  if (!Number.isFinite(requested) || requested <= 0) return null;
  const { reservation } = input;
  let booking: AbsorbedManagedUsageBooking;
  try {
    const row = await queryOne(
      reservation.db,
      `select * from public.book_managed_usage_absorbed_cost_microusd(
        $1::text, $2::text, $3::text, $4::text, $5::bigint
      )`,
      [
        reservation.userId,
        reservation.idempotencyKey,
        reservation.requestHash,
        input.attemptRef,
        requested,
      ],
    );
    const outcome = typeof row['operation_result'] === 'string' ? row['operation_result'] : '';
    if (outcome === 'already_booked') return { grantedMicrousd: 0, beyondCapMicrousd: 0, outcome };
    const granted = ledgerAmount(row['granted_microusd']) ?? 0;
    booking = { grantedMicrousd: granted, beyondCapMicrousd: requested - granted, outcome };
  } catch (error) {
    // Without the cap the spend is still the company's; recording it uncapped
    // keeps it visible rather than losing it.
    logger.error(
      {
        event: 'managed_usage_absorbed_cap_unavailable',
        error,
        userId: reservation.userId,
        idempotencyKey: reservation.idempotencyKey,
        attemptRef: input.attemptRef,
        requestedMicrousd: requested,
      },
      'Absorbed provider spend could not be booked against its cap; recorded uncapped',
    );
    booking = { grantedMicrousd: requested, beyondCapMicrousd: 0, outcome: 'cap_unchecked' };
  }
  if (booking.beyondCapMicrousd > 0) {
    logger.warn(
      {
        event: 'managed_usage_absorbed_capped',
        userId: reservation.userId,
        idempotencyKey: reservation.idempotencyKey,
        attemptRef: input.attemptRef,
        reason: input.reason,
        grantedMicrousd: booking.grantedMicrousd,
        beyondCapMicrousd: booking.beyondCapMicrousd,
      },
      'Absorbed provider spend for this turn reached its hold; the rest is kept in metadata',
    );
  }
  if (booking.grantedMicrousd <= 0 && booking.beyondCapMicrousd <= 0) return booking;
  const provider = input.provider ?? reservation.provider ?? 'unknown';
  const model = input.model ?? reservation.model ?? null;
  const attribution = Object.fromEntries(
    Object.entries(normalizeUsageAttribution(reservation.attribution)).filter(([, value]) => value),
  ) as UsageAttribution;
  await recordSettledProviderCost({
    userId: reservation.userId,
    provider,
    model,
    routeId: buildRouteId(provider, model),
    actualCostCents: ledgerCentsFromMicrousd(booking.grantedMicrousd),
    providerEstimatedCostMicrousd: booking.grantedMicrousd,
    customerCanonicalMicrousd: 0,
    sourceRef:
      input.sourceRef ??
      `${ABSORBED_MANAGED_USAGE_COST_SOURCE_PREFIX}${reservation.userId}:${reservation.idempotencyKey}:${reservation.requestHash}:${input.attemptRef}`,
    taskOutcome: 'undelivered',
    taskRef: reservation.requestHash,
    usage: {
      ...(input.usage ?? {}),
      absorbedReason: input.reason,
      absorbedAttemptRef: input.attemptRef,
      ...(booking.beyondCapMicrousd > 0
        ? { absorbedBeyondCapMicrousd: booking.beyondCapMicrousd }
        : {}),
      ...attribution,
    },
    ...attribution,
  });
  return booking;
}

/**
 * What the ledger actually collected for a completed request. A settlement
 * refused terminally leaves the hold as the charge. One that found less than the
 * call cost took what was there and recorded the rest on its row.
 */
function collectedCharge(input: {
  operationResult: unknown;
  requestStatus: unknown;
  settlementStatus: unknown;
  settledCostMicrousd: number;
  heldMicrousd: number;
  shortfallMicrousd: number;
}): { collectedMicrousd: number; uncollectedMicrousd: number } {
  if (
    input.operationResult === 'finalized' &&
    input.requestStatus === 'completed' &&
    input.settlementStatus === 'terminal'
  ) {
    return {
      collectedMicrousd: input.heldMicrousd,
      uncollectedMicrousd: Math.max(0, input.settledCostMicrousd - input.heldMicrousd),
    };
  }
  return {
    collectedMicrousd: input.settledCostMicrousd - input.shortfallMicrousd,
    uncollectedMicrousd: input.shortfallMicrousd,
  };
}

/** What a settled call cost above everything the account had left. Asked only of one above its hold. */
async function readSettlementShortfall(
  input: ManagedUsageRequestReservation,
  settledCostMicrousd: number,
): Promise<number> {
  if (settledCostMicrousd <= estimateMicrousdOf(input)) return 0;
  const [row] = await input.db.query<{ uncollected: string | number | null }>(
    `select (transaction_row.metadata->>'uncollected_microusd')::bigint as uncollected
       from public.managed_usage_requests request_row
       join public.credit_transactions transaction_row
         on transaction_row.user_id = request_row.user_id
        and transaction_row.metadata->>'idempotency_key' = 'managed-final:' || request_row.id::text
      where request_row.user_id = $1 and request_row.idempotency_key = $2`,
    [input.userId, input.idempotencyKey],
  );
  return ledgerAmount(row?.uncollected) ?? 0;
}

export interface ManagedUsageSettlement extends ManagedUsageRequestReservation {
  outcome: 'completed' | 'failed';
  /**
   * What the user is billed: the model's official price for the usage.
   * `*Cents` is the deprecated alias, scaled by 10,000.
   */
  actualCostMicrousd?: number;
  actualCostCents?: number;
  /** What the served route cost the company; defaults to the billed amount. */
  providerCostMicrousd?: number;
  providerCostCents?: number;
  /** The cost the provider itself reported for this call, when its response carried one. */
  providerReportedCostMicrousd?: number;
  usage?: Record<string, unknown>;
  attempt?: GenerationAttempt | null;
  /**
   * What a failed turn still cost the company: the provider billed tokens it
   * produced before failing. The user is charged nothing for it while the
   * account's day has room (`uncharged-day.ts`); it is then recorded as
   * absorbed cost of goods under `absorbedReason`.
   */
  absorbedProviderCostMicrousd?: number;
  absorbedReason?: string;
  /** The provider or the platform failed by itself, so the day's allowance never charges the turn. */
  neverCharged?: boolean;
  /** The user stopped the turn: what it consumed is charged, and its cost row says stopped, not delivered. */
  stopped?: boolean;
}

/** What earlier attempts of a turn were booked as absorbed for (0444). Unread, the turn counts alone. */
async function readAbsorbedSoFar(input: ManagedUsageRequestReservation): Promise<number> {
  try {
    const [row] = await input.db.query<{ absorbed_cost_microusd: string | number | null }>(
      `select absorbed_cost_microusd from public.managed_usage_requests
        where user_id = $1 and idempotency_key = $2`,
      [input.userId, input.idempotencyKey],
    );
    return ledgerAmount(row?.absorbed_cost_microusd) ?? 0;
  } catch (error) {
    logger.warn({ error }, '[managed-usage] the absorbed attempts of a turn could not be read');
    return 0;
  }
}

/**
 * The charge of a turn that would go uncharged and finds the account's day
 * spent: what it really cost, and never more than its hold.
 */
async function chargeOverUnchargedDay(input: ManagedUsageSettlement): Promise<number | null> {
  const costMicrousd = Math.round(input.absorbedProviderCostMicrousd ?? 0);
  if (input.outcome !== 'failed' || !(costMicrousd > 0)) return null;
  const uncharged = await staysUncharged({
    userId: input.userId,
    turnId: managedTurnId(input),
    costMicrousd: costMicrousd + (await readAbsorbedSoFar(input)),
    allowanceMicrousd: input.unchargedDayMicrousd ?? unchargedDayMicrousd('free'),
    neverCharged: input.neverCharged === true || input.secondTry === true,
  });
  return uncharged ? null : Math.min(costMicrousd, estimateMicrousdOf(input));
}

export async function finalizeManagedUsageRequest(
  asked: ManagedUsageSettlement,
): Promise<ManagedUsageFinalization> {
  try {
    return await settleManagedUsageRequest(asked);
  } finally {
    if (asked.secondTry) {
      await endSecondTry({ userId: asked.userId, requestId: asked.idempotencyKey });
    }
  }
}

async function settleManagedUsageRequest(
  asked: ManagedUsageSettlement,
): Promise<ManagedUsageFinalization> {
  const overDayMicrousd = await chargeOverUnchargedDay(asked);
  const input: ManagedUsageSettlement =
    overDayMicrousd === null
      ? asked
      : {
          ...asked,
          outcome: 'completed',
          actualCostMicrousd: overDayMicrousd,
          providerCostMicrousd: asked.absorbedProviderCostMicrousd,
          absorbedProviderCostMicrousd: 0,
          attempt: asked.attempt === undefined ? { outcome: asked.outcome } : asked.attempt,
          usage: { ...asked.usage, accounting: 'charged_over_uncharged_day' },
        };
  endCreditCall(input);
  const billedMicrousd =
    input.actualCostMicrousd !== undefined
      ? Math.round(input.actualCostMicrousd)
      : microusdFromLedgerCents(input.actualCostCents ?? 0);
  const providerSuppliedMicrousd =
    input.providerCostMicrousd !== undefined
      ? Math.round(input.providerCostMicrousd)
      : input.providerCostCents !== undefined
        ? microusdFromLedgerCents(input.providerCostCents)
        : undefined;
  const actualCostMicrousd = input.outcome === 'failed' ? 0 : Math.max(0, billedMicrousd);
  const providerCostMicrousd =
    input.outcome === 'failed' ? 0 : Math.max(0, providerSuppliedMicrousd ?? actualCostMicrousd);
  const attribution = Object.fromEntries(
    Object.entries(normalizeUsageAttribution(input.attribution)).filter(([, value]) => value),
  ) as UsageAttribution;
  const attributedUsage = { ...(input.usage ?? {}), ...attribution };
  const quotaTaggedUsage = input.quotaFeature
    ? { ...attributedUsage, quotaFeature: input.quotaFeature }
    : attributedUsage;
  const servedRoute = resolveServedRouteFromObservations(quotaTaggedUsage);
  const usage = servedRoute
    ? {
        ...quotaTaggedUsage,
        servedProvider: servedRoute.provider,
        servedModel: servedRoute.model,
        servedRouteId: servedRoute.routeId,
        reservedProvider: input.provider ?? null,
        reservedModel: input.model ?? null,
        reservedRouteId: input.routeId ?? buildRouteId(input.provider, input.model),
      }
    : quotaTaggedUsage;
  const row = await queryOne(
    input.db,
    `select * from public.finalize_managed_usage_request_microusd(
      $1::text, $2::text, $3::text, $4::text, $5::text, $6::bigint, $7::jsonb
    )`,
    [
      input.userId,
      input.idempotencyKey,
      input.requestHash,
      input.leaseToken,
      input.outcome,
      actualCostMicrousd,
      JSON.stringify(usage),
    ],
    { retryLockConflict: true },
  );

  const requestStatus = row['request_status'];
  const operationResult = row['operation_result'];
  const settlementStatus = row['settlement_status'];
  if (
    (requestStatus !== 'completed' &&
      requestStatus !== 'released' &&
      requestStatus !== 'outcome_unknown') ||
    (operationResult !== 'finalized' && operationResult !== 'already_finalized') ||
    (settlementStatus !== null &&
      settlementStatus !== undefined &&
      settlementStatus !== 'succeeded' &&
      settlementStatus !== 'pending' &&
      settlementStatus !== 'terminal')
  ) {
    throw new ManagedUsageRequestError(
      'Managed usage billing returned an invalid finalization.',
      503,
      'billing_protocol_error',
    );
  }

  const settledCostMicrousd = ledgerAmount(row['actual_cost_microusd']) ?? actualCostMicrousd;
  const settledCostCents = ledgerCentsFromMicrousd(settledCostMicrousd);

  if (input.attempt !== null) {
    await recordAttemptOutcome(input, input.attempt ?? { outcome: input.outcome });
  }

  // The request fingerprint is the task identity: a regenerated turn sends the
  // same payload and hashes the same, so the ledger can separate what the first
  // attempt cost from what repeating it cost.
  const settledTaskOutcome =
    requestStatus === 'completed'
      ? input.stopped === true
        ? 'stopped'
        : 'delivered'
      : requestStatus === 'outcome_unknown'
        ? 'undelivered'
        : null;

  // AGI-1. `already_finalized` against an `outcome_unknown` row is recovery
  // having reclaimed a turn that was in fact still running: the user was
  // refunded, the provider was not. Nothing branched on this status, so the
  // absorbed cost was invisible. Recording it under the same source ref the
  // delivered path uses keeps the COGS ledger honest, and `billedCents` is
  // already zero for an undelivered outcome, so no user is charged twice.
  if (operationResult === 'already_finalized' && requestStatus === 'outcome_unknown') {
    // Recovery (0431) already settled the spend the turn recorded, as the row's
    // actual cost; only what the turn cost beyond it is still owed.
    const recoveredMicrousd = ledgerAmount(row['actual_cost_microusd']) ?? 0;
    const lateMicrousd = Math.max(0, actualCostMicrousd - recoveredMicrousd);
    const lateSettlement =
      input.outcome === 'completed' && lateMicrousd > 0
        ? await settleLateManagedUsage(input, lateMicrousd)
        : null;

    logger.error(
      {
        event: 'managed_usage_finalize_after_recovery',
        userId: input.userId,
        idempotencyKey: input.idempotencyKey,
        provider: servedRoute?.provider ?? input.provider ?? 'unknown',
        model: servedRoute?.model ?? input.model ?? null,
        actualCostMicrousd,
        providerCostMicrousd,
        lateSettlementStatus: lateSettlement?.status ?? 'not_attempted',
        lateSettlementSucceeded: lateSettlement?.success ?? false,
      },
      lateSettlement?.success === true
        ? 'Managed usage turn completed after its lease was recovered; the delivered work was settled late'
        : 'Managed usage turn completed after its lease was recovered; provider cost absorbed and nothing billed',
    );
  }

  const recordsProviderCost =
    operationResult === 'finalized' ||
    (operationResult === 'already_finalized' && requestStatus === 'outcome_unknown');

  if (settledTaskOutcome !== null && recordsProviderCost) {
    if (operationResult === 'already_finalized') {
      const canonicalRef = `managed_usage:${input.userId}:${input.idempotencyKey}:${input.requestHash}`;
      await supersedeRecoveryCostEstimates({
        userId: input.userId,
        sourceRefs: [
          canonicalRef,
          `${ABSORBED_MANAGED_USAGE_COST_SOURCE_PREFIX}${input.userId}:${input.idempotencyKey}:${input.requestHash}:lease_recovery`,
        ],
      });
    }
    const providerEstimatedMicrousd =
      providerSuppliedMicrousd === undefined ? settledCostMicrousd : providerCostMicrousd;
    const collection = collectedCharge({
      operationResult,
      requestStatus,
      settlementStatus,
      settledCostMicrousd,
      heldMicrousd: estimateMicrousdOf(input),
      shortfallMicrousd:
        settlementStatus === 'succeeded'
          ? await readSettlementShortfall(input, settledCostMicrousd)
          : 0,
    });
    if (collection.uncollectedMicrousd > 0) {
      logger.error(
        {
          event: 'managed_usage_shortfall_uncollected',
          userId: input.userId,
          idempotencyKey: input.idempotencyKey,
          settledCostMicrousd,
          collectedMicrousd: collection.collectedMicrousd,
          uncollectedMicrousd: collection.uncollectedMicrousd,
          errorCode: row['error_code'] ?? null,
        },
        'Managed usage cost above its hold could not be charged; the shortfall is recorded as absorbed',
      );
    }
    await recordSettledProviderCost({
      userId: input.userId,
      provider: servedRoute?.provider ?? input.provider ?? 'unknown',
      model: servedRoute?.model ?? input.model ?? null,
      routeId: servedRoute?.routeId ?? input.routeId ?? buildRouteId(input.provider, input.model),
      actualCostCents: ledgerCentsFromMicrousd(providerEstimatedMicrousd),
      providerEstimatedCostMicrousd: providerEstimatedMicrousd,
      ...(input.providerReportedCostMicrousd !== undefined
        ? { providerReportedCostMicrousd: Math.round(input.providerReportedCostMicrousd) }
        : {}),
      customerCanonicalMicrousd: collection.collectedMicrousd,
      sourceRef: `managed_usage:${input.userId}:${input.idempotencyKey}:${input.requestHash}`,
      taskOutcome: settledTaskOutcome,
      taskRef: input.requestHash,
      usage:
        collection.uncollectedMicrousd > 0
          ? {
              ...usage,
              uncollectedMicrousd: collection.uncollectedMicrousd,
              uncollectedReason:
                settlementStatus === 'terminal'
                  ? 'settlement_refused_above_hold'
                  : 'balance_short_of_cost',
            }
          : usage,
      ...attribution,
    });
  }

  const absorbedMicrousd = Math.max(0, Math.round(input.absorbedProviderCostMicrousd ?? 0));
  if (operationResult === 'finalized' && requestStatus === 'released' && absorbedMicrousd > 0) {
    await recordAbsorbedManagedUsage({
      reservation: input,
      attemptRef: 'turn-failed',
      reason: input.absorbedReason ?? 'provider_failed',
      providerCostMicrousd: absorbedMicrousd,
      provider: servedRoute?.provider ?? input.provider ?? 'unknown',
      model: servedRoute?.model ?? input.model ?? null,
      usage,
      sourceRef: `${ABSORBED_MANAGED_USAGE_COST_SOURCE_PREFIX}${input.userId}:${input.idempotencyKey}:${input.requestHash}`,
    });
  }

  if (operationResult === 'finalized' && settledCostMicrousd > 0) {
    maybeTriggerAutoReload(input.userId);
  }

  return {
    requestStatus,
    operationResult,
    settlementStatus: settlementStatus ?? null,
    actualCostMicrousd: settledCostMicrousd,
    actualCostCents: settledCostCents,
  };
}

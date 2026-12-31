import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { getProviderPurchaseRates } from '@agiworkforce/model-registry';
import {
  centsFromMicrousdCeil,
  creditsFromMicrousd,
  microusdFromCents,
  resolveFeatureRate,
  type RateCardFeature,
} from '@agiworkforce/types';
import { getNeonDb } from '@/lib/server/neon-db';
import { mergeJsonbObjectSql } from '@/lib/server/jsonb-object-merge';
import type { NormalizedBalanceEntry, NormalizedCostActivity } from '@/lib/server/payments/domain';
import { logger } from '@/lib/logger';
import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';
import { resolveEnterpriseFundingOrganizationId } from '@/lib/services/enterprise-funding-organization';
import { normalizeUsageAttribution, type UsageAttribution } from '@/lib/billing/usage-attribution';
import { normalizePromptStamps } from '@/lib/prompts/prompt-stamp';
import { trackMeteredCapability } from '@/lib/server/product-analytics';
import { DOWNLOAD_ALLOWANCE_EXEMPT_KEY } from '@/lib/services/infrastructure-cost';
import type { FundingClass } from '@/lib/billing/funding-class';
import {
  PURCHASE_ADDED_CENTS_KEY,
  PURCHASE_FEE_KEY,
  PURCHASE_TAX_KEY,
  costMicrousdSql,
  usageCostMicrousdSql,
} from '@/lib/services/provider-purchase-costs';

export const COGS_CAPABILITIES = [
  'chat',
  'image',
  'video',
  'transcription',
  'voice',
  'embedding',
  'computer_use',
  'sandbox',
  'tool',
  'storage',
  'database',
  'vector',
  'notification',
  'email',
  'egress',
  'connector',
  'artifact',
  'decision',
  'hosting',
  'auth',
  'cache',
  'observability',
] as const;

export const COGS_UNIT_BASES = [
  'token',
  'image',
  'second',
  'minute',
  'request',
  'gibibyte',
  'gibibyte_month',
  'active_user_month',
] as const;

export const COGS_ADJUSTMENT_KINDS = [
  'stripe_fee',
  'refund',
  'chargeback',
  'chargeback_reserve',
  'discount',
  'support_adjustment',
  'tax',
  'store_commission',
] as const;

export const COGS_ADJUSTMENT_ATTRIBUTION_KINDS = ['subscription', 'top_up'] as const;

/**
 * `stopped`: the user stopped the task and what it consumed was charged. It is
 * neither delivered work nor cost AGI absorbed (`undelivered`).
 */
export const COGS_TASK_OUTCOMES = ['delivered', 'undelivered', 'stopped'] as const;

export type CogsCapability = (typeof COGS_CAPABILITIES)[number];
export type CogsUnitBasis = (typeof COGS_UNIT_BASES)[number];
export type CogsAdjustmentKind = (typeof COGS_ADJUSTMENT_KINDS)[number];
export type CogsAdjustmentAttributionKind = (typeof COGS_ADJUSTMENT_ATTRIBUTION_KINDS)[number];
export type CogsTaskOutcome = (typeof COGS_TASK_OUTCOMES)[number];

export interface TokenClassDimensions {
  cacheReadUnits: number;
  cacheWriteUnits: number;
  compactionSavedUnits: number;
  cacheSavingsCents: number;
  cacheWritePremiumCents: number;
}

export const COGS_RECONCILIATION_STATUSES = [
  'estimated',
  'provider_reported',
  'reconciled',
] as const;
export type CogsReconciliationStatus = (typeof COGS_RECONCILIATION_STATUSES)[number];

/**
 * The dimensions a margin question is sliced by, split out of `metadata` so a
 * query does not scan jsonb. Every field is optional: a caller that cannot
 * attribute one leaves the column null rather than writing a guess.
 */
export interface CostEventAttribution extends Omit<UsageAttribution, 'surface'> {
  /** Canonical customer charge in microUSD. Falls back to `resolveRetailCostCents` when omitted. */
  customerCanonicalMicrousd?: number | null;
  /** The same charge in cents, for callers that only hold cents. */
  customerCanonicalCents?: number | null;
  /** What the provider itself later reported, when a report is in hand. */
  providerReportedCostCents?: number | null;
  providerEstimatedCostMicrousd?: number | null;
  providerReportedCostMicrousd?: number | null;
  feature?: RateCardFeature | null;
  routeId?: string | null;
  surface?: string | null;
  inputTokens?: number | null;
  cachedTokens?: number | null;
  outputTokens?: number | null;
  reasoningTokens?: number | null;
  /** Manifest stamps (`id@version`) of every prompt the turn sent to the model. */
  promptIds?: readonly string[] | null;
  /** True when the answer was served from a cache and no provider call was made. */
  cacheHit?: boolean;
  /** What that cache hit did not spend, in microUSD. */
  avoidedCostMicrousd?: number | null;
  /** Who funds the cost (0441). Left null by a writer that does not know. */
  fundingClass?: FundingClass | null;
}

export interface ProviderCostEvent extends CostEventAttribution {
  userId?: string | null;
  organizationId?: string | null;
  /** The container the usage happened in, distinct from the plan that funds it. */
  workspaceId?: string | null;
  capability: CogsCapability;
  provider: string;
  model?: string | null;
  unitBasis: CogsUnitBasis;
  units: number;
  providerCostCents: number;
  billedCents: number;
  sourceRef: string;
  taskOutcome?: CogsTaskOutcome;
  taskRef?: string | null;
  metadata?: Record<string, unknown>;
  tokenClasses?: TokenClassDimensions;
}

export interface CogsAdjustmentAttribution {
  kind: CogsAdjustmentAttributionKind;
  ref: string;
}

export interface CogsAdjustment {
  userId?: string | null;
  kind: CogsAdjustmentKind;
  amountCents: number;
  currency?: string;
  sourceRef: string;
  occurredAt?: Date;
  metadata?: Record<string, unknown>;
  attribution?: CogsAdjustmentAttribution | null;
}

export interface CogsSummary {
  providerCostCents: number;
  billedCents: number;
  stripeFeeCents: number;
  refundCents: number;
  chargebackCents: number;
  chargebackReserveCents: number;
  discountCents: number;
  supportAdjustmentCents: number;
  taxCents: number;
  grossMarginCents: number;
  cacheReadUnits: number;
  cacheWriteUnits: number;
  compactionSavedUnits: number;
  cacheSavingsCents: number;
  cacheWritePremiumCents: number;
  storeCommissionCents: number;
  /** Provider cost of work nobody received: failed turns, failed searches, recovered turns that delivered nothing. */
  absorbedProviderCostCents: number;
  /** Charge above a hold that the ledger refused to collect; zero before 0430. */
  uncollectedCents: number;
}

export const SANDBOX_COMPUTE_OPERATION = 'e2b_sandbox_compute';

const CAPABILITY_BY_OPERATION: Record<string, CogsCapability> = {
  chat: 'chat',
  image: 'image',
  video: 'video',
  transcription: 'transcription',
  voice: 'voice',
  voice_live_session: 'voice',
  speech: 'voice',
  embeddings: 'embedding',
  embedding: 'embedding',
  computer_use: 'computer_use',
  sandbox: 'sandbox',
  [SANDBOX_COMPUTE_OPERATION]: 'sandbox',
  tool: 'tool',
  storage: 'storage',
  database: 'database',
  vector: 'vector',
  notification: 'notification',
  email: 'email',
  egress: 'egress',
  connector: 'connector',
  artifact: 'artifact',
  decision: 'decision',
  hosting: 'hosting',
  auth: 'auth',
  cache: 'cache',
  observability: 'observability',
};

const UNIT_BASIS_BY_CAPABILITY: Record<CogsCapability, CogsUnitBasis> = {
  chat: 'token',
  image: 'image',
  video: 'second',
  transcription: 'minute',
  voice: 'minute',
  embedding: 'token',
  computer_use: 'request',
  sandbox: 'minute',
  tool: 'request',
  storage: 'gibibyte_month',
  database: 'second',
  vector: 'request',
  notification: 'request',
  email: 'request',
  egress: 'gibibyte',
  connector: 'request',
  artifact: 'gibibyte_month',
  decision: 'token',
  hosting: 'active_user_month',
  auth: 'active_user_month',
  cache: 'active_user_month',
  observability: 'active_user_month',
};

const RATE_CARD_FEATURE_BY_CAPABILITY = {
  storage: 'object_storage_gib_month',
  database: 'database_compute_second',
  vector: 'vector_query_request',
  notification: 'notification_delivery_request',
  email: 'email_message_request',
  egress: 'network_egress_gib',
  connector: 'connector_call_request',
  artifact: 'artifact_storage_gib_month',
} as const satisfies Partial<Record<CogsCapability, RateCardFeature>>;

export type InfrastructureCogsCapability = keyof typeof RATE_CARD_FEATURE_BY_CAPABILITY;

export function infrastructureRateCardFeature(
  capability: InfrastructureCogsCapability,
): RateCardFeature {
  return RATE_CARD_FEATURE_BY_CAPABILITY[capability];
}

export function infrastructureCostMicrousd(
  capability: InfrastructureCogsCapability,
  units: number,
): number | null {
  if (!Number.isFinite(units) || units < 0) return null;
  const rate = resolveFeatureRate(RATE_CARD_FEATURE_BY_CAPABILITY[capability]);
  return rate.providerCogsMicrousd === null ? null : rate.providerCogsMicrousd * units;
}

function numeric(value: unknown): number | null {
  const parsed = typeof value === 'string' ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

export function resolveCogsCapability(usage: Record<string, unknown>): CogsCapability {
  const named = text(usage['operation']) ?? text(usage['type']) ?? text(usage['quotaFeature']);
  if (named === null) return 'chat';
  return CAPABILITY_BY_OPERATION[named] ?? 'chat';
}

export function resolveCogsUnits(
  capability: CogsCapability,
  usage: Record<string, unknown>,
): { unitBasis: CogsUnitBasis; units: number } {
  const unitBasis = UNIT_BASIS_BY_CAPABILITY[capability];
  switch (capability) {
    case 'image':
      return { unitBasis, units: numeric(usage['outputCount']) ?? 0 };
    case 'video':
      return { unitBasis, units: numeric(usage['durationSecs']) ?? 0 };
    case 'transcription':
      return {
        unitBasis,
        units: (numeric(usage['audioSeconds']) ?? numeric(usage['estimatedSeconds']) ?? 0) / 60,
      };
    case 'voice':
      return {
        unitBasis,
        units: (numeric(usage['billedSeconds']) ?? numeric(usage['sessionSeconds']) ?? 0) / 60,
      };
    case 'computer_use':
    case 'tool':
    case 'vector':
    case 'notification':
    case 'email':
    case 'connector':
      return { unitBasis, units: numeric(usage['requests']) ?? 1 };
    case 'sandbox':
      return { unitBasis, units: numeric(usage['sandboxMinutes']) ?? 0 };
    case 'storage':
    case 'artifact':
      return { unitBasis, units: numeric(usage['gibibyteMonths']) ?? 0 };
    case 'egress':
      return { unitBasis, units: numeric(usage['gibibytes']) ?? 0 };
    case 'database':
      return { unitBasis, units: numeric(usage['computeSeconds']) ?? 0 };
    case 'hosting':
    case 'auth':
    case 'cache':
    case 'observability':
      return { unitBasis, units: numeric(usage['activeUserMonths']) ?? 0 };
    default: {
      const input = numeric(usage['promptTokens']) ?? numeric(usage['inputTokens']) ?? 0;
      const output = numeric(usage['completionTokens']) ?? numeric(usage['outputTokens']) ?? 0;
      return { unitBasis, units: numeric(usage['totalTokens']) ?? input + output };
    }
  }
}

const NO_TOKEN_CLASSES: TokenClassDimensions = {
  cacheReadUnits: 0,
  cacheWriteUnits: 0,
  compactionSavedUnits: 0,
  cacheSavingsCents: 0,
  cacheWritePremiumCents: 0,
};

function centsForTokens(tokens: number, ratePerMtok: number): number {
  return Math.max(0, Math.round((tokens / 1_000_000) * ratePerMtok * 100));
}

interface ExtractedChatTokens {
  promptTokens: number;
  completionTokens: number;
  cacheReadTokens: number;
  cacheWriteTotalTokens: number;
  cacheWrite1hSubsetTokens: number;
  cacheWrite12hSubsetTokens: number;
  reasoningTokens: number;
  speed?: 'fast';
}

function extractChatTokens(usage: Record<string, unknown>): ExtractedChatTokens {
  return {
    promptTokens: numeric(usage['inputTokens']) ?? numeric(usage['promptTokens']) ?? 0,
    completionTokens: numeric(usage['outputTokens']) ?? numeric(usage['completionTokens']) ?? 0,
    cacheReadTokens:
      numeric(usage['cacheReadTokens']) ?? numeric(usage['cacheReadInputTokens']) ?? 0,
    cacheWriteTotalTokens:
      numeric(usage['cacheWriteTokens']) ?? numeric(usage['cacheCreationInputTokens']) ?? 0,
    cacheWrite1hSubsetTokens:
      numeric(usage['cacheWrite1hTokens']) ?? numeric(usage['cacheCreation1hInputTokens']) ?? 0,
    cacheWrite12hSubsetTokens:
      numeric(usage['cacheWrite12hTokens']) ?? numeric(usage['cacheCreation12hInputTokens']) ?? 0,
    reasoningTokens: numeric(usage['reasoningTokens']) ?? 0,
    ...(usage['speed'] === 'fast' ? { speed: 'fast' as const } : {}),
  };
}

function chatTokenUsageInput(tokens: ExtractedChatTokens): {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cacheReadInputTokens: number;
  cacheCreationInputTokens: number;
  cacheCreation1hInputTokens: number;
  cacheCreation12hInputTokens: number;
  reasoningTokens: number;
  speed?: 'fast';
} {
  return {
    promptTokens: tokens.promptTokens,
    completionTokens: tokens.completionTokens,
    totalTokens: tokens.promptTokens + tokens.completionTokens,
    cacheReadInputTokens: tokens.cacheReadTokens,
    cacheCreationInputTokens: tokens.cacheWriteTotalTokens,
    cacheCreation1hInputTokens: tokens.cacheWrite1hSubsetTokens,
    cacheCreation12hInputTokens: tokens.cacheWrite12hSubsetTokens,
    reasoningTokens: tokens.reasoningTokens,
    ...(tokens.speed ? { speed: tokens.speed } : {}),
  };
}

export function resolveTokenClassDimensions(input: {
  capability: CogsCapability;
  provider: string;
  model?: string | null;
  usage: Record<string, unknown>;
  pricedAt?: Date;
}): TokenClassDimensions {
  if (UNIT_BASIS_BY_CAPABILITY[input.capability] !== 'token') return { ...NO_TOKEN_CLASSES };

  const {
    promptTokens: inputTokens,
    cacheReadTokens: cacheReadUnits,
    cacheWriteTotalTokens: cacheWriteUnits,
  } = extractChatTokens(input.usage);
  const compactionSavedUnits = numeric(input.usage['compactionSavedTokens']) ?? 0;

  if (cacheReadUnits === 0 && cacheWriteUnits === 0) {
    return { ...NO_TOKEN_CLASSES, compactionSavedUnits };
  }

  const model = input.model ?? '';
  const pricedAt = input.pricedAt ?? new Date();
  const rateArgs = [
    input.provider,
    model,
    pricedAt,
    inputTokens,
    cacheReadUnits,
    cacheWriteUnits,
  ] as const;
  const inputRate = LLMCostCalculator.getInputCostPerMtok(...rateArgs);
  const cacheReadRate = LLMCostCalculator.getCacheReadCostPerMtok(...rateArgs);
  const cacheWriteRate = LLMCostCalculator.getCacheWriteCostPerMtok(...rateArgs);

  return {
    cacheReadUnits,
    cacheWriteUnits,
    compactionSavedUnits,
    cacheSavingsCents: centsForTokens(cacheReadUnits, Math.max(0, inputRate - cacheReadRate)),
    cacheWritePremiumCents: centsForTokens(
      cacheWriteUnits,
      Math.max(0, cacheWriteRate - inputRate),
    ),
  };
}

function sumRetailCostCentsFromObservations(
  observations: readonly unknown[],
  fallback: { provider: string; model: string },
  pricedAt: Date,
): number | null {
  let summedDollars = 0;
  let pricedCalls = 0;
  for (const raw of observations) {
    if (!raw || typeof raw !== 'object') continue;
    const observation = raw as Record<string, unknown>;
    const tokens = extractChatTokens(observation);
    if (tokens.promptTokens === 0 && tokens.completionTokens === 0) continue;
    pricedCalls += 1;
    const observedModel = text(observation['model']) ?? fallback.model;
    const priced = [
      text(observation['provider']) ?? fallback.provider,
      observedModel,
      chatTokenUsageInput(tokens),
      pricedAt,
    ] as const;
    summedDollars +=
      LLMCostCalculator.calculateListCostDollars(...priced) ??
      LLMCostCalculator.calculateCostDollars(...priced);
  }
  if (pricedCalls === 0) return null;
  const summedCents = summedDollars * 100;
  return summedCents > 0 ? Math.max(1, Math.ceil(summedCents)) : 0;
}

export function resolveRetailCostCents(input: {
  capability: CogsCapability;
  provider: string;
  model?: string | null;
  usage: Record<string, unknown>;
  pricedAt?: Date;
}): number | null {
  if (UNIT_BASIS_BY_CAPABILITY[input.capability] !== 'token' || !input.model) return null;
  const model = input.model;
  const pricedAt = input.pricedAt ?? new Date();

  const observations = input.usage['providerCallObservations'];
  if (Array.isArray(observations) && observations.length > 0) {
    const perCall = sumRetailCostCentsFromObservations(
      observations,
      { provider: input.provider, model },
      pricedAt,
    );
    if (perCall !== null) return perCall;
  }

  const priced = [
    input.provider,
    model,
    chatTokenUsageInput(extractChatTokens(input.usage)),
    pricedAt,
  ] as const;
  return (
    LLMCostCalculator.calculateListCost(...priced) ?? LLMCostCalculator.calculateCost(...priced)
  );
}

export function getValueMultiplierFromCostEvent(input: {
  metadata: Record<string, unknown> | null | undefined;
  actualCostCents: number;
}): number | null {
  const retailCostCents =
    typeof input.metadata?.['retailCostCents'] === 'number'
      ? (input.metadata['retailCostCents'] as number)
      : null;
  if (retailCostCents === null || !(input.actualCostCents > 0)) return null;
  return retailCostCents / input.actualCostCents;
}

function nonNegativeInt(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return Math.round(value);
}

/**
 * The customer's canonical charge in microUSD. A caller may hand it over in
 * either unit; a caller that hands over neither leaves the column null rather
 * than borrowing the provider figure, which is what `billed_cents` did.
 */
export function resolveCustomerCanonicalMicrousd(attribution: CostEventAttribution): number | null {
  const fromMicrousd = nonNegativeInt(attribution.customerCanonicalMicrousd);
  if (fromMicrousd !== null) return fromMicrousd;
  const fromCents = nonNegativeInt(attribution.customerCanonicalCents);
  return fromCents === null ? null : microusdFromCents(fromCents);
}

function reconciliationStatus(attribution: CostEventAttribution): CogsReconciliationStatus {
  return nonNegativeInt(attribution.providerReportedCostMicrousd) === null &&
    nonNegativeInt(attribution.providerReportedCostCents) === null
    ? 'estimated'
    : 'provider_reported';
}

function providerEstimatedMicrousd(event: ProviderCostEvent): number {
  return (
    nonNegativeInt(event.providerEstimatedCostMicrousd) ??
    microusdFromCents(Math.max(0, Math.round(event.providerCostCents)))
  );
}

function providerReportedMicrousd(event: ProviderCostEvent): number | null {
  const direct = nonNegativeInt(event.providerReportedCostMicrousd);
  if (direct !== null) return direct;
  const cents = nonNegativeInt(event.providerReportedCostCents);
  return cents === null ? null : microusdFromCents(cents);
}

/** The registry id of each provider whose adapters report it under another name. */
const GOVERNANCE_ID_BY_ADAPTER: Readonly<Record<string, string>> = { openrouter: 'open_router' };

/**
 * AGI's cost of an event with what paying the provider adds to it: the fee on
 * prepaid credits, and sales tax on the price and the fee together. No usage
 * report names either, so each is kept apart in `metadata`. They are AGI's cost
 * alone: `billed_cents` and the customer's charge never carry them, and
 * `provider_reported_cost_microusd` stays the provider's own figure so the two can
 * still be compared.
 */
function withPurchaseCosts(event: ProviderCostEvent): {
  costCents: number;
  estimatedMicrousd: number;
  metadata: Record<string, unknown>;
} {
  const usageCents = Math.max(0, Math.round(event.providerCostCents));
  const usageMicrousd = providerEstimatedMicrousd(event);
  const metadata = event.metadata ?? {};
  const rates = getProviderPurchaseRates(
    GOVERNANCE_ID_BY_ADAPTER[event.provider] ?? event.provider,
  );
  const feeMicrousd = Math.round(usageMicrousd * rates.fee);
  const taxMicrousd = Math.round(usageMicrousd * (1 + rates.fee) * rates.salesTax);
  if (feeMicrousd + taxMicrousd === 0) {
    return { costCents: usageCents, estimatedMicrousd: usageMicrousd, metadata };
  }
  const costCents = Math.round(
    Math.max(0, event.providerCostCents) * (1 + rates.fee) * (1 + rates.salesTax),
  );
  return {
    costCents,
    estimatedMicrousd: usageMicrousd + feeMicrousd + taxMicrousd,
    metadata: {
      ...metadata,
      [PURCHASE_FEE_KEY]: feeMicrousd,
      [PURCHASE_TAX_KEY]: taxMicrousd,
      [PURCHASE_ADDED_CENTS_KEY]: costCents - usageCents,
    },
  };
}

export async function recordProviderCostEvent(
  event: ProviderCostEvent,
  db: DatabaseAdapter = getNeonDb(),
): Promise<void> {
  const tokenClasses = event.tokenClasses ?? NO_TOKEN_CLASSES;
  const attribution = normalizeUsageAttribution(event);
  const customerCanonicalMicrousd = resolveCustomerCanonicalMicrousd(event);
  const cost = withPurchaseCosts(event);
  await db.execute(
    `insert into public.provider_cost_events (
       user_id, capability, provider, model, unit_basis, units,
       provider_cost_cents, billed_cents, source_ref, metadata,
       cache_read_units, cache_write_units, compaction_saved_units,
       cache_savings_cents, cache_write_premium_cents,
       task_outcome, task_ref, organization_id,
       customer_canonical_microusd, customer_credits,
       provider_estimated_cost_microusd, provider_reported_cost_microusd,
       reconciliation_status, feature, route_id, surface,
       input_tokens, cached_tokens, output_tokens, reasoning_tokens,
       workload, project_id, session_id, prompt_ids, cache_hit, avoided_cost_microusd,
       workspace_id, funding_class
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13, $14, $15, $16, $17,
               $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, $33,
               $34::text[], $35, $36, $37, $38)
     on conflict (source_ref) do nothing`,
    [
      event.userId ?? null,
      event.capability,
      event.provider,
      event.model ?? null,
      event.unitBasis,
      Math.max(0, event.units),
      cost.costCents,
      Math.max(0, Math.round(event.billedCents)),
      event.sourceRef,
      JSON.stringify(cost.metadata),
      Math.max(0, tokenClasses.cacheReadUnits),
      Math.max(0, tokenClasses.cacheWriteUnits),
      Math.max(0, tokenClasses.compactionSavedUnits),
      Math.max(0, Math.round(tokenClasses.cacheSavingsCents)),
      Math.max(0, Math.round(tokenClasses.cacheWritePremiumCents)),
      event.taskOutcome ?? 'delivered',
      event.taskRef ?? null,
      event.organizationId ?? null,
      customerCanonicalMicrousd,
      customerCanonicalMicrousd === null ? null : creditsFromMicrousd(customerCanonicalMicrousd),
      cost.estimatedMicrousd,
      providerReportedMicrousd(event),
      reconciliationStatus(event),
      event.feature ?? null,
      event.routeId ?? null,
      event.surface ?? null,
      nonNegativeInt(event.inputTokens),
      nonNegativeInt(event.cachedTokens),
      nonNegativeInt(event.outputTokens),
      nonNegativeInt(event.reasoningTokens),
      attribution.workload,
      attribution.projectId,
      attribution.sessionId,
      normalizePromptStamps(event.promptIds),
      event.cacheHit === true,
      nonNegativeInt(event.avoidedCostMicrousd),
      event.workspaceId ?? null,
      event.fundingClass ?? null,
    ],
  );

  trackMeteredCapability({
    userId: event.userId,
    organizationId: event.organizationId ?? null,
    capability: event.capability,
    surface: event.surface ?? null,
    taskOutcome: event.taskOutcome ?? 'delivered',
    provider: event.provider,
  });
}

/**
 * The accounting line for a turn a cache answered. Provider cost is zero
 * because no provider call was made; `avoided_cost_microusd` is what the call
 * that did not happen would have cost at list price, so the saving is a summed
 * column rather than an inference from missing rows.
 */
export async function recordCacheHitCostEvent(
  input: CostEventAttribution & {
    userId: string;
    organizationId?: string | null;
    workspaceId?: string | null;
    capability?: CogsCapability;
    provider: string;
    model?: string | null;
    mechanism: string;
    avoidedCostMicrousd: number;
    sourceRef: string;
    usage: Record<string, unknown>;
    db?: DatabaseAdapter;
  },
): Promise<void> {
  const capability = input.capability ?? resolveCogsCapability(input.usage);
  const { unitBasis, units } = resolveCogsUnits(capability, input.usage);
  const avoided = Math.max(0, Math.round(input.avoidedCostMicrousd));
  try {
    await recordProviderCostEvent(
      {
        ...input,
        capability,
        unitBasis,
        units,
        providerCostCents: 0,
        billedCents: 0,
        cacheHit: true,
        avoidedCostMicrousd: avoided,
        customerCanonicalMicrousd: resolveCustomerCanonicalMicrousd(input) ?? 0,
        metadata: { ...input.usage, cacheMechanism: input.mechanism },
      },
      input.db ?? getNeonDb(),
    );
  } catch (error) {
    logger.error(
      {
        event: 'cogs_cache_hit_event_lost',
        error: error instanceof Error ? error.message : String(error),
        mechanism: input.mechanism,
        sourceRef: input.sourceRef,
      },
      'Cache-hit accounting line could not be written; the saving is missing from the COGS ledger',
    );
  }
}

export async function recordInfrastructureCostEvent(
  input: CostEventAttribution & {
    userId?: string | null;
    organizationId?: string | null;
    workspaceId?: string | null;
    capability: InfrastructureCogsCapability;
    provider: string;
    units: number;
    sourceRef: string;
    metadata?: Record<string, unknown>;
    db?: DatabaseAdapter;
  },
): Promise<void> {
  const units = Math.max(0, input.units);
  const costMicrousd = infrastructureCostMicrousd(input.capability, units);
  try {
    await recordProviderCostEvent(
      {
        ...input,
        feature: infrastructureRateCardFeature(input.capability),
        unitBasis: UNIT_BASIS_BY_CAPABILITY[input.capability],
        units,
        providerCostCents: costMicrousd === null ? 0 : centsFromMicrousdCeil(costMicrousd),
        providerEstimatedCostMicrousd: input.providerEstimatedCostMicrousd ?? costMicrousd,
        billedCents: 0,
        customerCanonicalMicrousd: resolveCustomerCanonicalMicrousd(input) ?? 0,
        metadata: { ...(input.metadata ?? {}), priced: costMicrousd !== null },
      },
      input.db ?? getNeonDb(),
    );
  } catch (error) {
    logger.error(
      {
        event: 'cogs_infrastructure_event_lost',
        error: error instanceof Error ? error.message : String(error),
        capability: input.capability,
        sourceRef: input.sourceRef,
      },
      'Infrastructure cost event could not be written; this consumption is missing from the COGS ledger',
    );
  }
}

export async function recordCogsAdjustment(
  adjustment: CogsAdjustment,
  db: DatabaseAdapter = getNeonDb(),
): Promise<void> {
  await db.execute(
    `insert into public.cogs_adjustments (
       user_id, kind, amount_cents, currency, source_ref, occurred_at, metadata,
       attribution_kind, attribution_ref
     )
     select (select profile.id from public.profiles profile where profile.id = $1::text),
            $2::text, $3::integer, $4::text, $5::text, coalesce($6::timestamptz, now()),
            $7::jsonb, $8::text, $9::text
     on conflict (kind, source_ref)
     do update set
       amount_cents = greatest(public.cogs_adjustments.amount_cents, excluded.amount_cents),
       user_id = case
         when public.cogs_adjustments.attribution_kind is null
           then coalesce(public.cogs_adjustments.user_id, excluded.user_id)
         else public.cogs_adjustments.user_id
       end,
       attribution_kind = coalesce(public.cogs_adjustments.attribution_kind, excluded.attribution_kind),
       attribution_ref = coalesce(public.cogs_adjustments.attribution_ref, excluded.attribution_ref)`,
    [
      adjustment.userId ?? null,
      adjustment.kind,
      Math.max(0, Math.round(adjustment.amountCents)),
      (adjustment.currency ?? 'usd').toLowerCase(),
      adjustment.sourceRef,
      adjustment.occurredAt?.toISOString() ?? null,
      JSON.stringify(adjustment.metadata ?? {}),
      adjustment.attribution?.kind ?? null,
      adjustment.attribution?.ref ?? null,
    ],
  );
}

const ADJUSTMENT_KIND_BY_BALANCE_TYPE: Record<string, CogsAdjustmentKind> = {
  refund: 'refund',
  payment_refund: 'refund',
  payment_failure_refund: 'refund',
  adjustment: 'chargeback',
  reserve_transaction: 'chargeback_reserve',
  reserved_funds: 'chargeback_reserve',
  stripe_fee: 'stripe_fee',
  stripe_fx_fee: 'stripe_fee',
  tax_fee: 'tax',
};

export interface StripeCogsImportSummary {
  examined: number;
  feesRecorded: number;
  feesAttributed: number;
  adjustmentsRecorded: number;
  discountsRecorded: number;
}

function processingFeeCents(entry: NormalizedBalanceEntry): number {
  if (entry.feeMinorUnits > 0) return entry.feeMinorUnits;
  return ADJUSTMENT_KIND_BY_BALANCE_TYPE[entry.type] === 'stripe_fee' && entry.amountMinorUnits < 0
    ? Math.abs(entry.amountMinorUnits)
    : 0;
}

export async function importStripeCogsAdjustments(input: {
  activity: NormalizedCostActivity;
  db?: DatabaseAdapter;
}): Promise<StripeCogsImportSummary> {
  const db = input.db ?? getNeonDb();
  const { balanceEntries, invoiceDiscounts } = input.activity;

  let feesRecorded = 0;
  let feesAttributed = 0;
  let adjustmentsRecorded = 0;

  for (const entry of balanceEntries) {
    const sourceRef = `balance_txn:${entry.reference}`;
    const feeCents = processingFeeCents(entry);
    if (feeCents > 0) {
      await recordCogsAdjustment(
        {
          userId: entry.attribution?.ownerReference ?? null,
          kind: 'stripe_fee',
          amountCents: feeCents,
          currency: entry.currency,
          sourceRef,
          occurredAt: entry.occurredAt,
          metadata: {
            balanceTransactionType: entry.type,
            ...(entry.chargeReference ? { chargeId: entry.chargeReference } : {}),
          },
          attribution: entry.attribution
            ? { kind: entry.attribution.kind, ref: entry.attribution.reference }
            : null,
        },
        db,
      );
      feesRecorded += 1;
      if (entry.attribution) feesAttributed += 1;
    }

    const kind = ADJUSTMENT_KIND_BY_BALANCE_TYPE[entry.type];
    if (kind && kind !== 'stripe_fee' && entry.amountMinorUnits < 0) {
      await recordCogsAdjustment(
        {
          kind,
          amountCents: Math.abs(entry.amountMinorUnits),
          currency: entry.currency,
          sourceRef,
          occurredAt: entry.occurredAt,
          metadata: { balanceTransactionType: entry.type },
        },
        db,
      );
      adjustmentsRecorded += 1;
    }
  }

  for (const discount of invoiceDiscounts) {
    await recordCogsAdjustment(
      {
        kind: 'discount',
        amountCents: discount.discountMinorUnits,
        currency: discount.currency,
        sourceRef: `invoice:${discount.invoiceReference}`,
        occurredAt: discount.occurredAt,
        metadata: { discountIds: discount.discountReferences },
      },
      db,
    );
  }

  return {
    examined: balanceEntries.length + invoiceDiscounts.length,
    feesRecorded,
    feesAttributed,
    adjustmentsRecorded,
    discountsRecorded: invoiceDiscounts.length,
  };
}

export function getServedRouteIdFromCostEventMetadata(
  metadata: Record<string, unknown> | null | undefined,
): string | null {
  return typeof metadata?.['servedRouteId'] === 'string'
    ? (metadata['servedRouteId'] as string)
    : null;
}

/**
 * A turn that finishes after lease recovery replaces the cost rows recovery
 * estimated for it (0449, metadata.recoveryEstimate) with what it measured.
 * The estimates are kept, zeroed and renamed ':superseded', so the canonical
 * reference is free for the measured row and the turn is counted once.
 */
export async function supersedeRecoveryCostEstimates(input: {
  userId: string;
  sourceRefs: readonly string[];
  db?: DatabaseAdapter;
}): Promise<void> {
  const db = input.db ?? getNeonDb();
  try {
    await db.execute(
      `update public.provider_cost_events
          set source_ref = source_ref || ':superseded',
              provider_cost_cents = 0,
              provider_estimated_cost_microusd = 0,
              customer_canonical_microusd = 0,
              updated_at = now(),
              metadata = ${mergeJsonbObjectSql(
                'metadata',
                `jsonb_build_object(
                'supersededBy', 'late_finalization',
                'supersededEstimateMicrousd', provider_estimated_cost_microusd
              )`,
              )}
        where user_id = $1
          and source_ref = any($2::text[])
          and metadata->>'recoveryEstimate' = 'true'`,
      [input.userId, [...input.sourceRefs]],
    );
  } catch (error) {
    logger.error(
      {
        event: 'cogs_recovery_estimate_not_superseded',
        error: error instanceof Error ? error.message : String(error),
        sourceRefs: input.sourceRefs,
      },
      'Recovery cost estimates could not be superseded; the measured row may be skipped',
    );
  }
}

export async function recordSettledProviderCost(
  input: CostEventAttribution & {
    userId: string;
    organizationId?: string | null;
    workspaceId?: string | null;
    provider: string;
    model?: string | null;
    routeId?: string | null;
    actualCostCents: number;
    /** What the customer was charged, when it is not the cost (Free pays nothing). */
    billedCents?: number;
    sourceRef: string;
    taskOutcome?: CogsTaskOutcome;
    taskRef?: string | null;
    usage: Record<string, unknown>;
    db?: DatabaseAdapter;
  },
): Promise<void> {
  const db = input.db ?? getNeonDb();
  const capability = resolveCogsCapability(input.usage);
  const { unitBasis, units } = resolveCogsUnits(capability, input.usage);

  if (input.provider === 'unknown') {
    logger.error(
      { event: 'cogs_provider_unattributed', capability, sourceRef: input.sourceRef },
      'Settled managed usage carried no provider; the COGS row cannot be attributed',
    );
  }

  const retailCostCents = resolveRetailCostCents({
    capability,
    provider: input.provider,
    model: input.model,
    usage: input.usage,
  });

  const metadata =
    input.routeId || retailCostCents !== null
      ? {
          ...input.usage,
          ...(input.routeId ? { servedRouteId: input.routeId } : {}),
          ...(retailCostCents !== null ? { retailCostCents } : {}),
        }
      : input.usage;

  let organizationId = input.organizationId;
  if (organizationId === undefined) {
    try {
      organizationId = await resolveEnterpriseFundingOrganizationId(db, input.userId);
    } catch (error) {
      logger.error(
        {
          event: 'cogs_funding_organization_unresolved',
          error: error instanceof Error ? error.message : String(error),
          sourceRef: input.sourceRef,
        },
        'Funding organization lookup failed; cost event recorded without an organization',
      );
      organizationId = null;
    }
  }

  // A tool, image or video row has no token counts; leaving them null keeps a
  // per-token query from averaging zeros that were never measurements.
  const chatTokens = unitBasis === 'token' ? extractChatTokens(input.usage) : null;

  try {
    await recordProviderCostEvent(
      {
        userId: input.userId,
        organizationId,
        workspaceId: input.workspaceId ?? null,
        capability,
        provider: input.provider,
        model: input.model ?? null,
        unitBasis,
        units,
        providerCostCents: input.actualCostCents,
        billedCents:
          input.billedCents ?? (input.taskOutcome === 'undelivered' ? 0 : input.actualCostCents),
        sourceRef: input.sourceRef,
        taskOutcome: input.taskOutcome ?? 'delivered',
        taskRef: input.taskRef ?? null,
        metadata,
        customerCanonicalMicrousd:
          resolveCustomerCanonicalMicrousd(input) ??
          (retailCostCents === null ? null : microusdFromCents(retailCostCents)),
        providerReportedCostCents: input.providerReportedCostCents ?? null,
        providerEstimatedCostMicrousd: input.providerEstimatedCostMicrousd ?? null,
        providerReportedCostMicrousd: input.providerReportedCostMicrousd ?? null,
        feature: input.feature ?? null,
        routeId: input.routeId ?? null,
        surface: input.surface ?? null,
        workload: input.workload ?? null,
        projectId: input.projectId ?? null,
        sessionId: input.sessionId ?? null,
        promptIds: input.promptIds ?? null,
        fundingClass: input.fundingClass ?? null,
        inputTokens: input.inputTokens ?? chatTokens?.promptTokens ?? null,
        cachedTokens: input.cachedTokens ?? chatTokens?.cacheReadTokens ?? null,
        outputTokens: input.outputTokens ?? chatTokens?.completionTokens ?? null,
        reasoningTokens:
          input.reasoningTokens ??
          (chatTokens === null ? null : numeric(input.usage['reasoningTokens'])),
        tokenClasses: resolveTokenClassDimensions({
          capability,
          provider: input.provider,
          model: input.model ?? null,
          usage: input.usage,
        }),
      },
      db,
    );
  } catch (error) {
    logger.error(
      {
        event: 'cogs_provider_cost_event_lost',
        error: error instanceof Error ? error.message : String(error),
        capability,
        sourceRef: input.sourceRef,
      },
      'Provider cost event could not be written; this run is missing from the COGS ledger',
    );
  }
}

interface CogsSummaryRow {
  provider_cost_cents: number | string | null;
  provider_cost_microusd: number | string | null;
  absorbed_provider_cost_microusd: number | string | null;
  billed_cents: number | string | null;
  stripe_fee_cents: number | string | null;
  refund_cents: number | string | null;
  chargeback_cents: number | string | null;
  chargeback_reserve_cents: number | string | null;
  discount_cents: number | string | null;
  support_adjustment_cents: number | string | null;
  tax_cents: number | string | null;
  gross_margin_cents: number | string | null;
  cache_read_units: number | string | null;
  cache_write_units: number | string | null;
  compaction_saved_units: number | string | null;
  cache_savings_cents: number | string | null;
  cache_write_premium_cents: number | string | null;
  store_commission_cents: number | string | null;
  uncollected_cents?: number | string | null;
}

function numberFrom(value: number | string | null | undefined): number {
  const parsed = typeof value === 'string' ? Number(value) : (value ?? 0);
  return Number.isFinite(parsed) ? Number(parsed) : 0;
}

/** A total in whole cents, rounded once, after it was summed in microUSD. */
function centsFromMicrousdTotal(value: number | string | null | undefined): number {
  return Math.round(numberFrom(value) / microusdFromCents(1));
}

/**
 * The period's cost of goods. `cogs_summary` sums whole cents, so its two provider
 * costs are read again beside it in microUSD, and its margin is moved by the
 * difference.
 */
export async function summarizeCogs(
  periodStart: Date,
  periodEnd: Date,
  db: DatabaseAdapter = getNeonDb(),
): Promise<CogsSummary> {
  const [row] = await db.query<CogsSummaryRow>(
    `select summary.*, cost.*
       from public.cogs_summary($1, $2) summary
      cross join (
        select coalesce(sum(${costMicrousdSql('event')}), 0) as provider_cost_microusd,
               coalesce(sum(${costMicrousdSql('event')}) filter (
                 where event.task_outcome = 'undelivered'
               ), 0) as absorbed_provider_cost_microusd
          from public.provider_cost_events event
         where event.occurred_at >= $1::timestamptz
           and event.occurred_at < $2::timestamptz
      ) cost`,
    [periodStart.toISOString(), periodEnd.toISOString()],
  );
  const providerCostCents = centsFromMicrousdTotal(row?.provider_cost_microusd);

  return {
    providerCostCents,
    billedCents: numberFrom(row?.billed_cents),
    stripeFeeCents: numberFrom(row?.stripe_fee_cents),
    refundCents: numberFrom(row?.refund_cents),
    chargebackCents: numberFrom(row?.chargeback_cents),
    chargebackReserveCents: numberFrom(row?.chargeback_reserve_cents),
    discountCents: numberFrom(row?.discount_cents),
    supportAdjustmentCents: numberFrom(row?.support_adjustment_cents),
    taxCents: numberFrom(row?.tax_cents),
    grossMarginCents:
      numberFrom(row?.gross_margin_cents) +
      numberFrom(row?.provider_cost_cents) -
      providerCostCents,
    cacheReadUnits: numberFrom(row?.cache_read_units),
    cacheWriteUnits: numberFrom(row?.cache_write_units),
    compactionSavedUnits: numberFrom(row?.compaction_saved_units),
    cacheSavingsCents: numberFrom(row?.cache_savings_cents),
    cacheWritePremiumCents: numberFrom(row?.cache_write_premium_cents),
    storeCommissionCents: numberFrom(row?.store_commission_cents),
    absorbedProviderCostCents: centsFromMicrousdTotal(row?.absorbed_provider_cost_microusd),
    uncollectedCents: numberFrom(row?.uncollected_cents),
  };
}

export interface CogsFundingClassLine {
  /** A funding class, or 'unclassified' for rows no writer attributed. */
  fundingClass: FundingClass | 'unclassified';
  providerCostCents: number;
  providerEstimatedCostMicrousd: number;
  billedCents: number;
  customerCanonicalMicrousd: number;
  /** As cogs_summary (0430): provider cost of undelivered rows. */
  absorbedProviderCostCents: number;
  absorbedProviderEstimatedCostMicrousd: number;
  uncollectedCents: number;
  events: number;
}

/**
 * The period's cost of goods split by who funds it (0441), beside
 * `summarizeCogs`. Free model calls are worth fractions of a cent, so the
 * microUSD estimate is the column to read for them.
 */
export async function summarizeCogsByFundingClass(
  periodStart: Date,
  periodEnd: Date,
  db: DatabaseAdapter = getNeonDb(),
): Promise<CogsFundingClassLine[]> {
  const rows = await db.query<{
    funding_class: string;
    provider_cost_cents: number | string | null;
    provider_estimated_cost_microusd: number | string | null;
    billed_cents: number | string | null;
    customer_canonical_microusd: number | string | null;
    absorbed_provider_cost_cents: number | string | null;
    absorbed_provider_estimated_cost_microusd: number | string | null;
    uncollected_cents: number | string | null;
    events: number | string | null;
  }>('select * from public.cogs_funding_class_breakdown($1, $2)', [
    periodStart.toISOString(),
    periodEnd.toISOString(),
  ]);
  return rows.map((row) => ({
    fundingClass: row.funding_class as FundingClass | 'unclassified',
    providerCostCents: numberFrom(row.provider_cost_cents),
    providerEstimatedCostMicrousd: numberFrom(row.provider_estimated_cost_microusd),
    billedCents: numberFrom(row.billed_cents),
    customerCanonicalMicrousd: numberFrom(row.customer_canonical_microusd),
    absorbedProviderCostCents: numberFrom(row.absorbed_provider_cost_cents),
    absorbedProviderEstimatedCostMicrousd: numberFrom(
      row.absorbed_provider_estimated_cost_microusd,
    ),
    uncollectedCents: numberFrom(row.uncollected_cents),
    events: numberFrom(row.events),
  }));
}

export const MANAGED_USAGE_COST_SOURCE_PREFIX = 'managed_usage:';

export const MANAGED_USAGE_RECONCILIATION_FINDINGS = [
  'cost_without_usage',
  'usage_without_cost',
  'negative_margin',
] as const;

export type ManagedUsageReconciliationFinding =
  (typeof MANAGED_USAGE_RECONCILIATION_FINDINGS)[number];

export interface SettledCostPosition {
  sourceRef: string;
  userId: string | null;
  provider: string;
  providerCostMicrousd: number;
  customerChargedMicrousd: number;
  occurredAt: string;
}

export interface DeliveredUsagePosition {
  sourceRef: string;
  userId: string;
  provider: string;
  customerChargedMicrousd: number;
  occurredAt: string;
}

export interface ManagedUsageReconciliationRow {
  finding: ManagedUsageReconciliationFinding;
  sourceRef: string;
  userId: string | null;
  provider: string;
  providerCostMicrousd: number;
  customerChargedMicrousd: number;
  marginMicrousd: number;
  occurredAt: string;
}

export function managedUsageCostSourceRef(request: {
  userId: string;
  idempotencyKey: string;
  requestHash: string;
}): string {
  return `${MANAGED_USAGE_COST_SOURCE_PREFIX}${request.userId}:${request.idempotencyKey}:${request.requestHash}`;
}

// The charge is set against the usage, so the fee and tax AGI pays on it are left out here too.
const SETTLED_COST_POSITIONS_SQL = `select e.source_ref, e.user_id, e.provider,
          ${usageCostMicrousdSql('e')} as provider_cost_microusd, e.billed_cents, e.customer_canonical_microusd, e.created_at
     from public.provider_cost_events e
    where e.created_at >= $1::timestamptz
      and e.created_at < $2::timestamptz
      and e.source_ref like $3::text
    order by e.created_at asc`;

const DELIVERED_USAGE_POSITIONS_SQL = `select r.user_id, r.idempotency_key, r.request_hash, r.provider,
          r.actual_cost_cents, r.actual_cost_microusd, r.finalized_at
     from public.managed_usage_requests r
    where r.finalized_at >= $1::timestamptz
      and r.finalized_at < $2::timestamptz
      and r.status = 'completed'
      and (coalesce(r.actual_cost_microusd, 0) > 0 or coalesce(r.actual_cost_cents, 0) > 0)
    order by r.finalized_at asc`;

interface SettledCostRow {
  source_ref: string;
  user_id: string | null;
  provider: string;
  provider_cost_microusd: number | string | null;
  billed_cents: number | string | null;
  customer_canonical_microusd: number | string | null;
  created_at: string | Date;
}

interface DeliveredUsageRow {
  user_id: string;
  idempotency_key: string;
  request_hash: string;
  provider: string;
  actual_cost_cents: number | string | null;
  actual_cost_microusd?: number | string | null;
  finalized_at: string | Date;
}

function isoOf(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value;
}

export async function readSettledCostPositions(
  periodStart: Date,
  periodEnd: Date,
  db: DatabaseAdapter = getNeonDb(),
): Promise<SettledCostPosition[]> {
  const rows = await db.query<SettledCostRow>(SETTLED_COST_POSITIONS_SQL, [
    periodStart.toISOString(),
    periodEnd.toISOString(),
    `${MANAGED_USAGE_COST_SOURCE_PREFIX}%`,
  ]);
  return rows.map((row) => ({
    sourceRef: row.source_ref,
    userId: row.user_id,
    provider: row.provider,
    providerCostMicrousd: numberFrom(row.provider_cost_microusd),
    customerChargedMicrousd:
      row.customer_canonical_microusd === null || row.customer_canonical_microusd === undefined
        ? microusdFromCents(numberFrom(row.billed_cents))
        : numberFrom(row.customer_canonical_microusd),
    occurredAt: isoOf(row.created_at),
  }));
}

export async function readDeliveredUsagePositions(
  periodStart: Date,
  periodEnd: Date,
  db: DatabaseAdapter = getNeonDb(),
): Promise<DeliveredUsagePosition[]> {
  const rows = await db.query<DeliveredUsageRow>(DELIVERED_USAGE_POSITIONS_SQL, [
    periodStart.toISOString(),
    periodEnd.toISOString(),
  ]);
  return rows.map((row) => ({
    sourceRef: managedUsageCostSourceRef({
      userId: row.user_id,
      idempotencyKey: row.idempotency_key,
      requestHash: row.request_hash,
    }),
    userId: row.user_id,
    provider: row.provider,
    customerChargedMicrousd:
      row.actual_cost_microusd === null || row.actual_cost_microusd === undefined
        ? microusdFromCents(numberFrom(row.actual_cost_cents))
        : numberFrom(row.actual_cost_microusd),
    occurredAt: isoOf(row.finalized_at),
  }));
}

/**
 * A settled turn writes two rows: what the customer was charged and what the
 * provider cost. Either one alone is a hole in the accounts, and a turn whose
 * charge is below its cost was sold at a loss. Both sides are matched on the
 * source reference the settlement itself writes, so nothing is paired by
 * guesswork.
 */
export function reconcileManagedUsage(
  costs: readonly SettledCostPosition[],
  delivered: readonly DeliveredUsagePosition[],
): ManagedUsageReconciliationRow[] {
  const deliveredBySourceRef = new Map(delivered.map((row) => [row.sourceRef, row]));
  const costBySourceRef = new Map(costs.map((row) => [row.sourceRef, row]));
  const findings: ManagedUsageReconciliationRow[] = [];

  for (const cost of costs) {
    const margin = cost.customerChargedMicrousd - cost.providerCostMicrousd;
    const finding: ManagedUsageReconciliationFinding | null = !deliveredBySourceRef.has(
      cost.sourceRef,
    )
      ? 'cost_without_usage'
      : margin < 0
        ? 'negative_margin'
        : null;
    if (finding === null) continue;
    findings.push({
      finding,
      sourceRef: cost.sourceRef,
      userId: cost.userId,
      provider: cost.provider,
      providerCostMicrousd: cost.providerCostMicrousd,
      customerChargedMicrousd: cost.customerChargedMicrousd,
      marginMicrousd: margin,
      occurredAt: cost.occurredAt,
    });
  }

  for (const usage of delivered) {
    if (costBySourceRef.has(usage.sourceRef)) continue;
    findings.push({
      finding: 'usage_without_cost',
      sourceRef: usage.sourceRef,
      userId: usage.userId,
      provider: usage.provider,
      providerCostMicrousd: 0,
      customerChargedMicrousd: usage.customerChargedMicrousd,
      marginMicrousd: usage.customerChargedMicrousd,
      occurredAt: usage.occurredAt,
    });
  }

  return findings.sort((left, right) => left.occurredAt.localeCompare(right.occurredAt));
}

export async function reconcileManagedUsageCosts(
  periodStart: Date,
  periodEnd: Date,
  db: DatabaseAdapter = getNeonDb(),
): Promise<ManagedUsageReconciliationRow[]> {
  const [costs, delivered] = await Promise.all([
    readSettledCostPositions(periodStart, periodEnd, db),
    readDeliveredUsagePositions(periodStart, periodEnd, db),
  ]);
  return reconcileManagedUsage(costs, delivered);
}

export interface TaskEconomics {
  deliveredTasks: number;
  deliveredTaskCostCents: number;
  costPerDeliveredTaskCents: number | null;
  repeatedTasks: number;
  repeatCostCents: number;
  undeliveredEvents: number;
  undeliveredCostCents: number;
  unattributedCostCents: number;
  /** Tasks the user stopped, charged for what they consumed; not delivered work. */
  stoppedTasks: number;
  stoppedCostCents: number;
}

interface TaskEconomicsRow {
  delivered_tasks: number | string | null;
  delivered_microusd: number | string | null;
  repeated_tasks: number | string | null;
  repeat_microusd: number | string | null;
  undelivered_events: number | string | null;
  undelivered_microusd: number | string | null;
  unattributed_microusd: number | string | null;
  stopped_tasks?: number | string | null;
  stopped_microusd: number | string | null;
}

/** The counts of `task_economics` (0445), with its costs summed in microUSD over the same rows. */
const TASK_ECONOMICS_SQL = `with priced as (
    select event.task_ref, event.task_outcome, ${costMicrousdSql('event')} as microusd,
           row_number() over (
             partition by event.task_ref order by event.occurred_at, event.id
           ) as attempt
      from public.provider_cost_events event
     where event.occurred_at >= $1::timestamptz
       and event.occurred_at < $2::timestamptz
  )
  select tasks.*, cost.*
    from public.task_economics($1, $2) tasks
   cross join (
     select sum(microusd) filter (
              where task_ref is not null and task_outcome = 'delivered' and attempt = 1
            ) as delivered_microusd,
            sum(microusd) filter (
              where task_ref is not null and task_outcome = 'delivered' and attempt > 1
            ) as repeat_microusd,
            sum(microusd) filter (
              where task_ref is not null and task_outcome = 'undelivered'
            ) as undelivered_microusd,
            sum(microusd) filter (
              where task_ref is not null and task_outcome = 'stopped'
            ) as stopped_microusd,
            sum(microusd) filter (where task_ref is null) as unattributed_microusd
       from priced
   ) cost`;

export async function summarizeTaskEconomics(
  periodStart: Date,
  periodEnd: Date,
  db: DatabaseAdapter = getNeonDb(),
): Promise<TaskEconomics> {
  const [row] = await db.query<TaskEconomicsRow>(TASK_ECONOMICS_SQL, [
    periodStart.toISOString(),
    periodEnd.toISOString(),
  ]);

  const deliveredTasks = numberFrom(row?.delivered_tasks);

  return {
    deliveredTasks,
    deliveredTaskCostCents: centsFromMicrousdTotal(row?.delivered_microusd),
    costPerDeliveredTaskCents:
      deliveredTasks > 0
        ? numberFrom(row?.delivered_microusd) / microusdFromCents(1) / deliveredTasks
        : null,
    repeatedTasks: numberFrom(row?.repeated_tasks),
    repeatCostCents: centsFromMicrousdTotal(row?.repeat_microusd),
    undeliveredEvents: numberFrom(row?.undelivered_events),
    undeliveredCostCents: centsFromMicrousdTotal(row?.undelivered_microusd),
    unattributedCostCents: centsFromMicrousdTotal(row?.unattributed_microusd),
    stoppedTasks: numberFrom(row?.stopped_tasks),
    stoppedCostCents: centsFromMicrousdTotal(row?.stopped_microusd),
  };
}

interface CogsAccountAttributionRow {
  active_accounts: number | string | null;
  attributed_microusd: number | string | null;
  unattributed_microusd: number | string | null;
}

export interface CogsAccountAttribution {
  activeAccounts: number;
  attributedCostCents: number;
  unattributedCostCents: number;
}

/**
 * `user_id` is nullable on the ledger, so a cost per account taken over the
 * whole period total would divide money nobody can be attributed by a count of
 * accounts that never carried it. This returns both halves separately so the
 * quotient is exact and the remainder is visible rather than absorbed.
 */
export async function summarizeCogsAccountAttribution(
  periodStart: Date,
  periodEnd: Date,
  db: DatabaseAdapter = getNeonDb(),
): Promise<CogsAccountAttribution> {
  const [row] = await db.query<CogsAccountAttributionRow>(
    `select count(distinct event.user_id)::bigint as active_accounts,
            sum(${costMicrousdSql('event')})
              filter (where event.user_id is not null) as attributed_microusd,
            sum(${costMicrousdSql('event')})
              filter (where event.user_id is null) as unattributed_microusd
       from public.provider_cost_events event
      where event.occurred_at >= $1::timestamptz
        and event.occurred_at < $2::timestamptz`,
    [periodStart.toISOString(), periodEnd.toISOString()],
  );
  return {
    activeAccounts: numberFrom(row?.active_accounts),
    attributedCostCents: centsFromMicrousdTotal(row?.attributed_microusd),
    unattributedCostCents: centsFromMicrousdTotal(row?.unattributed_microusd),
  };
}

interface FeatureUnitsRow {
  units: number | string | null;
}

/**
 * How many units of `features` this user has consumed since `since`, read from
 * the ledger's own typed `feature` column rather than from a jsonb scan. Units,
 * not rows: a single row can carry several calls.
 */
export async function countUserFeatureUnitsSince(
  userId: string,
  features: readonly RateCardFeature[],
  since: Date,
  db: DatabaseAdapter = getNeonDb(),
): Promise<number> {
  const [row] = await db.query<FeatureUnitsRow>(
    `select coalesce(sum(event.units), 0)::numeric as units
       from public.provider_cost_events event
      where event.user_id = $1
        and event.feature = any($2::text[])
        and event.occurred_at >= $3::timestamptz`,
    [userId, features as unknown as string[], since.toISOString()],
  );
  return numberFrom(row?.units);
}

/** Excludes egress accrued as exempt, which the ledger still records as a cost. */
export async function countUserDownloadAllowanceGibSince(
  userId: string,
  since: Date,
  db: DatabaseAdapter = getNeonDb(),
): Promise<number> {
  const [row] = await db.query<FeatureUnitsRow>(
    `select coalesce(sum(event.units), 0)::numeric as units
       from public.provider_cost_events event
      where event.user_id = $1
        and event.feature = $2
        and event.occurred_at >= $3::timestamptz
        and coalesce(event.metadata ->> $4, 'false') <> 'true'`,
    [
      userId,
      RATE_CARD_FEATURE_BY_CAPABILITY.egress,
      since.toISOString(),
      DOWNLOAD_ALLOWANCE_EXEMPT_KEY,
    ],
  );
  return numberFrom(row?.units);
}

interface OrganizationSpendRow {
  spend_cents: number | string | null;
}

export interface OrganizationSpendPeriod {
  start: string;
  end: string;
}

function utcMonthPeriod(now: Date): OrganizationSpendPeriod {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  return {
    start: new Date(Date.UTC(year, month, 1)).toISOString(),
    end: new Date(Date.UTC(year, month + 1, 1)).toISOString(),
  };
}

/**
 * The provider cost an organization's delivered usage carried this period: the
 * figure its workspace policy cap and its contract overage are measured in. A
 * provider failure AGI absorbs (an undelivered event, or one marked with
 * metadata.absorbedReason) is AGI's cost, recorded in the cost of goods and
 * never counted toward what the customer is capped at or billed for.
 */
export async function getOrganizationMonthToDateSpendCents(
  organizationId: string,
  db: DatabaseAdapter = getNeonDb(),
  period: OrganizationSpendPeriod = utcMonthPeriod(new Date()),
): Promise<number> {
  const [row] = await db.query<OrganizationSpendRow>(
    // A workspace's spend is its usage; the fee and tax AGI pays on it are not part of it.
    `select round(coalesce(sum(${usageCostMicrousdSql('event')}), 0) / 10000)::bigint as spend_cents
       from public.provider_cost_events event
      where event.organization_id = $1
        and event.occurred_at >= $2::timestamptz
        and event.occurred_at < $3::timestamptz
        and event.task_outcome is distinct from 'undelivered'
        and not (coalesce(event.metadata, '{}'::jsonb) ? 'absorbedReason')`,
    [organizationId, period.start, period.end],
  );
  return numberFrom(row?.spend_cents);
}

interface OrganizationSpendOverviewRow {
  organization_id: string;
  organization_name: string | null;
  billing_state: string;
  ceiling_source: string | null;
  ceiling_microusd: number | string | null;
  settled_microusd: number | string | null;
  held_microusd: number | string | null;
  used_pct: number | string | null;
  highest_alert_pct: number | null;
  provider_cost_microusd: number | string | null;
  members_with_spend: number | string | null;
}

interface OrganizationMemberSpendRow {
  user_id: string;
  settled_microusd: number | string | null;
  held_microusd: number | string | null;
  request_count: number | string | null;
}

export interface OrganizationMemberSpend {
  userId: string;
  settledMicrousd: number;
  heldMicrousd: number;
  requestCount: number;
}

export interface OrganizationSpendSummary {
  organizationId: string;
  organizationName: string | null;
  billingState: string;
  ceilingSource: string | null;
  /** The ceiling reservations are admitted against this month; null when nothing bounds the organization. */
  ceilingMicrousd: number | null;
  settledMicrousd: number;
  heldMicrousd: number;
  usedPct: number | null;
  /** The highest alert threshold (80, 100) crossed this month, or null. */
  highestAlertPct: number | null;
  /** What the provider cost ledger recorded against the organization this month: what AGI paid. */
  providerCostCents: number;
  membersWithSpend: number;
  topMembers: OrganizationMemberSpend[];
}

/**
 * Each organization's managed usage this calendar month against its ceiling
 * (0436, 0437): billed usage settled and held, the provider cost AGI paid for
 * it, and the members who drove it, largest first.
 */
export async function summarizeOrganizationSpend(
  options: { db?: DatabaseAdapter; membersPerOrganization?: number } = {},
): Promise<OrganizationSpendSummary[]> {
  const db = options.db ?? getNeonDb();
  const rows = await db.query<OrganizationSpendOverviewRow>(
    // The overview's own provider cost sums whole cents; this one covers the same rows and month.
    `select overview.*,
            (select sum(${costMicrousdSql('event')})
               from public.provider_cost_events event
              where event.organization_id = overview.organization_id
                and event.occurred_at >=
                    date_trunc('month', now() at time zone 'utc') at time zone 'utc'
            ) as provider_cost_microusd
       from public.organization_spend_overview() overview`,
  );
  return Promise.all(
    rows.map(async (row) => {
      const members = await db.query<OrganizationMemberSpendRow>(
        'select * from public.organization_member_spend_microusd($1::uuid, null, $2::integer)',
        [row.organization_id, options.membersPerOrganization ?? 10],
      );
      return {
        organizationId: row.organization_id,
        organizationName: row.organization_name,
        billingState: row.billing_state,
        ceilingSource: row.ceiling_source,
        ceilingMicrousd: row.ceiling_microusd === null ? null : numberFrom(row.ceiling_microusd),
        settledMicrousd: numberFrom(row.settled_microusd),
        heldMicrousd: numberFrom(row.held_microusd),
        usedPct: row.used_pct === null ? null : numberFrom(row.used_pct),
        highestAlertPct: row.highest_alert_pct,
        providerCostCents: centsFromMicrousdTotal(row.provider_cost_microusd),
        membersWithSpend: numberFrom(row.members_with_spend),
        topMembers: members.map((member) => ({
          userId: member.user_id,
          settledMicrousd: numberFrom(member.settled_microusd),
          heldMicrousd: numberFrom(member.held_microusd),
          requestCount: numberFrom(member.request_count),
        })),
      };
    }),
  );
}

import 'server-only';

import { chargeMicrousdForProviderCost, MICROUSD_PER_USD } from '@agiworkforce/types';

import { MICROUSD_PER_LEDGER_CENT } from '@/lib/server/managed-usage-policy';

import {
  hostedCodeExecutionProviderOf,
  priceHostedCodeExecution,
} from '@/lib/e2b/hosted-code-execution';
import { logger } from '@/lib/logger';
import {
  LLMCostCalculator,
  normalizeProviderId,
  type TokenUsage,
} from '@/lib/services/llm-cost-calculator';
import { nativeServerToolMicrousdPerRequest } from '@/lib/web-search/native-search-pricing';
import type { CpstUsageFields } from '@/lib/cpst-telemetry';
import type { GenerationAttempt } from '@/lib/services/generation-attempt';
import {
  estimateMicrousdOf,
  finalizeManagedUsageRequest,
  recordAbsorbedManagedUsage,
  type AbsorbedManagedUsageReason,
  type ManagedUsageFinalization,
  type ManagedUsageRequestReservation,
} from '@/lib/services/managed-usage-request-service';

export interface HostedCodeExecutionEvidence {
  provider: string;
  requests: number;
  containerIds: string[];
  elapsedMs: number;
}

export interface ObservedProviderUsage {
  providerCalls: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  cacheWrite1hTokens: number;
  /** The part of `cacheWriteTokens` written with OpenAI's 12-hour lifetime. */
  cacheWrite12hTokens?: number;
  reasoningTokens: number;
  webSearchRequests?: number;
  webFetchRequests?: number;
  hostedCodeExecution?: HostedCodeExecutionEvidence;
  toolSpendMicrousd?: number;
  /** Spend on the turn the account is not charged for, still to be booked when it settles. */
  absorbedMicrousd?: number;
  providerCostDollars?: number;
  providerCallObservations?: ProviderUsageObservation[];
}

export function createObservedProviderUsage(): ObservedProviderUsage {
  return {
    providerCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    cacheWrite1hTokens: 0,
    reasoningTokens: 0,
  };
}

export type ObservedCostSource = 'provider_reported' | 'estimated';

export interface ProviderUsageObservation {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  cacheWrite1hTokens: number;
  cacheWrite12hTokens?: number;
  reasoningTokens: number;
  provider?: string;
  model?: string;
  costDollars?: number;
  costSource?: ObservedCostSource;
  tokenSource?: 'provider_reported' | 'estimated';
  routeId?: string | null;
  upstreamProvider?: string;
  providerReportedCostUsd?: number;
  speed?: 'standard' | 'fast';
}

export interface ServerToolUsageInput {
  webSearchRequests?: number;
  webFetchRequests?: number;
  codeExecutionRequests?: number;
  codeExecutionContainerIds?: readonly string[];
  elapsedMs?: number;
  dynamicFilteringWebTool?: boolean;
}

type ProviderUsageObservationInput = Partial<
  Omit<ProviderUsageObservation, 'provider' | 'model' | 'costDollars' | 'costSource' | 'routeId'>
> &
  ServerToolUsageInput;

export interface ProviderUsagePricingContext {
  provider: string;
  model: string;
  routeId?: string | null;
}

function nonNegative(value: number | undefined): number {
  return Number.isFinite(value) ? Math.max(0, value ?? 0) : 0;
}

export function hostedCodeExecutionEvidence(
  provider: string,
  usage: ServerToolUsageInput,
): HostedCodeExecutionEvidence | undefined {
  const requests = nonNegative(usage.codeExecutionRequests);
  const containerIds = [...new Set(usage.codeExecutionContainerIds ?? [])];
  if (requests === 0 && containerIds.length === 0) return undefined;
  return { provider, requests, containerIds, elapsedMs: nonNegative(usage.elapsedMs) };
}

function hostedCodeExecutionMicrousd(
  evidence: HostedCodeExecutionEvidence,
  dynamicFilteringWebTool: boolean,
): number {
  const normalized = normalizeProviderId(evidence.provider);
  const provider = normalized ? hostedCodeExecutionProviderOf(normalized) : null;
  if (!provider) return 0;
  return priceHostedCodeExecution({
    provider,
    usage: { server_tool_use: { code_execution_requests: evidence.requests } },
    container: evidence.containerIds,
    requestHadWebSearchOrFetch: dynamicFilteringWebTool,
    elapsedMs: evidence.elapsedMs,
  }).microusd;
}

function mergeHostedCodeExecution(
  current: HostedCodeExecutionEvidence | undefined,
  next: HostedCodeExecutionEvidence,
): HostedCodeExecutionEvidence {
  if (!current) return { ...next, containerIds: [...next.containerIds] };
  return {
    provider: next.provider,
    requests: current.requests + next.requests,
    containerIds: [...new Set([...current.containerIds, ...next.containerIds])],
    elapsedMs: current.elapsedMs + next.elapsedMs,
  };
}

export interface ServerToolCharge {
  providerMicrousd: number;
  chargeMicrousd: number;
}

export function priceServerToolUsage(input: {
  provider: string;
  webSearchRequests?: number;
  webFetchRequests?: number;
  hostedCodeExecution?: HostedCodeExecutionEvidence;
  dynamicFilteringWebTool?: boolean;
}): ServerToolCharge {
  const providerId = normalizeProviderId(input.provider) ?? '';
  const providerMicrousd =
    nonNegative(input.webSearchRequests) *
      nativeServerToolMicrousdPerRequest(providerId, 'web_search') +
    nonNegative(input.webFetchRequests) *
      nativeServerToolMicrousdPerRequest(providerId, 'web_fetch') +
    (input.hostedCodeExecution
      ? hostedCodeExecutionMicrousd(
          input.hostedCodeExecution,
          input.dynamicFilteringWebTool === true,
        )
      : 0);
  return { providerMicrousd, chargeMicrousd: chargeMicrousdForProviderCost(providerMicrousd) };
}

function addServerToolCounts(
  target: ObservedProviderUsage,
  source: Pick<ObservedProviderUsage, 'webSearchRequests' | 'webFetchRequests'>,
): void {
  const webSearchRequests =
    nonNegative(target.webSearchRequests) + nonNegative(source.webSearchRequests);
  if (webSearchRequests > 0) target.webSearchRequests = webSearchRequests;
  const webFetchRequests =
    nonNegative(target.webFetchRequests) + nonNegative(source.webFetchRequests);
  if (webFetchRequests > 0) target.webFetchRequests = webFetchRequests;
}

function toTokenUsage(observation: ProviderUsageObservation): TokenUsage {
  return {
    promptTokens: observation.inputTokens,
    completionTokens: observation.outputTokens,
    totalTokens: observation.inputTokens + observation.outputTokens,
    reasoningTokens: observation.reasoningTokens,
    cacheReadInputTokens: observation.cacheReadTokens,
    cacheCreationInputTokens: observation.cacheWriteTokens,
    cacheCreation1hInputTokens: observation.cacheWrite1hTokens,
    ...(observation.cacheWrite12hTokens
      ? { cacheCreation12hInputTokens: observation.cacheWrite12hTokens }
      : {}),
    ...(observation.speed ? { speed: observation.speed } : {}),
  };
}

function validReportedCost(value: number | undefined): number | undefined {
  return Number.isFinite(value) && value !== undefined && value > 0 ? value : undefined;
}

const REPORTED_COST_SANITY_BAND_MIN_MULTIPLE = 0.1;
const REPORTED_COST_SANITY_BAND_MAX_MULTIPLE = 10;

function isReportedCostWithinSanityBand(reportedCostUsd: number, estimateDollars: number): boolean {
  if (estimateDollars <= 0) return true;
  return (
    reportedCostUsd >= estimateDollars * REPORTED_COST_SANITY_BAND_MIN_MULTIPLE &&
    reportedCostUsd <= estimateDollars * REPORTED_COST_SANITY_BAND_MAX_MULTIPLE
  );
}

function normalizeObservation(
  observation: ProviderUsageObservationInput,
): ProviderUsageObservation {
  const providerReportedCostUsd = validReportedCost(observation.providerReportedCostUsd);
  return {
    inputTokens: nonNegative(observation.inputTokens),
    outputTokens: nonNegative(observation.outputTokens),
    cacheReadTokens: nonNegative(observation.cacheReadTokens),
    cacheWriteTokens: nonNegative(observation.cacheWriteTokens),
    cacheWrite1hTokens: nonNegative(observation.cacheWrite1hTokens),
    ...(nonNegative(observation.cacheWrite12hTokens) > 0
      ? { cacheWrite12hTokens: nonNegative(observation.cacheWrite12hTokens) }
      : {}),
    reasoningTokens: nonNegative(observation.reasoningTokens),
    ...(observation.tokenSource ? { tokenSource: observation.tokenSource } : {}),
    ...(observation.upstreamProvider ? { upstreamProvider: observation.upstreamProvider } : {}),
    ...(providerReportedCostUsd !== undefined ? { providerReportedCostUsd } : {}),
    ...(observation.speed ? { speed: observation.speed } : {}),
  };
}

export function accumulateObservedProviderUsage(
  target: ObservedProviderUsage,
  observation: ProviderUsageObservationInput,
  pricing?: ProviderUsagePricingContext,
): void {
  const normalized = normalizeObservation(observation);
  target.providerCalls += 1;
  target.inputTokens += normalized.inputTokens;
  target.outputTokens += normalized.outputTokens;
  target.cacheReadTokens += normalized.cacheReadTokens;
  target.cacheWriteTokens += normalized.cacheWriteTokens;
  target.cacheWrite1hTokens += normalized.cacheWrite1hTokens;
  addTwelveHourWrites(target, normalized.cacheWrite12hTokens);
  target.reasoningTokens += normalized.reasoningTokens;

  let priced: ProviderUsageObservation = normalized;
  if (pricing) {
    const estimateDollars = LLMCostCalculator.calculateCostDollars(
      pricing.provider,
      pricing.model,
      toTokenUsage(normalized),
      undefined,
      pricing.routeId,
    );
    const reportedCostUsd = normalized.providerReportedCostUsd;
    const reportedAdmitted =
      reportedCostUsd !== undefined &&
      isReportedCostWithinSanityBand(reportedCostUsd, estimateDollars);
    if (reportedCostUsd !== undefined && !reportedAdmitted) {
      logger.warn(
        { provider: pricing.provider, model: pricing.model, reportedCostUsd, estimateDollars },
        'Ignored provider-reported cost outside the catalog sanity band',
      );
    }
    const costSource: ObservedCostSource = reportedAdmitted ? 'provider_reported' : 'estimated';
    priced = {
      ...normalized,
      provider: pricing.provider,
      model: pricing.model,
      routeId: pricing.routeId ?? null,
      costDollars: reportedAdmitted ? (reportedCostUsd as number) : estimateDollars,
      costSource,
    };
  }
  (target.providerCallObservations ??= []).push(priced);
  if (priced.costDollars !== undefined) {
    target.providerCostDollars = nonNegative(target.providerCostDollars) + priced.costDollars;
  }
  addServerToolCounts(target, observation);
  const evidence = pricing ? hostedCodeExecutionEvidence(pricing.provider, observation) : undefined;
  if (
    evidence &&
    hostedCodeExecutionMicrousd(evidence, observation.dynamicFilteringWebTool === true) > 0
  ) {
    target.hostedCodeExecution = mergeHostedCodeExecution(target.hostedCodeExecution, evidence);
  }
}

export function mergeObservedProviderUsage(
  target: ObservedProviderUsage | undefined,
  source: ObservedProviderUsage,
): void {
  if (!target) return;
  target.providerCalls += source.providerCalls;
  target.inputTokens += source.inputTokens;
  target.outputTokens += source.outputTokens;
  target.cacheReadTokens += source.cacheReadTokens;
  target.cacheWriteTokens += source.cacheWriteTokens;
  target.cacheWrite1hTokens += source.cacheWrite1hTokens;
  addTwelveHourWrites(target, source.cacheWrite12hTokens);
  target.reasoningTokens += source.reasoningTokens;
  if (source.providerCallObservations?.length) {
    (target.providerCallObservations ??= []).push(
      ...source.providerCallObservations.map((observation) => ({ ...observation })),
    );
  }
  if (source.providerCostDollars !== undefined) {
    target.providerCostDollars =
      nonNegative(target.providerCostDollars) + nonNegative(source.providerCostDollars);
  }
  addServerToolCounts(target, source);
  if (source.hostedCodeExecution) {
    target.hostedCodeExecution = mergeHostedCodeExecution(
      target.hostedCodeExecution,
      source.hostedCodeExecution,
    );
  }
  addToolSpend(target, source.toolSpendMicrousd);
  addAbsorbedSpend(target, source.absorbedMicrousd);
}

/** Kept absent while zero, as a usage record without 12-hour writes always was. */
function addTwelveHourWrites(target: ObservedProviderUsage, tokens: number | undefined): void {
  const total = nonNegative(target.cacheWrite12hTokens) + nonNegative(tokens);
  if (total > 0) target.cacheWrite12hTokens = total;
}

export function addToolSpend(target: ObservedProviderUsage, microusd: number | undefined): void {
  const toolSpendMicrousd = nonNegative(target.toolSpendMicrousd) + nonNegative(microusd);
  if (toolSpendMicrousd > 0) target.toolSpendMicrousd = toolSpendMicrousd;
}

export function addAbsorbedSpend(
  target: ObservedProviderUsage,
  microusd: number | undefined,
): void {
  const absorbedMicrousd = nonNegative(target.absorbedMicrousd) + nonNegative(microusd);
  if (absorbedMicrousd > 0) target.absorbedMicrousd = absorbedMicrousd;
}

/**
 * The aggregate split for pricing when calls were not all observed: each call
 * observed as fast is priced on its own at its tier, and the rest of the tokens
 * at the standard rate, so one fast call never reprices the whole turn.
 */
function splitAggregateBySpeed(usage: ObservedProviderUsage): {
  fast: ProviderUsageObservation[];
  standard: TokenUsage;
} {
  const fast = (usage.providerCallObservations ?? []).filter(
    (observation) => observation.speed === 'fast',
  );
  const less = (total: number, pick: (observation: ProviderUsageObservation) => number) =>
    nonNegative(total - fast.reduce((sum, observation) => sum + pick(observation), 0));
  const inputTokens = less(usage.inputTokens, (observation) => observation.inputTokens);
  const outputTokens = less(usage.outputTokens, (observation) => observation.outputTokens);
  return {
    fast,
    standard: {
      promptTokens: inputTokens,
      completionTokens: outputTokens,
      totalTokens: inputTokens + outputTokens,
      cacheReadInputTokens: less(
        usage.cacheReadTokens,
        (observation) => observation.cacheReadTokens,
      ),
      cacheCreationInputTokens: less(
        usage.cacheWriteTokens,
        (observation) => observation.cacheWriteTokens,
      ),
      cacheCreation1hInputTokens: less(
        usage.cacheWrite1hTokens,
        (observation) => observation.cacheWrite1hTokens,
      ),
      cacheCreation12hInputTokens: less(nonNegative(usage.cacheWrite12hTokens), (observation) =>
        nonNegative(observation.cacheWrite12hTokens),
      ),
    },
  };
}

function observedCallProviderCostDollars(
  observation: ProviderUsageObservation,
  fallbackPricing: ProviderUsagePricingContext,
): number {
  const recordedCost = observation.costDollars;
  if (Number.isFinite(recordedCost) && recordedCost !== undefined && recordedCost >= 0) {
    return recordedCost;
  }
  return LLMCostCalculator.calculateCostDollars(
    observation.provider ?? fallbackPricing.provider,
    observation.model ?? fallbackPricing.model,
    toTokenUsage(observation),
    undefined,
    observation.routeId ?? fallbackPricing.routeId,
  );
}

export function calculateObservedProviderUsageCostDollars(
  usage: ObservedProviderUsage,
  fallbackPricing: ProviderUsagePricingContext,
): number {
  const observations = usage.providerCallObservations;
  if (observations?.length === usage.providerCalls && observations.length > 0) {
    return observations.reduce(
      (total, observation) => total + observedCallProviderCostDollars(observation, fallbackPricing),
      0,
    );
  }

  const { fast, standard } = splitAggregateBySpeed(usage);
  return (
    fast.reduce(
      (total, observation) => total + observedCallProviderCostDollars(observation, fallbackPricing),
      0,
    ) +
    LLMCostCalculator.calculateCostDollars(
      fallbackPricing.provider,
      fallbackPricing.model,
      standard,
      undefined,
      fallbackPricing.routeId,
    )
  );
}

/**
 * The ledger's unit since 0182. Work that produced nothing costs nothing, and
 * work that produced anything costs at least one microUSD. The one-cent floor
 * this replaced overcharged a sub-cent turn elevenfold and made a hundred
 * sub-cent turns cost more than a single call of the same total.
 */
function toLedgerMicrousd(dollars: number): number {
  return dollars > 0 ? Math.max(1, Math.ceil(dollars * MICROUSD_PER_USD)) : 0;
}

function toLedgerCents(microusd: number): number {
  return microusd > 0 ? Math.max(1, Math.ceil(microusd / MICROUSD_PER_LEDGER_CENT)) : 0;
}

/**
 * What the user owes for observed usage: the model's official list price,
 * whichever route actually served it, priced per call in the ledger's unit.
 *
 * The chat paths bill `calculateListCostMicrousd` and report the served route's
 * cost separately as COGS; this is the same price for a turn that ran a tool
 * loop or ran durably. An observation whose model has no published list sheet
 * falls back to its route cost, which is what the caller would have been
 * charged anyway.
 */
export function observedListLedgerMicrousd(
  usage: ObservedProviderUsage,
  fallbackPricing: ProviderUsagePricingContext,
): number {
  const observedCallListMicrousd = (observation: ProviderUsageObservation): number =>
    LLMCostCalculator.calculateListCostMicrousd(
      observation.provider ?? fallbackPricing.provider,
      observation.model ?? fallbackPricing.model,
      toTokenUsage(observation),
    ) ?? toLedgerMicrousd(observedCallProviderCostDollars(observation, fallbackPricing));

  const observations = usage.providerCallObservations;
  if (observations?.length === usage.providerCalls && observations.length > 0) {
    return observations.reduce(
      (total, observation) => total + observedCallListMicrousd(observation),
      0,
    );
  }

  const { fast, standard } = splitAggregateBySpeed(usage);
  const standardList = LLMCostCalculator.calculateListCostMicrousd(
    fallbackPricing.provider,
    fallbackPricing.model,
    standard,
  );
  if (standardList === null && fast.length === 0) {
    return observedProviderUsageLedgerMicrousd(usage, fallbackPricing);
  }
  return (
    fast.reduce((total, observation) => total + observedCallListMicrousd(observation), 0) +
    (standardList ??
      toLedgerMicrousd(
        LLMCostCalculator.calculateCostDollars(
          fallbackPricing.provider,
          fallbackPricing.model,
          standard,
          undefined,
          fallbackPricing.routeId,
        ),
      ))
  );
}

/**
 * What observed usage is billed at, tokens at list price plus the provider's
 * own server tools: the figure a turn settles on, and the spend its rolling
 * windows count it at while it is still running.
 */
export function observedManagedUsageChargeMicrousd(
  usage: ObservedProviderUsage,
  pricing: ProviderUsagePricingContext,
): number {
  if (!hasObservedProviderUsage(usage)) return 0;
  return (
    observedListLedgerMicrousd(usage, pricing) +
    priceServerToolUsage({
      provider: pricing.provider,
      webSearchRequests: usage.webSearchRequests,
      webFetchRequests: usage.webFetchRequests,
      hostedCodeExecution: usage.hostedCodeExecution,
    }).chargeMicrousd
  );
}

export function observedProviderUsageLedgerMicrousd(
  usage: ObservedProviderUsage,
  fallbackPricing: ProviderUsagePricingContext,
): number {
  return toLedgerMicrousd(calculateObservedProviderUsageCostDollars(usage, fallbackPricing));
}

export function observedTurnCost(
  usage: ObservedProviderUsage,
  pricing: ProviderUsagePricingContext,
): {
  tokenMicrousd: number;
  toolMicrousd: number;
  absorbedMicrousd?: number;
  serverToolMicrousd?: number;
} {
  const serverToolMicrousd = priceServerToolUsage({
    provider: pricing.provider,
    webSearchRequests: usage.webSearchRequests,
    webFetchRequests: usage.webFetchRequests,
    hostedCodeExecution: usage.hostedCodeExecution,
  }).providerMicrousd;
  return {
    tokenMicrousd: observedProviderUsageLedgerMicrousd(usage, pricing),
    toolMicrousd: serverToolMicrousd + nonNegative(usage.toolSpendMicrousd),
    ...(usage.absorbedMicrousd ? { absorbedMicrousd: usage.absorbedMicrousd } : {}),
    ...(serverToolMicrousd > 0 ? { serverToolMicrousd } : {}),
  };
}

/** What a failed turn the account pays nothing for still cost the company. */
export function absorbedTurnCost(
  usage: ObservedProviderUsage,
  pricing: ProviderUsagePricingContext,
): {
  tokenMicrousd: 0;
  toolMicrousd: 0;
  absorbedMicrousd: number;
  oneCallMicrousd: number;
  serverToolMicrousd?: number;
} {
  const { tokenMicrousd, toolMicrousd, absorbedMicrousd, serverToolMicrousd } = observedTurnCost(
    usage,
    pricing,
  );
  return {
    tokenMicrousd: 0,
    toolMicrousd: 0,
    absorbedMicrousd: tokenMicrousd + toolMicrousd + nonNegative(absorbedMicrousd),
    // Nothing was delivered, so more than one call means the same question was asked again.
    oneCallMicrousd: Math.ceil((tokenMicrousd + toolMicrousd) / Math.max(1, usage.providerCalls)),
    ...(serverToolMicrousd === undefined ? {} : { serverToolMicrousd }),
  };
}

/**
 * How a run without a reader settles once it failed. What its tools did is charged; a run that gave
 * nothing at all costs the account nothing, and what the provider billed is booked as absorbed.
 */
export function failedRunSettlement(run: {
  spentMicrousd: number;
  delivered: boolean;
  /** The provider failed by itself, so the account's day for uncharged turns never charges the run. */
  neverCharged?: boolean;
}): {
  outcome: 'completed' | 'failed';
  actualCostMicrousd: number;
  absorbedProviderCostMicrousd?: number;
  absorbedReason?: string;
  neverCharged?: true;
} {
  if (run.spentMicrousd <= 0) return { outcome: 'failed', actualCostMicrousd: 0 };
  if (run.delivered) return { outcome: 'completed', actualCostMicrousd: run.spentMicrousd };
  return {
    outcome: 'failed',
    actualCostMicrousd: 0,
    absorbedProviderCostMicrousd: run.spentMicrousd,
    absorbedReason: 'provider_failed_after_output',
    ...(run.neverCharged ? { neverCharged: true as const } : {}),
  };
}

export function observedProviderUsageLedgerCents(
  usage: ObservedProviderUsage,
  fallbackPricing: ProviderUsagePricingContext,
): number {
  return toLedgerCents(observedProviderUsageLedgerMicrousd(usage, fallbackPricing));
}

export function hasObservedProviderUsage(usage: ObservedProviderUsage): boolean {
  return usage.providerCalls > 0;
}

export interface FinalizeObservedManagedUsageInput {
  reservation: ManagedUsageRequestReservation;
  provider: string;
  model: string;
  usage: ObservedProviderUsage;
  reason: string;
  /** Any end short of completion, a failure included: with no observed usage the hold is released. */
  cancelled?: boolean;
  /** The user stopped the turn; its charged cost is recorded as stopped, not delivered. */
  stopped?: boolean;
  /** What the account pays is never more than the hold, whatever the usage comes to. */
  withinHold?: boolean;
  /** The turn failed and is not charged while the account's day has room: what it cost is booked as absorbed spend. */
  uncharged?: boolean;
  /** An uncharged turn the provider failed by itself: the day never charges it. */
  neverCharged?: boolean;
  cpst?: CpstUsageFields;
  attempt?: GenerationAttempt | null;
}

export function finalizeObservedManagedUsage(
  input: FinalizeObservedManagedUsageInput,
): Promise<ManagedUsageFinalization> {
  const observed = hasObservedProviderUsage(input.usage);

  if (input.cancelled && !observed) {
    return finalizeManagedUsageRequest({
      ...input.reservation,
      ...(input.attempt !== undefined ? { attempt: input.attempt } : {}),
      outcome: 'failed',
      actualCostMicrousd: 0,
      usage: {
        accounting: 'released_no_observed_provider_usage',
        reason: input.reason,
        providerCalls: 0,
        ...input.cpst,
      },
    });
  }

  if (!observed) {
    return finalizeManagedUsageRequest({
      ...input.reservation,
      ...(input.attempt !== undefined ? { attempt: input.attempt } : {}),
      outcome: 'completed',
      actualCostMicrousd: estimateMicrousdOf(input.reservation),
      usage: {
        accounting: 'reservation_estimate_no_provider_usage',
        reason: input.reason,
        providerCalls: 0,
        ...input.cpst,
      },
    });
  }

  const totalTokens = input.usage.inputTokens + input.usage.outputTokens;
  const pricing: ProviderUsagePricingContext = {
    provider: input.provider,
    model: input.model,
  };
  const serverTools = priceServerToolUsage({
    provider: input.provider,
    webSearchRequests: input.usage.webSearchRequests,
    webFetchRequests: input.usage.webFetchRequests,
    hostedCodeExecution: input.usage.hostedCodeExecution,
  });
  if (input.uncharged) {
    return finalizeManagedUsageRequest({
      ...input.reservation,
      ...(input.attempt !== undefined ? { attempt: input.attempt } : {}),
      outcome: 'failed',
      actualCostMicrousd: 0,
      absorbedProviderCostMicrousd: observedProviderCostMicrousd(input.usage, pricing),
      absorbedReason: 'provider_failed_after_output',
      ...(input.neverCharged ? { neverCharged: true } : {}),
      usage: {
        accounting: 'released_failed_turn',
        reason: input.reason,
        ...input.usage,
        totalTokens,
        ...input.cpst,
      },
    });
  }
  const chargeMicrousd = observedManagedUsageChargeMicrousd(input.usage, pricing);
  const actualCostMicrousd = input.withinHold
    ? Math.min(chargeMicrousd, estimateMicrousdOf(input.reservation))
    : chargeMicrousd;
  const providerCostMicrousd =
    observedProviderUsageLedgerMicrousd(input.usage, pricing) + serverTools.providerMicrousd;
  // Provider-hosted searches stay in this one row (E2E-95); the count and
  // their part of the provider cost are named so analytics can read them.
  const searchCalls = nonNegative(input.usage.webSearchRequests);
  const hostedSearch =
    searchCalls > 0
      ? {
          searchCalls,
          searchCostMicrousd:
            searchCalls *
            nativeServerToolMicrousdPerRequest(
              normalizeProviderId(input.provider) ?? '',
              'web_search',
            ),
        }
      : {};

  return finalizeManagedUsageRequest({
    ...input.reservation,
    ...(input.attempt !== undefined ? { attempt: input.attempt } : {}),
    ...(input.stopped === true ? { stopped: true } : {}),
    outcome: 'completed',
    actualCostMicrousd,
    providerCostMicrousd,
    usage: {
      accounting: 'observed_provider_usage',
      reason: input.reason,
      ...input.usage,
      totalTokens,
      ...hostedSearch,
      ...input.cpst,
    },
  });
}

/** What observed usage cost the company at the served route's price, tokens plus provider server tools. */
export function observedProviderCostMicrousd(
  usage: ObservedProviderUsage,
  pricing: ProviderUsagePricingContext,
): number {
  if (!hasObservedProviderUsage(usage)) return 0;
  return (
    observedProviderUsageLedgerMicrousd(usage, pricing) +
    priceServerToolUsage({
      provider: pricing.provider,
      webSearchRequests: usage.webSearchRequests,
      webFetchRequests: usage.webFetchRequests,
      hostedCodeExecution: usage.hostedCodeExecution,
    }).providerMicrousd
  );
}

interface PendingAbsorbedAttempt {
  attemptRef: string;
  reason: AbsorbedManagedUsageReason;
  usage: ObservedProviderUsage;
  pricing: ProviderUsagePricingContext;
}

/**
 * Provider attempts of one turn whose spend the company pays and the customer
 * never sees charged: an attempt retried or rotated away from, or one timed out
 * or abandoned. They are held apart from the turn's billed usage and booked as
 * absorbed rows, each capped by the turn's hold in the ledger (0444), so no
 * number of retries can make one turn absorb more than it was admitted for.
 */
export interface AbsorbedAttemptAccumulator {
  /** Holds an attempt's usage apart from the billed total. Noting one reference twice keeps the first. */
  note(
    attemptRef: string,
    reason: AbsorbedManagedUsageReason,
    usage: ObservedProviderUsage,
    pricing: ProviderUsagePricingContext,
  ): void;
  /** What the noted attempts cost the company, before any cap. */
  pendingMicrousd(): number;
  /** Books every noted attempt against the turn; returns what the ledger granted in total. */
  flush(reservation: ManagedUsageRequestReservation): Promise<number>;
}

export function createAbsorbedAttemptAccumulator(): AbsorbedAttemptAccumulator {
  const pending = new Map<string, PendingAbsorbedAttempt>();
  return {
    note(attemptRef, reason, usage, pricing) {
      if (pending.has(attemptRef) || !hasObservedProviderUsage(usage)) return;
      const copy = createObservedProviderUsage();
      mergeObservedProviderUsage(copy, usage);
      pending.set(attemptRef, { attemptRef, reason, usage: copy, pricing });
    },
    pendingMicrousd() {
      let total = 0;
      for (const attempt of pending.values()) {
        total += observedProviderCostMicrousd(attempt.usage, attempt.pricing);
      }
      return total;
    },
    async flush(reservation) {
      let granted = 0;
      const attempts = [...pending.values()];
      pending.clear();
      for (const attempt of attempts) {
        const booking = await recordAbsorbedManagedUsage({
          reservation,
          attemptRef: attempt.attemptRef,
          reason: attempt.reason,
          providerCostMicrousd: observedProviderCostMicrousd(attempt.usage, attempt.pricing),
          provider: attempt.pricing.provider,
          model: attempt.pricing.model,
          usage: {
            accounting: 'absorbed_provider_attempt',
            ...attempt.usage,
            totalTokens: attempt.usage.inputTokens + attempt.usage.outputTokens,
          },
        });
        granted += booking?.grantedMicrousd ?? 0;
      }
      return granted;
    },
  };
}

/**
 * Errors that mean AGI walked away from an attempt the provider had already
 * accepted: our own first-token or stream deadline, or the run being stopped.
 * The provider can bill the prompt it processed even though nothing came back.
 * A provider refusal (an HTTP error) is not one: an unprocessed request is not
 * billed.
 */
const ABANDONED_ATTEMPT_ERROR_NAMES: ReadonlySet<string> = new Set([
  'ProviderFirstTokenDeadlineError',
  'ProviderStreamDeadlineError',
  'AbortError',
  'TimeoutError',
]);

export function providerAttemptWasAbandoned(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  return error instanceof Error && ABANDONED_ATTEMPT_ERROR_NAMES.has(error.name);
}

/**
 * Records an attempt abandoned before the provider reported any usage as
 * absorbed spend: its prompt, estimated, at the served route's price. Never a
 * customer charge, and capped with the turn's other absorbed spend by its hold.
 */
export async function recordAbandonedProviderAttempt(input: {
  reservation: ManagedUsageRequestReservation;
  attemptRef: string;
  usage: ProviderUsageObservationInput;
  pricing: ProviderUsagePricingContext;
}): Promise<void> {
  const usage = createObservedProviderUsage();
  accumulateObservedProviderUsage(usage, input.usage, input.pricing);
  if (usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens <= 0) return;
  const accumulator = createAbsorbedAttemptAccumulator();
  accumulator.note(input.attemptRef, 'attempt_abandoned', usage, input.pricing);
  await accumulator.flush(input.reservation);
}

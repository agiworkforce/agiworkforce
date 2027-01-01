import 'server-only';
import {
  applyInputTokenPricingTiers,
  getModelMetadataById,
  getProviderCacheTokenBillingClass,
  getProviderConfig,
  getProviderReasoningTokenBillingClass,
  isModelPromoExpired,
  normalizeModelId,
  resolveEffectiveModelPricingForInputTokens,
} from '@agiworkforce/types';
import * as modelCatalogRegistry from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import { getOptionalEnv } from '@shared/utils/env';

export function isCacheTokensDisjointFromInput(providerId: string | null | undefined): boolean {
  if (!providerId) return false;
  return getProviderCacheTokenBillingClass(providerId) === 'additional_to_input';
}

export function isReasoningTokensDisjointFromOutput(
  providerId: string | null | undefined,
): boolean {
  if (!providerId) return false;
  return getProviderReasoningTokenBillingClass(providerId) === 'additional_to_output';
}

export interface RoutePriceSheet {
  provider: string;
  isDefault: boolean;
  inputPerMillion: number | null;
  outputPerMillion: number | null;
  cacheReadPerMillion: number | null;
  cacheWritePerMillion: number | null;
  cacheWrite1hPerMillion: number | null;
  cacheWrite12hPerMillion?: number | null;
  promoExpiresAt?: string | null;
  postPromoPrices?: RoutePostPromoPrices | null;
  inputTokenPricingTiers?: readonly RouteInputTokenPricingTier[];
}

interface RoutePostPromoPrices {
  input?: number;
  output?: number;
  cached_input?: number;
  cached_write?: number;
  cached_write_1h?: number;
  cached_write_12h?: number;
}

interface RouteInputTokenPricingTier {
  thresholdTokens: number;
  thresholdBoundary?: 'inclusive' | 'exclusive';
  inputPerMillion: number;
  outputPerMillion: number;
  cacheReadPerMillion?: number;
  cacheWritePerMillion?: number;
  cacheWrite1hPerMillion?: number;
  cacheWrite12hPerMillion?: number;
}

export interface RouteRegistryPricingLookup {
  getRoutePricing?: (routeId: string) => RoutePriceSheet | null | undefined;
  getRoutePricingForModel?: (modelId: string) => RoutePriceSheet[] | undefined;
}

const registryModuleLookup = modelCatalogRegistry as unknown as RouteRegistryPricingLookup;
let routeRegistryLookup: RouteRegistryPricingLookup = registryModuleLookup;

function registryExport<Key extends keyof RouteRegistryPricingLookup>(
  lookup: RouteRegistryPricingLookup,
  key: Key,
): RouteRegistryPricingLookup[Key] | undefined {
  return key in lookup ? lookup[key] : undefined;
}

export function setRouteRegistryPricingLookup(lookup: RouteRegistryPricingLookup | null): void {
  routeRegistryLookup = lookup ?? registryModuleLookup;
}

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  reasoningTokens?: number;
  cacheReadInputTokens?: number;
  cacheCreationInputTokens?: number;
  cacheCreation1hInputTokens?: number;
  /** The part of `cacheCreationInputTokens` written with a 12-hour lifetime (OpenAI). */
  cacheCreation12hInputTokens?: number;
  /** The output tier that served the call, as the provider reported it. */
  speed?: 'standard' | 'fast';
}

export interface ModelPricing {
  inputCostPer1MTokens: number;
  outputCostPer1MTokens: number;
  cachedInputCostPer1MTokens?: number;
  cachedWriteCostPer1MTokens?: number;
  cachedWrite1hCostPer1MTokens?: number;
  /** The provider's 12-hour write rate; absent where the model declares none. */
  cachedWrite12hCostPer1MTokens?: number;
  cacheTokensDisjointFromInput?: boolean;
  reasoningTokensDisjointFromOutput?: boolean;
}

export type CacheRateInputs = Pick<
  ModelPricing,
  | 'inputCostPer1MTokens'
  | 'cachedInputCostPer1MTokens'
  | 'cachedWriteCostPer1MTokens'
  | 'cachedWrite1hCostPer1MTokens'
  | 'cachedWrite12hCostPer1MTokens'
  | 'cacheTokensDisjointFromInput'
>;

export const CACHE_WRITE_FALLBACK_MULTIPLIERS = {
  write5m: 1.25,
  write1h: 2,
} as const;

export function resolveCacheRates(pricing: CacheRateInputs): {
  read: number;
  write5m: number;
  write1h: number;
  write12h: number;
} {
  const input = pricing.inputCostPer1MTokens;
  const disjoint = pricing.cacheTokensDisjointFromInput === true;
  const write5m =
    pricing.cachedWriteCostPer1MTokens ??
    (disjoint ? input * CACHE_WRITE_FALLBACK_MULTIPLIERS.write5m : input);
  return {
    read: pricing.cachedInputCostPer1MTokens ?? input,
    write5m,
    write1h:
      pricing.cachedWrite1hCostPer1MTokens ??
      (disjoint ? input * CACHE_WRITE_FALLBACK_MULTIPLIERS.write1h : input),
    // A 12-hour write is never priced as a one-hour write: the lifetimes belong
    // to different providers and cost different multiples of the input rate. A
    // model that declares no 12-hour rate bills those tokens at its standard
    // write rate, the rate they were billed at before the count existed.
    write12h: pricing.cachedWrite12hCostPer1MTokens ?? write5m,
  };
}

const FALLBACK_PRICING: ModelPricing = {
  inputCostPer1MTokens: 1.0,
  outputCostPer1MTokens: 4.0,
};

const UNPRICED_MODEL_POLICY_ENV_VAR = 'AGI_PRICING_UNPRICED_POLICY';
const UNPRICED_MODEL_POLICY_WARN = 'warn';
const UNPRICED_MODEL_POLICY_REFUSE = 'refuse';
type UnpricedModelPolicy = typeof UNPRICED_MODEL_POLICY_WARN | typeof UNPRICED_MODEL_POLICY_REFUSE;

export class UnpricedModelError extends Error {
  readonly code = 'unpriced_model';
  readonly provider: string;
  readonly model: string;

  constructor(provider: string, model: string) {
    super(
      `No registry, route or provider-default price is declared for ${provider}/${model}. Set ` +
        `${UNPRICED_MODEL_POLICY_ENV_VAR}=${UNPRICED_MODEL_POLICY_WARN} to allow emergency ` +
        'fallback pricing while the catalog is repaired.',
    );
    this.name = 'UnpricedModelError';
    this.provider = provider;
    this.model = model;
  }
}

function resolveUnpricedModelPolicy(): UnpricedModelPolicy {
  return getOptionalEnv(UNPRICED_MODEL_POLICY_ENV_VAR) === UNPRICED_MODEL_POLICY_WARN
    ? UNPRICED_MODEL_POLICY_WARN
    : UNPRICED_MODEL_POLICY_REFUSE;
}

let unpricedModelFallbackCount = 0;

export function getUnpricedModelFallbackCount(): number {
  return unpricedModelFallbackCount;
}

export function resetUnpricedModelFallbackCount(): void {
  unpricedModelFallbackCount = 0;
}

function resolveUnpricedFallback(provider: string, model: string): ModelPricing {
  if (resolveUnpricedModelPolicy() === UNPRICED_MODEL_POLICY_WARN) {
    unpricedModelFallbackCount += 1;
    logger.warn(
      {
        provider,
        model,
        event: 'llm_cost_calculator_unpriced_model_fallback',
        fallbackCount: unpricedModelFallbackCount,
      },
      'LLM cost calculator: no price declared for this model, applying emergency fallback pricing',
    );
    return FALLBACK_PRICING;
  }
  throw new UnpricedModelError(provider, model);
}
const DEFAULT_ESTIMATED_COMPLETION_TOKENS = 1000;

/**
 * Usage counted the way `servedBy` reports it, restated the way `pricedAs`
 * reports it. Cached tokens sit inside one provider's prompt count and beside
 * another's, and reasoning inside or beside the output, so counts priced under
 * the wrong provider's rule bill those tokens twice or not at all.
 */
function restateUsage(usage: TokenUsage, servedBy: string, pricedAs: string): TokenUsage {
  if (!usage) return usage;
  const from = normalizeProviderId(servedBy);
  const to = normalizeProviderId(pricedAs);
  const restated = { ...usage };
  const cacheBeside = isCacheTokensDisjointFromInput(to);
  if (isCacheTokensDisjointFromInput(from) !== cacheBeside) {
    const cached =
      Math.max(0, usage.cacheReadInputTokens ?? 0) +
      Math.max(0, usage.cacheCreationInputTokens ?? 0);
    restated.promptTokens = Math.max(0, usage.promptTokens + (cacheBeside ? -cached : cached));
  }
  const reasoningBeside = isReasoningTokensDisjointFromOutput(to);
  if (isReasoningTokensDisjointFromOutput(from) !== reasoningBeside) {
    const reported = Math.max(0, usage.reasoningTokens ?? 0);
    const reasoning = reasoningBeside ? Math.min(reported, usage.completionTokens) : reported;
    restated.reasoningTokens = reasoning;
    restated.completionTokens = usage.completionTokens + (reasoningBeside ? -reasoning : reasoning);
  }
  return restated;
}

export const PROVIDER_ALIASES: Readonly<Record<string, string>> = {
  grok: 'xai',
  x_ai: 'xai',
  zhipuai: 'zhipu',
  zhipu_ai: 'zhipu',
  managedcloud: 'managed_cloud',
  'managed-cloud': 'managed_cloud',
  openrouter: 'open_router',
  'open-router': 'open_router',
};

export function normalizeProviderId(provider: string | null | undefined): string | null {
  if (!provider) {
    return null;
  }

  const normalizedProvider = provider.trim().toLowerCase();
  return PROVIDER_ALIASES[normalizedProvider] ?? normalizedProvider;
}

export function normalizeRouteId(routeId: string): string {
  const separator = routeId.indexOf('/');
  if (separator <= 0) return routeId;
  const provider = normalizeProviderId(routeId.slice(0, separator)) ?? '';
  return `${provider}${routeId.slice(separator)}`;
}

/**
 * Rounds a charge up to a whole unit without charging for floating-point
 * noise. A price sum such as $0.80 + $0.40 is 1.2000000000000002 dollars in
 * binary, so a bare ceil bills one extra unit for an exact amount, and one
 * large call then costs more than the same tokens split across many calls.
 * Anything within a millionth of a unit of a whole number is that number.
 */
const FLOAT_NOISE_UNITS = 1e-6;

function ceilUnits(units: number): number {
  const nearest = Math.round(units);
  return Math.abs(units - nearest) < FLOAT_NOISE_UNITS ? nearest : Math.ceil(units);
}

export class LLMCostCalculator {
  private static resolveTierInputTokens(
    provider: string,
    model: string,
    now: Date,
    promptTokens: number,
    cacheReadTokens = 0,
    cacheCreationTokens = 0,
    routeId?: string | null,
  ): number {
    const untieredPricing = this.getPricing(provider, model, now, 0, routeId);
    return untieredPricing.cacheTokensDisjointFromInput
      ? promptTokens + cacheReadTokens + cacheCreationTokens
      : promptTokens;
  }

  /**
   * Whole ledger cents, never dollars, with a one-cent floor on any non-empty
   * provider work. Read as dollars, a sub-cent call becomes a whole dollar.
   * The floor is arbitrage in both directions: it overcharges a sub-cent turn
   * elevenfold and makes a hundred of them cost more than one call of the same
   * total. The managed-usage ledger settles in microUSD since 0182, so billing
   * paths call the microUSD calculators below; this remains for the surfaces
   * that report a whole-cent figure and for callers not yet migrated.
   * @throws Never - returns 0 on error for safety
   */
  static calculateCost(
    provider: string,
    model: string,
    usage: TokenUsage,
    now: Date = new Date(),
    routeId?: string | null,
  ): number {
    const costCents = this.calculateCostDollars(provider, model, usage, now, routeId) * 100;
    return costCents > 0 ? Math.max(1, ceilUnits(costCents)) : 0;
  }

  /**
   * The route a model's official price is published on: its own developer's
   * API. Every alternative route serves the same model at or under this sheet,
   * and it is the price a user is billed regardless of which route served.
   */
  static listPriceRoute(model: string): { provider: string; routeId: string } | null {
    const canonicalModelId = normalizeModelId(model) ?? model;
    const metadata = getModelMetadataById(canonicalModelId);
    if (!metadata) return null;
    return { provider: metadata.provider, routeId: `${metadata.provider}/${canonicalModelId}` };
  }

  /**
   * What the list route charges for usage `servedBy` counted. `servedBy` is the
   * provider whose adapter reported the counts, which is not the maker the list
   * price belongs to when a gateway or another host answered.
   */
  private static listPriced(
    servedBy: string,
    model: string,
    usage: TokenUsage,
  ): { provider: string; routeId: string; usage: TokenUsage } | null {
    const list = this.listPriceRoute(model);
    return list && { ...list, usage: restateUsage(usage, servedBy, list.provider) };
  }

  /** Whole cents with the floor of `calculateCost`; the ledger bills `calculateListCostMicrousd`. */
  static calculateListCost(
    servedBy: string,
    model: string,
    usage: TokenUsage,
    now: Date = new Date(),
  ): number | null {
    const list = this.listPriced(servedBy, model, usage);
    return list && this.calculateCost(list.provider, model, list.usage, now, list.routeId);
  }

  /**
   * The unit the ledger settles in. A turn that produced no tokens costs
   * nothing; a turn that produced any token costs at least one microUSD, so
   * splitting work cannot make it free and cannot make it cost more.
   */
  static calculateListCostMicrousd(
    servedBy: string,
    model: string,
    usage: TokenUsage,
    now: Date = new Date(),
  ): number | null {
    const list = this.listPriced(servedBy, model, usage);
    return list && this.calculateCostMicrousd(list.provider, model, list.usage, now, list.routeId);
  }

  static calculateListCostDollars(
    servedBy: string,
    model: string,
    usage: TokenUsage,
    now: Date = new Date(),
  ): number | null {
    const list = this.listPriced(servedBy, model, usage);
    return list && this.calculateCostDollars(list.provider, model, list.usage, now, list.routeId);
  }

  static estimateListCostMicrousd(
    model: string,
    estimatedPromptTokens: number,
    estimatedCompletionTokens?: number,
    now: Date = new Date(),
  ): number | null {
    const list = this.listPriceRoute(model);
    if (!list) return null;
    return this.estimateCostMicrousd(
      list.provider,
      model,
      estimatedPromptTokens,
      estimatedCompletionTokens,
      now,
    );
  }

  static estimateCostMicrousd(
    provider: string,
    model: string,
    estimatedPromptTokens: number,
    estimatedCompletionTokens: number = DEFAULT_ESTIMATED_COMPLETION_TOKENS,
    now: Date = new Date(),
  ): number {
    try {
      if (typeof estimatedPromptTokens !== 'number' || estimatedPromptTokens < 0) {
        logger.warn(
          { estimatedPromptTokens },
          'LLM cost calculator: Invalid prompt tokens estimate',
        );
        return 0;
      }
      const completionTokens =
        typeof estimatedCompletionTokens === 'number' && estimatedCompletionTokens >= 0
          ? estimatedCompletionTokens
          : DEFAULT_ESTIMATED_COMPLETION_TOKENS;

      return this.calculateCostMicrousd(
        provider,
        model,
        {
          promptTokens: estimatedPromptTokens,
          completionTokens,
          totalTokens: estimatedPromptTokens + completionTokens,
        },
        now,
      );
    } catch (error) {
      if (error instanceof UnpricedModelError) throw error;
      logger.error(
        { error, provider, model },
        'LLM cost calculator: Error in estimateCostMicrousd',
      );
      return 0;
    }
  }

  static calculateCostMicrousd(
    provider: string,
    model: string,
    usage: TokenUsage,
    now: Date = new Date(),
    routeId?: string | null,
  ): number {
    return ceilUnits(this.calculateCostDollars(provider, model, usage, now, routeId) * 1_000_000);
  }

  static calculateCostDollars(
    provider: string,
    model: string,
    usage: TokenUsage,
    now: Date = new Date(),
    routeId?: string | null,
  ): number {
    try {
      if (!provider || typeof provider !== 'string' || !model || typeof model !== 'string') {
        return this.calculateWithFallbackDollars(
          usage,
          resolveUnpricedFallback(String(provider), String(model)),
        );
      }

      if (
        !usage ||
        typeof usage.promptTokens !== 'number' ||
        typeof usage.completionTokens !== 'number'
      ) {
        logger.warn({ provider, model, usage }, 'LLM cost calculator: Invalid usage data');
        return 0;
      }

      const promptTokens = Math.max(0, usage.promptTokens);
      const completionTokens = Math.max(0, usage.completionTokens);
      const reasoningTokens = Math.max(0, usage.reasoningTokens ?? 0);
      const cacheReadTokens = Math.max(0, usage.cacheReadInputTokens ?? 0);
      const cacheCreationTokens = Math.max(0, usage.cacheCreationInputTokens ?? 0);
      const cacheCreation1hTokens = Math.min(
        cacheCreationTokens,
        Math.max(0, usage.cacheCreation1hInputTokens ?? 0),
      );
      const cacheCreation12hTokens = Math.min(
        cacheCreationTokens - cacheCreation1hTokens,
        Math.max(0, usage.cacheCreation12hInputTokens ?? 0),
      );
      const cacheCreation5mTokens =
        cacheCreationTokens - cacheCreation1hTokens - cacheCreation12hTokens;

      const tierInputTokens = this.resolveTierInputTokens(
        provider,
        model,
        now,
        promptTokens,
        cacheReadTokens,
        cacheCreationTokens,
        routeId,
      );
      const pricing = this.getPricing(provider, model, now, tierInputTokens, routeId);

      const {
        read: cacheReadRate,
        write5m: cacheWrite5mRate,
        write1h: cacheWrite1hRate,
        write12h: cacheWrite12hRate,
      } = resolveCacheRates(pricing);

      const billableInput = pricing.cacheTokensDisjointFromInput
        ? promptTokens
        : Math.max(0, promptTokens - cacheReadTokens - cacheCreationTokens);

      const inputCost = (billableInput / 1_000_000) * pricing.inputCostPer1MTokens;
      const cacheReadCost = (cacheReadTokens / 1_000_000) * cacheReadRate;
      const cacheWriteCost =
        (cacheCreation5mTokens / 1_000_000) * cacheWrite5mRate +
        (cacheCreation1hTokens / 1_000_000) * cacheWrite1hRate +
        (cacheCreation12hTokens / 1_000_000) * cacheWrite12hRate;
      const billableOutput =
        pricing.reasoningTokensDisjointFromOutput === true
          ? completionTokens + reasoningTokens
          : completionTokens;
      const outputCost = (billableOutput / 1_000_000) * pricing.outputCostPer1MTokens;

      const totalCostDollars = inputCost + cacheReadCost + cacheWriteCost + outputCost;
      return totalCostDollars * this.speedMultiplier(provider, model, usage.speed);
    } catch (error) {
      if (error instanceof UnpricedModelError) throw error;
      logger.error({ error, provider, model }, 'LLM cost calculator: Unexpected error');
      return 0;
    }
  }

  /**
   * A call served on a model's fast tier costs that tier's multiple of every
   * token rate. A fast call on a model with no declared tier is unpriced, never
   * billed at the standard rate.
   */
  static speedMultiplier(provider: string, model: string, speed: TokenUsage['speed']): number {
    if (speed !== 'fast') return 1;
    const canonical = normalizeModelId(model) ?? model;
    const multiplier = getModelMetadataById(canonical)?.fastTier?.priceMultiplier;
    if (!Number.isFinite(multiplier) || multiplier === undefined || multiplier < 1) {
      throw new UnpricedModelError(provider, `${model} (fast)`);
    }
    return multiplier;
  }

  /**
   * The most one call can cost when its whole prompt may be written to the
   * provider's prompt cache. A write costs more than plain input, so a budget
   * that lets a call cache must hold this rather than the plain price. Only the
   * leading `prefixTokens` (system text and tools) are ever written at a long
   * lifetime; the conversation after them is written at the short one.
   */
  static calculateCacheWriteCeilingMicrousd(
    provider: string,
    model: string,
    usage: Pick<TokenUsage, 'promptTokens' | 'completionTokens' | 'totalTokens'>,
    prefixTokens: number,
    now: Date = new Date(),
  ): number {
    const plainMicrousd = this.calculateCostMicrousd(provider, model, usage, now);
    const pricing = this.getPricing(provider, model, now, usage.promptTokens);
    const { write5m, write1h, write12h } = resolveCacheRates(pricing);
    const shortPremium = Math.max(0, write5m - pricing.inputCostPer1MTokens);
    const longPremium = Math.max(0, Math.max(write1h, write12h) - write5m);
    // Dollars per million tokens and microUSD per token are the same number.
    return (
      plainMicrousd +
      ceilUnits(
        shortPremium * usage.promptTokens +
          longPremium * Math.min(prefixTokens, usage.promptTokens),
      )
    );
  }

  static getCacheWriteCostPerMtok(
    provider: string,
    model: string,
    now: Date = new Date(),
    inputTokens = 0,
    cacheReadTokens = 0,
    cacheCreationTokens = 0,
    routeId?: string | null,
  ): number {
    try {
      const tierInputTokens = this.resolveTierInputTokens(
        provider,
        model,
        now,
        inputTokens,
        cacheReadTokens,
        cacheCreationTokens,
        routeId,
      );
      return resolveCacheRates(this.getPricing(provider, model, now, tierInputTokens, routeId))
        .write5m;
    } catch (error) {
      if (error instanceof UnpricedModelError) throw error;
      return FALLBACK_PRICING.inputCostPer1MTokens;
    }
  }

  static getCacheReadCostPerMtok(
    provider: string,
    model: string,
    now: Date = new Date(),
    inputTokens = 0,
    cacheReadTokens = 0,
    cacheCreationTokens = 0,
    routeId?: string | null,
  ): number {
    try {
      const tierInputTokens = this.resolveTierInputTokens(
        provider,
        model,
        now,
        inputTokens,
        cacheReadTokens,
        cacheCreationTokens,
        routeId,
      );
      return resolveCacheRates(this.getPricing(provider, model, now, tierInputTokens, routeId))
        .read;
    } catch (error) {
      if (error instanceof UnpricedModelError) throw error;
      return FALLBACK_PRICING.inputCostPer1MTokens;
    }
  }

  private static calculateWithFallbackDollars(usage: TokenUsage, pricing: ModelPricing): number {
    const promptTokens = Math.max(0, usage?.promptTokens || 0);
    const completionTokens = Math.max(0, usage?.completionTokens || 0);

    const inputCost = (promptTokens / 1_000_000) * pricing.inputCostPer1MTokens;
    const outputCost = (completionTokens / 1_000_000) * pricing.outputCostPer1MTokens;

    return inputCost + outputCost;
  }

  private static toModelPricingFromRouteSheet(
    sheet: RoutePriceSheet,
    fallbackProviderId: string | null,
    now: Date,
    inputTokens: number,
  ): ModelPricing | null {
    if (sheet.inputPerMillion === null || sheet.outputPerMillion === null) {
      return null;
    }
    const postPromo =
      sheet.postPromoPrices &&
      sheet.promoExpiresAt &&
      isModelPromoExpired({ promo_expires_at: sheet.promoExpiresAt }, now)
        ? sheet.postPromoPrices
        : null;
    const effective = applyInputTokenPricingTiers(
      {
        inputTokenPricingTiers: (sheet.inputTokenPricingTiers ?? []).map((tier) => ({
          thresholdTokens: tier.thresholdTokens,
          ...(tier.thresholdBoundary ? { thresholdBoundary: tier.thresholdBoundary } : {}),
          inputCost: tier.inputPerMillion,
          outputCost: tier.outputPerMillion,
          ...(tier.cacheReadPerMillion === undefined
            ? {}
            : { cached_input: tier.cacheReadPerMillion }),
          ...(tier.cacheWritePerMillion === undefined
            ? {}
            : { cached_write: tier.cacheWritePerMillion }),
          ...(tier.cacheWrite1hPerMillion === undefined
            ? {}
            : { cached_write_1h: tier.cacheWrite1hPerMillion }),
          ...(tier.cacheWrite12hPerMillion === undefined
            ? {}
            : { cached_write_12h: tier.cacheWrite12hPerMillion }),
        })),
      },
      {
        inputCost: postPromo?.input ?? sheet.inputPerMillion,
        outputCost: postPromo?.output ?? sheet.outputPerMillion,
        cached_input: postPromo?.cached_input ?? sheet.cacheReadPerMillion ?? undefined,
        cached_write: postPromo?.cached_write ?? sheet.cacheWritePerMillion ?? undefined,
        cached_write_1h: postPromo?.cached_write_1h ?? sheet.cacheWrite1hPerMillion ?? undefined,
        cached_write_12h: postPromo?.cached_write_12h ?? sheet.cacheWrite12hPerMillion ?? undefined,
      },
      inputTokens,
    );
    return {
      inputCostPer1MTokens: effective.inputCost,
      outputCostPer1MTokens: effective.outputCost,
      cachedInputCostPer1MTokens: effective.cached_input,
      cachedWriteCostPer1MTokens: effective.cached_write,
      cachedWrite1hCostPer1MTokens: effective.cached_write_1h,
      cachedWrite12hCostPer1MTokens: effective.cached_write_12h,
      cacheTokensDisjointFromInput: isCacheTokensDisjointFromInput(
        sheet.provider ?? fallbackProviderId,
      ),
      reasoningTokensDisjointFromOutput: isReasoningTokensDisjointFromOutput(
        sheet.provider ?? fallbackProviderId,
      ),
    };
  }

  private static resolveRegistryRoutePricing(
    routeId: string | null | undefined,
    providerId: string | null,
    modelId: string,
    now: Date,
    inputTokens: number,
  ): ModelPricing | null {
    const getRoutePricing = registryExport(routeRegistryLookup, 'getRoutePricing');
    const routeSheet = routeId ? getRoutePricing?.(routeId) : undefined;
    if (routeSheet) {
      const pricing = this.toModelPricingFromRouteSheet(routeSheet, providerId, now, inputTokens);
      if (pricing) return pricing;
    }

    const getRoutePricingForModel = registryExport(routeRegistryLookup, 'getRoutePricingForModel');
    const modelSheets = providerId ? getRoutePricingForModel?.(modelId) : undefined;
    const matchedSheet =
      modelSheets?.find((sheet) => sheet.provider === providerId && sheet.isDefault) ??
      modelSheets?.find((sheet) => sheet.provider === providerId);
    if (matchedSheet) {
      const pricing = this.toModelPricingFromRouteSheet(matchedSheet, providerId, now, inputTokens);
      if (pricing) return pricing;
    }

    return null;
  }

  static getPricing(
    provider: string,
    model: string,
    now: Date = new Date(),
    inputTokens = 0,
    routeId?: string | null,
  ): ModelPricing {
    try {
      const canonicalModelId = normalizeModelId(model);
      const providerId = normalizeProviderId(provider);
      const resolvedModelId = canonicalModelId ?? model;

      const registryRoutePricing = this.resolveRegistryRoutePricing(
        routeId,
        providerId,
        resolvedModelId,
        now,
        inputTokens,
      );
      const metadata = getModelMetadataById(resolvedModelId);
      if (registryRoutePricing) return registryRoutePricing;

      if (metadata) {
        const effective = resolveEffectiveModelPricingForInputTokens(metadata, now, inputTokens);
        return {
          inputCostPer1MTokens: effective.inputCost,
          outputCostPer1MTokens: effective.outputCost,
          cachedInputCostPer1MTokens: effective.cached_input,
          cachedWriteCostPer1MTokens: effective.cached_write,
          cachedWrite1hCostPer1MTokens: effective.cached_write_1h,
          cachedWrite12hCostPer1MTokens: effective.cached_write_12h,
          cacheTokensDisjointFromInput: isCacheTokensDisjointFromInput(metadata.provider),
          reasoningTokensDisjointFromOutput: isReasoningTokensDisjointFromOutput(metadata.provider),
        };
      }

      if (providerId) {
        const providerConfig = getProviderConfig(providerId);
        if (providerConfig?.defaultPricing) {
          logger.debug(
            { provider: providerId, model },
            'LLM cost calculator: Using provider default pricing from catalog',
          );
          return {
            inputCostPer1MTokens: providerConfig.defaultPricing.inputPerMillion,
            outputCostPer1MTokens: providerConfig.defaultPricing.outputPerMillion,
            reasoningTokensDisjointFromOutput: isReasoningTokensDisjointFromOutput(providerId),
          };
        }
      }

      return resolveUnpricedFallback(provider, model);
    } catch (error) {
      if (error instanceof UnpricedModelError) throw error;
      logger.error({ error, provider, model }, 'LLM cost calculator: price lookup failed');
      return resolveUnpricedFallback(provider, model);
    }
  }

  /**
   * Estimate cost before making request (for pre-check).
   * @throws UnpricedModelError when the model cannot be priced and
   *   AGI_PRICING_UNPRICED_POLICY is not set to warn.
   */
  static estimateCost(
    provider: string,
    model: string,
    estimatedPromptTokens: number,
    estimatedCompletionTokens: number = DEFAULT_ESTIMATED_COMPLETION_TOKENS,
    now: Date = new Date(),
  ): number {
    try {
      if (typeof estimatedPromptTokens !== 'number' || estimatedPromptTokens < 0) {
        logger.warn(
          { estimatedPromptTokens },
          'LLM cost calculator: Invalid prompt tokens estimate',
        );
        return 0;
      }

      if (typeof estimatedCompletionTokens !== 'number' || estimatedCompletionTokens < 0) {
        estimatedCompletionTokens = DEFAULT_ESTIMATED_COMPLETION_TOKENS;
      }

      return this.calculateCost(
        provider,
        model,
        {
          promptTokens: estimatedPromptTokens,
          completionTokens: estimatedCompletionTokens,
          totalTokens: estimatedPromptTokens + estimatedCompletionTokens,
        },
        now,
      );
    } catch (error) {
      if (error instanceof UnpricedModelError) throw error;
      logger.error({ error, provider, model }, 'LLM cost calculator: Error in estimateCost');
      return 0;
    }
  }

  static getInputCostPerMtok(
    provider: string,
    model: string,
    now: Date = new Date(),
    inputTokens = 0,
    cacheReadTokens = 0,
    cacheCreationTokens = 0,
    routeId?: string | null,
  ): number {
    try {
      const tierInputTokens = this.resolveTierInputTokens(
        provider,
        model,
        now,
        inputTokens,
        cacheReadTokens,
        cacheCreationTokens,
        routeId,
      );
      return this.getPricing(provider, model, now, tierInputTokens, routeId).inputCostPer1MTokens;
    } catch (error) {
      if (error instanceof UnpricedModelError) throw error;
      return FALLBACK_PRICING.inputCostPer1MTokens;
    }
  }
}

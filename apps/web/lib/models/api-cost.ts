import type { PublicModel, PublicModelPrice } from './public-models';

export interface ApiWorkload {
  /** Tokens sent with one request: the prompt, the history and any files. */
  readonly inputTokens: number;
  /** Tokens the model writes back for one request, reasoning included. */
  readonly outputTokens: number;
  readonly requestsPerMonth: number;
  /** Share of the input served from the provider's prompt cache, 0 to 1. */
  readonly cachedShare: number;
}

const TOKENS_PER_PRICE_UNIT = 1_000_000;

/** The rate one request pays: the base rate, or the longest prompt tier it passes. */
export function requestPrice(
  model: Pick<PublicModel, 'price' | 'longPromptTiers'>,
  inputTokens: number,
): PublicModelPrice {
  return model.longPromptTiers
    .filter((tier) => inputTokens > tier.aboveTokens)
    .reduce<PublicModelPrice & { aboveTokens?: number }>(
      (best, tier) => (tier.aboveTokens > (best.aboveTokens ?? 0) ? tier : best),
      model.price,
    );
}

/** US dollars a month at published API prices. Cache writes and batch rates are not counted. */
export function monthlyApiCost(
  model: Pick<PublicModel, 'price' | 'longPromptTiers'>,
  workload: ApiWorkload,
): number {
  const price = requestPrice(model, workload.inputTokens);
  const cachedTokens =
    price.cachedInputCost === null ? 0 : workload.inputTokens * workload.cachedShare;
  const perRequest =
    (workload.inputTokens - cachedTokens) * price.inputCost +
    cachedTokens * (price.cachedInputCost ?? 0) +
    workload.outputTokens * price.outputCost;
  return (perRequest * workload.requestsPerMonth) / TOKENS_PER_PRICE_UNIT;
}

import 'server-only';

import {
  getModelMetadataById,
  getPlanChatContext,
  lowestLongContextPriceThreshold,
} from '@agiworkforce/types';
import { isCacheTokensDisjointFromInput } from '@/lib/services/llm-cost-calculator';
import { logger } from '@/lib/logger';

export interface ProviderInputObservation {
  planTier: string | null | undefined;
  model: string;
  requestId: string;
  inputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  /** What the shared estimator measured for the same request, when the caller has it. */
  estimatedTokens?: number;
}

/**
 * Warns when a turn on a plan that stays below long-context pricing was
 * counted by the provider above the model's lowest price threshold: the
 * estimator under-counted by more than the budget's headroom, so the budget
 * ratio needs recalibrating (spec plan-context-window, observability). Counts
 * the way the billing ledger tiers a request. Returns whether it warned.
 */
export function warnWhenInputPassesPriceThreshold(input: ProviderInputObservation): boolean {
  if (getPlanChatContext(input.planTier).longContextPricing !== 'stay-below') return false;
  const metadata = getModelMetadataById(input.model);
  const threshold = metadata ? lowestLongContextPriceThreshold(metadata) : null;
  if (!metadata || threshold === null) return false;
  const providerInputTokens = isCacheTokensDisjointFromInput(metadata.provider)
    ? input.inputTokens + input.cacheReadTokens + input.cacheWriteTokens
    : input.inputTokens;
  if (providerInputTokens <= threshold) return false;
  logger.warn(
    {
      requestId: input.requestId,
      model: input.model,
      planTier: input.planTier,
      providerInputTokens,
      threshold,
      ...(input.estimatedTokens === undefined
        ? {}
        : {
            estimatedTokens: input.estimatedTokens,
            providerToEstimate: Number((providerInputTokens / input.estimatedTokens).toFixed(2)),
          }),
    },
    'Provider input passed the long-context price threshold on a plan that stays below it',
  );
  return true;
}

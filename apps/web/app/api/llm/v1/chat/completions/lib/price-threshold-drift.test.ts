import { beforeEach, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { logger } from '@/lib/logger';
import {
  getModelMetadataById,
  getSelectableModels,
  lowestLongContextPriceThreshold,
} from '@agiworkforce/types';
import { isCacheTokensDisjointFromInput } from '@/lib/services/llm-cost-calculator';
import { warnWhenInputPassesPriceThreshold } from './price-threshold-drift';

// A catalog model whose cache tokens are counted beside its input, as the
// billing ledger tiers them, and whose price rises at a threshold.
const MODEL = (() => {
  const found = getSelectableModels().find((model) => {
    const metadata = getModelMetadataById(model.id);
    return (
      metadata !== null &&
      metadata !== undefined &&
      isCacheTokensDisjointFromInput(metadata.provider) &&
      lowestLongContextPriceThreshold(metadata) !== null
    );
  });
  if (!found) throw new Error('the catalog has no model with a long-context price threshold');
  return found.id;
})();

function threshold(): number {
  const metadata = getModelMetadataById(MODEL);
  const value = metadata ? lowestLongContextPriceThreshold(metadata) : null;
  if (value === null) throw new Error('the catalog model has no long-context price threshold');
  return value;
}

describe('warnWhenInputPassesPriceThreshold', () => {
  beforeEach(() => vi.clearAllMocks());

  it('warns when the provider counted a stay-below plan past the threshold, cache included', () => {
    const over = threshold() + 13_135;
    const warned = warnWhenInputPassesPriceThreshold({
      planTier: 'premium',
      model: MODEL,
      requestId: 'req-1',
      inputTokens: 2_606,
      cacheReadTokens: 11_228,
      cacheWriteTokens: over - 2_606 - 11_228,
      estimatedTokens: 90_000,
    });

    expect(warned).toBe(true);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        providerInputTokens: over,
        threshold: threshold(),
        providerToEstimate: Number((over / 90_000).toFixed(2)),
      }),
      expect.stringContaining('long-context price threshold'),
    );
  });

  it('stays quiet at or under the threshold', () => {
    expect(
      warnWhenInputPassesPriceThreshold({
        planTier: 'premium',
        model: MODEL,
        requestId: 'req-2',
        inputTokens: 1,
        cacheReadTokens: 0,
        cacheWriteTokens: threshold() - 1,
      }),
    ).toBe(false);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('stays quiet on a plan whose usage pays the higher rate', () => {
    expect(
      warnWhenInputPassesPriceThreshold({
        planTier: 'max',
        model: MODEL,
        requestId: 'req-3',
        inputTokens: threshold() * 2,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      }),
    ).toBe(false);
    expect(logger.warn).not.toHaveBeenCalled();
  });
});

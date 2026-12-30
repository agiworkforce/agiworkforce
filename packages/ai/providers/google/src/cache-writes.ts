import { getModelMetadataById } from '@agiworkforce/types';

/**
 * The day Google starts to bill cache writes on the models the catalog gives a
 * write price. Its cache is on by default, and its usage metadata names cache
 * reads only (https://aistudio.google.com/docs/caching.md, read 2026-12-29).
 */
const CACHE_WRITES_BILLED_FROM = Date.parse('2027-01-12T00:00:00Z');

/**
 * The prompt tokens Google bills as written to its cache, which it does not
 * report: all that were not read from it, once the prompt is long enough to be
 * cached. Undefined where no write is billed. Replace this with the reported
 * count if Google publishes one.
 */
export function billedCacheWriteTokens(input: {
  model: string;
  promptTokens: number | undefined;
  cachedTokens: number | undefined;
  now: number;
}): number | undefined {
  if (input.promptTokens === undefined || input.now < CACHE_WRITES_BILLED_FROM) return undefined;
  const model = getModelMetadataById(input.model);
  const minimum = model?.promptCacheMinimumTokens;
  if (model?.cached_write === undefined || minimum === undefined) return undefined;
  if (input.promptTokens < minimum) return undefined;
  return Math.max(0, input.promptTokens - (input.cachedTokens ?? 0));
}

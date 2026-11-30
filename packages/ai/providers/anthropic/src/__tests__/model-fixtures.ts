import { getModelsForProvider, requireProviderDefaultModel } from '@agiworkforce/types';

export const ANTHROPIC_DEFAULT_MODEL_ID = requireProviderDefaultModel('anthropic');

const premiumModel = getModelsForProvider('anthropic').find(
  (model) =>
    model.reasoning?.thinkingDefault === 'adaptive' &&
    model.reasoning.rejectsSamplingParameters === true,
);

if (!premiumModel) {
  throw new Error('The canonical Anthropic premium reasoning fixture must exist');
}

export const ANTHROPIC_PREMIUM_MODEL_ID = premiumModel.id;

const betweenToolsModel = getModelsForProvider('anthropic').find(
  (model) => model.reasoning?.disabledThinkingType === 'between_tools',
);

if (!betweenToolsModel) {
  throw new Error('An Anthropic model that turns thinking off with between_tools must exist');
}

export const ANTHROPIC_BETWEEN_TOOLS_MODEL_ID = betweenToolsModel.id;

const disabledThinkingCeilingModel = getModelsForProvider('anthropic').find(
  (model) =>
    model.reasoning?.maxEffortWhenThinkingDisabled !== undefined &&
    model.reasoning.disabledThinkingType === undefined,
);

if (!disabledThinkingCeilingModel) {
  throw new Error('An Anthropic model that caps effort while thinking is disabled must exist');
}

export const ANTHROPIC_DISABLED_THINKING_CEILING_MODEL_ID = disabledThinkingCeilingModel.id;

function zeroRetentionCaching(model: object): boolean {
  return 'zeroRetentionPromptCache' in model && model.zeroRetentionPromptCache === true;
}

// Anthropic documents prompt caching on its own API as eligible under zero data retention except
// for its Covered Models; the catalog flags each row, so the fixtures take one of each kind.
const zeroRetentionCacheableModel = getModelsForProvider('anthropic').find(zeroRetentionCaching);
const zeroRetentionUncacheableModel = getModelsForProvider('anthropic').find(
  (model) => !zeroRetentionCaching(model),
);

if (!zeroRetentionCacheableModel || !zeroRetentionUncacheableModel) {
  throw new Error('The catalog must hold Anthropic models of both zero-retention caching kinds');
}

export const ANTHROPIC_ZERO_RETENTION_CACHEABLE_MODEL_ID = zeroRetentionCacheableModel.id;
export const ANTHROPIC_ZERO_RETENTION_UNCACHEABLE_MODEL_ID = zeroRetentionUncacheableModel.id;

import {
  getModelEffortOptions,
  getModelMetadataById,
  resolveReasoningSettings,
  type ChatRequest,
} from '@agiworkforce/types';

/**
 * For a call whose answer is a few short keys: thinking would only spend the output budget
 * before the JSON. The registry's own reasoning resolver turns "off" into what the slot model accepts, so a
 * new generation in the slot is handled by its own metadata.
 */
export function reasoningOff(modelKey: string): Pick<ChatRequest, 'thinking' | 'effort'> {
  // A model that offers "none" as an effort takes it alone: beside a disabled thinking block the
  // OpenAI adapter sends no effort at all, and the model then thinks at its own default.
  if (getModelEffortOptions(modelKey).includes('none')) return { effort: 'none' };
  const reasoning = getModelMetadataById(modelKey)?.reasoning;
  if (!reasoning) return {};
  const policy = resolveReasoningSettings({
    reasoning,
    requestedThinking: false,
    requestedEffort: 'none',
  });
  return {
    ...(policy.thinkingEnabled === false ? { thinking: { type: 'disabled' as const } } : {}),
    ...(policy.effort ? { effort: policy.effort } : {}),
  };
}

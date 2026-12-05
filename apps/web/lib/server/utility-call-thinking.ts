import { getModelEffortOptions, getModelReasoning, type ChatRequest } from '@agiworkforce/types';

/**
 * Turns reasoning off for a short utility call (a title, follow-ups, a summary)
 * on the routed model, through whichever control the catalog records for it.
 * These calls carry a small output allowance for their answer; a model that
 * thinks adaptively by default otherwise spends all of it thinking and
 * returns no text. A model with neither control is left as it is.
 */
export function disableUtilityCallThinking(
  chatRequest: Pick<ChatRequest, 'effort' | 'thinking'>,
  modelKey: string,
): void {
  if (getModelEffortOptions(modelKey).includes('none')) {
    chatRequest.effort = 'none';
    return;
  }
  if (getModelReasoning(modelKey).canDisableThinking === true) {
    chatRequest.thinking = { type: 'disabled' };
  }
}

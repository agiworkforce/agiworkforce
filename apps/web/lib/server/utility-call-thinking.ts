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

/** Under the lowest effort a model that always reasons still spends some of its output first. */
const ALWAYS_REASONING_ROOM_TOKENS = 1_024;

/**
 * For a short call that may land on any model, a chosen one included: turns
 * reasoning off where the catalog says it can be, else asks for the model's
 * lowest effort. Returns the output tokens to allow on top of the answer, since
 * reasoning that cannot be turned off is spent under the same cap.
 */
export function minimizeCallThinking(
  chatRequest: Pick<ChatRequest, 'effort' | 'thinking'>,
  modelKey: string,
): number {
  disableUtilityCallThinking(chatRequest, modelKey);
  if (chatRequest.effort !== undefined || chatRequest.thinking !== undefined) return 0;
  const reasoning = getModelReasoning(modelKey);
  if (!reasoning.capable) return 0;
  const lowest = getModelEffortOptions(modelKey)[0];
  if (reasoning.request?.effortPath === 'thinkingConfig.thinkingLevel') {
    if (lowest === 'minimal' || lowest === 'low') {
      chatRequest.thinking = { type: 'enabled', thinkingLevel: lowest, includeThoughts: false };
    }
  } else if (lowest !== undefined) {
    chatRequest.effort = lowest;
  }
  return ALWAYS_REASONING_ROOM_TOKENS;
}

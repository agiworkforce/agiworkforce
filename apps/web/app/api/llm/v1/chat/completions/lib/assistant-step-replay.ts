import { replayableStepBlocks } from '@agiworkforce/provider-protocol';

import type { ProcessedRequest } from './request-processor';
import type { ToolLoopProviderStepResult } from './tool-loop';

/**
 * A step's reply as the next step replays it. A reply that carried signed
 * reasoning goes back as the provider produced it: its own text, its
 * reasoning blocks, and the order those sat in among its text and calls,
 * which Anthropic checks on the latest assistant message.
 */
export function replayedAssistantStep(
  step: Pick<ToolLoopProviderStepResult, 'thinkingBlocks' | 'blockOrder' | 'canonicalText'>,
  shownText: string,
): Pick<
  ProcessedRequest['llmRequest']['messages'][number],
  'content' | '__canonicalThinking' | '__canonicalBlockOrder'
> {
  const { thinking, order } = replayableStepBlocks(step.thinkingBlocks, step.blockOrder ?? []);
  if (thinking.length === 0) return { content: shownText };
  return {
    content: step.canonicalText,
    __canonicalThinking: thinking,
    ...(order.length > 0 ? { __canonicalBlockOrder: order } : {}),
  };
}

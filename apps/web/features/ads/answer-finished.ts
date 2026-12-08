import {
  hasStreamError,
  hasVisibleContent,
  isLengthLimitedMessage,
  type ContinuableMessageLike,
} from '@agiworkforce/unified-chat';

import {
  isFailedSend,
  isIncompleteTurn,
  isRefusalFinish,
  isStoppedTurn,
  type TurnMessage,
} from '@/features/chat/lib/turn-error-notice';

/** What a card needs to know about the answer it sits under. Nothing here assumes the web bubble's shape. */
export interface FinishedAnswerCandidate {
  role: string;
  content?: string | undefined;
  isStreaming?: boolean | undefined;
  error?: unknown;
  metadata?: unknown;
}

function hasPaywall(metadata: unknown): boolean {
  if (metadata === null || typeof metadata !== 'object') return false;
  const paywall = (metadata as { paywall?: unknown }).paywall;
  return typeof paywall === 'object' && paywall !== null;
}

/**
 * Whether the answer ended whole: it is not streaming, and it did not fail, get stopped,
 * get refused, run into a length or plan limit, or come out empty. The chat marks each of
 * those in a different place, so this asks the chat's own predicates instead of a private
 * list. Unsure means no card.
 */
export function answerFinishedCleanly(candidate: FinishedAnswerCandidate): boolean {
  const message: TurnMessage & ContinuableMessageLike = {
    role: candidate.role,
    content: candidate.content ?? '',
    isStreaming: candidate.isStreaming === true,
    error: candidate.error,
    metadata: (candidate.metadata ?? {}) as Record<string, unknown>,
  };
  if (message.isStreaming) return false;
  if (!hasVisibleContent(message.content)) return false;
  if (isIncompleteTurn(message) || isFailedSend(message)) return false;
  if (hasStreamError(message) || isStoppedTurn(message) || isRefusalFinish(message)) return false;
  if (isLengthLimitedMessage(message) || hasPaywall(message.metadata)) return false;
  return true;
}

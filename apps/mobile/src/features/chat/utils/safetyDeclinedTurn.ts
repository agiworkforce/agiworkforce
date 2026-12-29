import i18next from 'i18next';
import { SAFETY_DECLINED_ANSWER, isSafetyStopErrorCode } from '@agiworkforce/types';
import type { ChatMessage } from '@/types/chat';
import { getMessageStreamErrorCode } from './messageStreamError';

/**
 * An answer the provider's safety layer blocked before any text, saved before
 * the server ended such turns as a declined answer. An image or video turn has
 * a card of its own that says what happened.
 */
export function isSafetyDeclinedTurn(message: ChatMessage): boolean {
  if (message.role !== 'assistant' || message.isStreaming || message.content.trim()) return false;
  if (message.imageGenStatus !== undefined || message.videoGenStatus !== undefined) return false;
  return (
    isSafetyStopErrorCode(getMessageStreamErrorCode(message)) ||
    isSafetyStopErrorCode(message.metadata?.['errorCode'])
  );
}

function settledActivity(activity: unknown): unknown {
  if (!activity || typeof activity !== 'object') return activity;
  const state = activity as Record<string, unknown>;
  const entries = state['entries'];
  return {
    ...state,
    ...(Array.isArray(entries)
      ? { entries: entries.filter((entry: { kind?: unknown } | null) => entry?.kind !== 'error') }
      : {}),
    ...(state['status'] === 'failed' ? { status: 'completed' } : {}),
    ...(state['taskState'] === 'failed' ? { taskState: 'ready_for_review' } : {}),
    ...(state['stopReason'] === 'refusal' ? { stopReason: 'end-turn' } : {}),
  };
}

function declinedSentence(): string {
  if (!i18next.isInitialized) return SAFETY_DECLINED_ANSWER;
  return i18next.t('turn.safetyDeclined', { ns: 'errors', defaultValue: SAFETY_DECLINED_ANSWER });
}

const presented = new WeakMap<ChatMessage, ChatMessage>();

/**
 * The row as the server writes it now: the declined sentence as the answer, with
 * no failure and no Retry on it. For display only: the saved row is left alone,
 * so nothing here is synced back. The result is kept per row, because the list
 * redraws a row whose object changes.
 */
export function presentSafetyDeclinedTurn(message: ChatMessage): ChatMessage {
  if (!isSafetyDeclinedTurn(message)) return message;
  const content = declinedSentence();
  const known = presented.get(message);
  if (known?.content === content) return known;
  const metadata: Record<string, unknown> = { ...message.metadata };
  delete metadata['streamError'];
  delete metadata['errorCode'];
  delete metadata['errorRequestId'];
  metadata['truncated'] = false;
  metadata['finishReason'] = 'stop';
  if (metadata['agentActivity']) {
    metadata['agentActivity'] = settledActivity(metadata['agentActivity']);
  }
  const { status, ...rest } = message;
  const shown = {
    ...rest,
    ...(status !== undefined && status !== 'error' ? { status } : {}),
    content,
    metadata,
  } as ChatMessage;
  presented.set(message, shown);
  return shown;
}

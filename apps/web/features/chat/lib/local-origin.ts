import { isLocalModelId } from '@agiworkforce/local-runtime-contract';
import type { Message } from '@shared/stores/web-chat-store';

export function conversationHoldsLocalTurns(messages: readonly Message[]): boolean {
  return messages.some(
    (message) =>
      message.metadata?.privacyMode === 'local' ||
      (message.model !== undefined && isLocalModelId(message.model)),
  );
}

/**
 * Whether the transcript holds a turn that never left the device or ran on the
 * person's own key, read the way the continuation route reads its rows
 * (`metadata.privacyMode` `local` or `byok`, or a local model). Such a chat is
 * never summarized on a managed route, so New chat with a summary is not
 * offered for it.
 */
export function conversationHoldsLocalOrOwnKeyTurns(messages: readonly Message[]): boolean {
  return (
    conversationHoldsLocalTurns(messages) ||
    messages.some(
      (message) =>
        message.metadata?.privacyMode === 'byok' ||
        message.metadata?.providerMode === 'Local' ||
        message.metadata?.providerMode === 'DirectByok',
    )
  );
}

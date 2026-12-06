import { conversationHoldsLocalOrByokTurn } from '@agiworkforce/artifacts';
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
 * Whether the chat holds a turn that never left the device or ran on the
 * person's own key. It reads the labels through the same shared function the
 * continuation route uses, so New chat with a summary is never offered for a
 * chat the server then refuses: privacy and provider mode, a model id on the
 * message or in its metadata (a local runtime id included), and the chat's own
 * model. Such a chat is never summarized on a managed route.
 */
export function conversationHoldsLocalOrOwnKeyTurns(
  messages: readonly Message[],
  conversationModel?: string | null,
): boolean {
  return conversationHoldsLocalOrByokTurn({
    conversationModel,
    messages: messages.map((message) => ({
      model: message.model,
      metadataModel: message.metadata?.model,
      privacyMode: message.metadata?.privacyMode,
      providerMode: message.metadata?.providerMode,
    })),
  });
}

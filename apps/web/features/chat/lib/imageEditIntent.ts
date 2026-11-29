import { classifyImageToolIntent } from '@agiworkforce/routing';
import type { Message } from '@shared/stores/web-chat-store';

/** A picture the chat already holds: an uploaded image or one generated here. */
export function conversationHoldsImage(messages: readonly Message[]): boolean {
  return messages.some(
    (message) =>
      typeof message.metadata?.imageUrl === 'string' ||
      (message.attachments ?? []).some((attachment) => attachment.type === 'image'),
  );
}

/**
 * Whether a message asks to change a picture already in this chat, by the same
 * classifier the server uses to offer its edit tool. Such a turn belongs to the
 * chat model, whose edit tool sends that picture as the source.
 */
export function changesImageInConversation(content: string, messages: readonly Message[]): boolean {
  if (!conversationHoldsImage(messages)) return false;
  const intent = classifyImageToolIntent(content, { conversationHasImage: true });
  return intent === 'edit' || intent === 'continuation';
}

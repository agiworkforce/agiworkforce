import { cardForStorage, readPersistedInteractiveCards } from '@agiworkforce/cloud-contracts';
import { INTERACTIVE_CARDS_METADATA_KEY } from '@agiworkforce/types';
import type { ChatMessage } from '@/types/chat';

/**
 * A message as the phone may keep it. Google Maps Platform lets an app store a place ID and
 * nothing else Places returns, so a stored message holds its Places and itinerary cards in the
 * reduced form the server also keeps. The live card stays on screen until the app closes.
 */
export function storableMessage<T extends ChatMessage>(message: T): T {
  const cards = message.interactiveCards;
  const hasMetadataCards = Array.isArray(message.metadata?.[INTERACTIVE_CARDS_METADATA_KEY]);
  if (!cards?.length && !hasMetadataCards) return message;
  return {
    ...message,
    ...(cards?.length ? { interactiveCards: cards.map(cardForStorage) } : {}),
    ...(hasMetadataCards && message.metadata
      ? {
          metadata: {
            ...message.metadata,
            [INTERACTIVE_CARDS_METADATA_KEY]: readPersistedInteractiveCards(message.metadata),
          },
        }
      : {}),
  };
}

/** What a store read back from the phone's storage holds, including what an earlier version wrote. */
export function storableMessageMap<T extends ChatMessage>(
  messages: Record<string, T[]> | undefined,
): Record<string, T[]> | undefined {
  if (!messages) return messages;
  return Object.fromEntries(
    Object.entries(messages).map(([conversationId, list]) => [
      conversationId,
      list.map(storableMessage),
    ]),
  );
}

import { ManagedCloudChatHttpError } from '@agiworkforce/cloud-contracts';

export const CHATS_USED_UP =
  'Free accounts can start 100 conversations a day, and today’s are used up. Start more after midnight UTC.';

/** What `createConversation` of the store throws when the new chats of the day are used up. */
export function usedUpChatsError(): Error {
  const planLimit = {
    code: 'free_daily_conversation_limit_reached',
    message: `${CHATS_USED_UP.slice(0, -1)}, or upgrade for a higher limit.`,
    resetsAt: null,
  };
  return new Error('AGI Cloud conversation could not be created.', {
    cause: new ManagedCloudChatHttpError(`HTTP 429: ${planLimit.message}`, 429, { planLimit }),
  });
}

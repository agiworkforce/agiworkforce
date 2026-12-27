import type { ExternalToast } from 'sonner';

export const CONVERSATION_NOT_FOUND_MESSAGE =
  'This conversation is unavailable. It may have been deleted.';

const NOT_FOUND_TOAST_DURATION_MS = 8_000;

export function conversationUnavailableToastOptions(conversationId: string): ExternalToast {
  return {
    id: `conversation-unavailable-${conversationId}`,
    duration: NOT_FOUND_TOAST_DURATION_MS,
  };
}

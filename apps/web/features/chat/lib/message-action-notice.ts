import { toast } from 'sonner';

/**
 * Says that an action on one message did not happen. A message has one such notice: one press can
 * send several requests, and the failure of each replaces the notice of the one before.
 */
export function showMessageActionFailure(
  messageId: string,
  title: string,
  description: string,
): void {
  toast.error(title, { id: `message-action:${messageId}`, description });
}

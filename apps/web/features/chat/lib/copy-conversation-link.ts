import { toast } from 'sonner';
import { conversationHref } from '@shared/components/layout/sidebar-session-actions';

/** Copies the address of a chat, which opens it for its owner only. */
export async function copyConversationLink(
  conversationId: string,
  words: { copied: string; failed: string },
): Promise<void> {
  try {
    await navigator.clipboard.writeText(
      new URL(conversationHref(conversationId), window.location.origin).href,
    );
    toast.success(words.copied);
  } catch {
    toast.error(words.failed);
  }
}

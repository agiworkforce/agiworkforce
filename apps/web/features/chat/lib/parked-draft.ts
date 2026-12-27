import { selectDeferredUnsentDraft, useChatStore } from '@shared/stores/web-chat-store';
import { readPersistedDraft } from '../components/Composer/composer-draft-storage';
import { holdsWords, keepWordsGoingBack } from './unsent-questions';

/**
 * Hand text back to the user after a send that never reached a model. A newer
 * live draft stays in place while the failed send waits, shown above that composer,
 * until it becomes empty or the person puts the words back. The words of a saved chat
 * stay in its draft record until the composer has them, so a reload does not lose them.
 */
export function parkUnsentDraft(conversationId: string | null, content: string): void {
  if (!content.trim()) return;
  const state = useChatStore.getState();
  const written = state.getDraftContent(conversationId) || readPersistedDraft(conversationId);
  if (
    holdsWords(written, content) ||
    holdsWords(selectDeferredUnsentDraft(conversationId)(state), content)
  ) {
    return;
  }
  const chat = state.conversations.find(({ id }) => id === conversationId);
  if (chat && !chat.isTemporary) keepWordsGoingBack(chat.id, content);
  if (written.trim()) state.deferUnsentDraft(content, conversationId);
  else state.setDraftContent(content, conversationId);
}

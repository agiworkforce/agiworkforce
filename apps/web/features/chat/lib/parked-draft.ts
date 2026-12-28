import {
  selectDeferredUnsentDraft,
  useChatStore,
  type Message,
} from '@shared/stores/web-chat-store';
import { readPersistedDraft } from '../components/Composer/composer-draft-storage';
import {
  dropWordsGoingBack,
  holdsWords,
  keepWordsGoingBack,
  takeSentQuestions,
  withoutWords,
  type WordsGoingBack,
} from './unsent-questions';

/**
 * Hand text back to the user after a send that never reached a model. A newer
 * live draft stays in place while the failed send waits, shown above that composer,
 * until the person puts the words back or removes them. The words of a saved chat
 * stay in its draft record until the composer has them, so a reload does not lose them.
 */
export function parkUnsentDraft(conversationId: string | null, content: string): void {
  parkUnsentWords(conversationId, [{ text: content }]);
}

export function parkUnsentWords(
  conversationId: string | null,
  words: readonly WordsGoingBack[],
): void {
  const state = useChatStore.getState();
  const written = state.getDraftContent(conversationId) || readPersistedDraft(conversationId);
  const waiting = selectDeferredUnsentDraft(conversationId)(state);
  const back = words.filter(
    ({ text }) => text.trim() && !holdsWords(written, text) && !holdsWords(waiting, text),
  );
  if (back.length === 0) return;
  const chat = state.conversations.find(({ id }) => id === conversationId);
  if (chat && !chat.isTemporary) back.forEach((question) => keepWordsGoingBack(chat.id, question));
  const content = back.map(({ text }) => text).join('\n\n');
  if (written.trim()) state.deferUnsentDraft(content, conversationId);
  else state.setDraftContent(content, conversationId);
}

/** What another tab or device last had as the draft of a chat whose box here holds other words. */
const draftElsewhere = new Map<string, string>();

/**
 * Keeps a draft written elsewhere above a box that holds other words. Read again further on, the
 * same draft takes the place of the shorter one that waits there.
 */
export function parkDraftFromElsewhere(conversationId: string, draft: WordsGoingBack): void {
  const state = useChatStore.getState();
  const inBox = state.getDraftContent(conversationId);
  const earlier = draftElsewhere.get(conversationId);
  const waiting = selectDeferredUnsentDraft(conversationId)(state);
  draftElsewhere.set(conversationId, draft.text);
  if (inBox.includes(draft.text)) return;
  if (earlier && draft.text.startsWith(earlier) && holdsWords(waiting, earlier)) {
    dropWordsGoingBack(conversationId, earlier);
    state.clearDeferredUnsentDraft(conversationId);
    const rest = withoutWords(waiting, earlier);
    if (rest) state.deferUnsentDraft(rest, conversationId);
  }
  parkUnsentWords(conversationId, [draft]);
}

/** The person does not want the words that wait above the box of this chat. */
export function dropUnsentDraft(conversationId: string | null): void {
  const state = useChatStore.getState();
  dropWordsGoingBack(conversationId, selectDeferredUnsentDraft(conversationId)(state));
  state.clearDeferredUnsentDraft(conversationId);
}

const sentWordsListeners = new Set<(conversationId: string, words: string) => void>();

/** Called with words that came back into the box of a chat which has them as a message after all. */
export function onBoxWordsSent(
  listener: (conversationId: string, words: string) => void,
): () => void {
  sentWordsListeners.add(listener);
  return () => void sentWordsListeners.delete(listener);
}

/** The chat was read, so nothing that is in it is shown as not sent any longer. */
export function withdrawSentWords(conversationId: string, messages: readonly Message[]): void {
  const { waiting, inBox } = takeSentQuestions(conversationId, messages);
  for (const words of waiting) {
    const state = useChatStore.getState();
    const row = selectDeferredUnsentDraft(conversationId)(state);
    const parked = state.getDraftContent(conversationId);
    if (holdsWords(row, words)) {
      const rest = withoutWords(row, words);
      state.clearDeferredUnsentDraft(conversationId);
      if (rest) state.deferUnsentDraft(rest, conversationId);
    } else if (holdsWords(parked, words)) {
      const rest = withoutWords(parked, words);
      if (rest) state.setDraftContent(rest, conversationId);
      else state.clearDraftContent(conversationId);
    }
  }
  for (const words of inBox) {
    for (const listener of sentWordsListeners) listener(conversationId, words);
  }
}

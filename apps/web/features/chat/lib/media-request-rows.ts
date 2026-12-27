import {
  selectActiveLeafId,
  selectConversationAllRows,
  useChatStore,
  type Message,
} from '@shared/stores/web-chat-store';
import { isUnbranchedThread } from './messageThread';

/**
 * Adds the working card of a picture or video request under that request, and
 * moves the reader to it. The request is named rather than read from where the
 * reader stands: saving it takes a moment in which they can open another version.
 */
export function addMediaAnswer(answer: Message, requestId: string, conversationId: string): void {
  const state = useChatStore.getState();
  const rows = selectConversationAllRows(conversationId)(state);
  if (isUnbranchedThread(rows, selectActiveLeafId(conversationId)(state))) {
    state.addMessage(answer, conversationId);
    return;
  }
  state.addMessage({ ...answer, parentId: requestId }, conversationId);
  state.setActiveLeaf(conversationId, answer.id);
}

/** Where a picture or video row hangs here, for its save; nothing in a chat without versions. */
export function mediaRowParent(conversationId: string, messageId: string): { parentId?: string } {
  const row = selectConversationAllRows(conversationId)(useChatStore.getState()).find(
    (candidate) => candidate.id === messageId,
  );
  return row?.parentId ? { parentId: row.parentId } : {};
}

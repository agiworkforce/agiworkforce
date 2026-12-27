import { useEffect } from 'react';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { useChatExecutionStore } from '@/stores/chat/chatExecutionStore';
import { forgetUnansweredStart, useCouncilComposerStore } from './composerStore';
import { councilReferenceOf } from './presentation';

/**
 * A start that got no answer may have begun a council, which the sync then brings
 * into the chat. From there nothing on screen may ask for it a second time: not the
 * failure with its Retry, the armed Council or, through `onArrived`, the words.
 */
export function useCouncilArrival(
  conversationId: string,
  composerReady: boolean,
  onArrived: (objective: string) => void,
): void {
  const start = useCouncilComposerStore((state) => state.unanswered[conversationId]);
  const arrived = useChatCloudMessageStore(
    (state) =>
      start !== undefined &&
      (state.messages[conversationId] ?? []).some(
        (row) => row.id === start.assistantMessageId && councilReferenceOf(row) !== null,
      ),
  );
  useEffect(() => {
    if (!start || !arrived || !composerReady) return;
    forgetUnansweredStart(conversationId);
    useCouncilComposerStore.getState().disarm(conversationId);
    const { errorConversationId, errorRetry, clearErrorFor } = useChatExecutionStore.getState();
    if (errorConversationId === conversationId && errorRetry?.kind === 'resend') {
      clearErrorFor(conversationId);
    }
    onArrived(start.objective);
  }, [arrived, composerReady, conversationId, onArrived, start]);
}

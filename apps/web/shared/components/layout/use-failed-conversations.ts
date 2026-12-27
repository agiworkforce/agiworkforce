import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useChatStore } from '@shared/stores/web-chat-store';

/** The chats whose last answer, as far as this page has seen it, did not work. */
export function useFailedConversationIds(): ReadonlySet<string> {
  const ids = useChatStore(
    useShallow((state) =>
      Object.keys(state.messagesByConversation).filter(
        (id) => state.messagesByConversation[id]?.at(-1)?.error === true,
      ),
    ),
  );
  return useMemo(() => new Set(ids), [ids]);
}

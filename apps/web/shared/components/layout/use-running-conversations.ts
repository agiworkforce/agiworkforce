import { useEffect, useMemo } from 'react';
import { pollWhileWatched } from '@agiworkforce/client-runtime';
import { askWhetherTurnIsRunning } from '@/lib/hooks/inFlightTurnRecovery';
import { useChatStore } from '@shared/stores/web-chat-store';

const RUNNING_CHAT_CHECK_INTERVAL_MS = 5_000;
const MAX_RUNNING_CHATS_CHECKED = 5;

async function dropFinishedChats(ids: readonly string[], signal: AbortSignal): Promise<void> {
  await Promise.all(
    ids.map(async (id) => {
      const { verdict, verified } = await askWhetherTurnIsRunning(id, signal);
      if (signal.aborted || verdict !== 'idle' || !verified) return;
      useChatStore.getState().updateConversation(id, { isAnswering: false });
    }),
  );
}

/**
 * The chats with a running answer: the ones this page shows running, and the ones the server named
 * when the list was read, whose page was closed or is another one. Those are asked about until they
 * end, because nothing on this page would hear of it.
 */
export function useRunningConversationIds(): ReadonlySet<string> {
  const loadingConversationIds = useChatStore((state) => state.loadingConversationIds);
  const streamingConversationIds = useChatStore((state) => state.streamingConversationIds);
  const conversations = useChatStore((state) => state.conversations);

  const here = useMemo(
    () => new Set([...loadingConversationIds, ...streamingConversationIds]),
    [loadingConversationIds, streamingConversationIds],
  );
  const elsewhere = conversations
    .filter((conversation) => conversation.isAnswering === true && !here.has(conversation.id))
    .map((conversation) => conversation.id)
    .join(' ');

  useEffect(() => {
    if (!elsewhere) return undefined;
    const controller = new AbortController();
    const ids = elsewhere.split(' ').slice(0, MAX_RUNNING_CHATS_CHECKED);
    const check = () => dropFinishedChats(ids, controller.signal);
    void check().catch(() => undefined);
    const stop = pollWhileWatched(check, {
      intervalMs: RUNNING_CHAT_CHECK_INTERVAL_MS,
      selfAdvancing: true,
    });
    return () => {
      stop();
      controller.abort();
    };
  }, [elsewhere]);

  return useMemo(
    () => (elsewhere ? new Set([...here, ...elsewhere.split(' ')]) : here),
    [elsewhere, here],
  );
}

'use client';

import { useEffect } from 'react';
import {
  isDeviceStepTool,
  type HostBridge,
  type HostRunningTurns,
} from '@agiworkforce/local-runtime-contract';
import { isPhoneStepTool } from '@agiworkforce/types';
import { useChatStore } from '@shared/stores/web-chat-store';
import { onRunningTurnsReported, reportedRunningTurns } from '@shared/lib/running-turns';

type ChatState = ReturnType<typeof useChatStore.getState>;

function usesThisComputer(state: ChatState, conversationId: string): boolean {
  const reply = state.messagesByConversation[conversationId]?.findLast(
    (message) => message.role === 'assistant',
  );
  return (
    reply?.metadata?.tools?.some(({ name }) => isDeviceStepTool(name) && !isPhoneStepTool(name)) ??
    false
  );
}

function runningTurns(state: ChatState): HostRunningTurns {
  const chats = [...new Set([...state.streamingConversationIds, ...state.loadingConversationIds])];
  return {
    running: [...new Set([...chats, ...reportedRunningTurns()])],
    onThisComputer: chats.filter((id) => usesThisComputer(state, id)),
  };
}

/** Keeps the shell told what this window has working, from the first page on. */
export function useRunningTurns(host: HostBridge): void {
  useEffect(() => {
    if (!host.setRunningTurns) return undefined;
    let sent = '';
    const report = (): void => {
      const turns = runningTurns(useChatStore.getState());
      const key = JSON.stringify(turns);
      if (key === sent) return;
      sent = key;
      host.setRunningTurns?.(turns);
    };
    report();
    const releases = [useChatStore.subscribe(report), onRunningTurnsReported(report)];
    return () => {
      for (const release of releases) release();
    };
  }, [host]);
}

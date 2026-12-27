'use client';

import { useEffect } from 'react';
import {
  isDeviceStepTool,
  type HostBridge,
  type HostRunningTurns,
} from '@agiworkforce/local-runtime-contract';
import { isPhoneStepTool } from '@agiworkforce/types';
import { useChatStore } from '@shared/stores/web-chat-store';
import {
  onServerTurnsChanged,
  serverTurnsReady,
  unattendedServerTurns,
} from '@shared/lib/server-turns';
import { conversationsWithStepsHere, onDeviceStepProgress } from '../lib/device-step-run';
import { onRunningTurnsReported, reportedRunningTurns } from '@shared/lib/running-turns';

type ChatState = ReturnType<typeof useChatStore.getState>;

function usesThisComputer(state: ChatState, conversationId: string): boolean {
  const reply = state.messagesByConversation[conversationId]?.findLast(
    (message) => message.role === 'assistant',
  );
  return (
    reply?.metadata?.tools?.some(
      ({ name, onOtherDevice }) =>
        !onOtherDevice && isDeviceStepTool(name) && !isPhoneStepTool(name),
    ) ?? false
  );
}

function runningTurns(state: ChatState): HostRunningTurns {
  const chats = [...new Set([...state.streamingConversationIds, ...state.loadingConversationIds])];
  const onServer = unattendedServerTurns().flatMap(({ id, running }) => (running ? [id] : []));
  const stepsHere = conversationsWithStepsHere();
  return {
    running: [...new Set([...chats, ...reportedRunningTurns(), ...onServer, ...stepsHere])],
    onThisComputer: [
      ...new Set([...chats.filter((id) => usesThisComputer(state, id)), ...stepsHere]),
    ],
  };
}

/**
 * Keeps the shell told what this window has working. A new page says nothing until it knows what the
 * page before it left on our servers, because the shell would take that for nothing at work.
 */
export function useRunningTurns(host: HostBridge): void {
  useEffect(() => {
    if (!host.setRunningTurns) return undefined;
    let sent = '';
    const report = (): void => {
      if (!serverTurnsReady()) return;
      const turns = runningTurns(useChatStore.getState());
      const key = JSON.stringify(turns);
      if (key === sent) return;
      sent = key;
      host.setRunningTurns?.(turns);
    };
    report();
    const releases = [
      useChatStore.subscribe(report),
      onRunningTurnsReported(report),
      onServerTurnsChanged(report),
      onDeviceStepProgress(report),
    ];
    return () => {
      for (const release of releases) release();
    };
  }, [host]);
}

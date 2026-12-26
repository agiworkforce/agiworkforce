'use client';

import { useCallback, useEffect, useMemo } from 'react';
import type { Message } from '@shared/stores/web-chat-store';
import type { ConfirmActionRequest } from '@agiworkforce/ui';

import { isOpenCouncilReference } from '../lib/council-reference';
import {
  followCouncil,
  openCouncilMessage,
  selectCouncilWorks,
  useCouncilRunStore,
} from '../stores/council-run-store';
import { useCouncilActions, useCouncilStopRequest } from './use-council-actions';

/**
 * Keeps the open chat's councils on screen: each unfinished one is followed
 * and written into its message, whether it was started here, before a reload
 * or on another device. Returns the stop for the one that is running, which
 * the composer's Stop asks for.
 */
export function useCouncilTurns(
  conversationId: string | null,
  messages: readonly Message[],
): { requestStop: ((confirm: (request: ConfirmActionRequest) => void) => void) | null } {
  const open = useMemo(
    () =>
      messages.flatMap((message) => {
        const council = message.metadata?.council;
        return council && isOpenCouncilReference(council)
          ? [{ message, runId: council.runId }]
          : [];
      }),
    [messages],
  );

  useEffect(() => {
    if (!conversationId) return;
    for (const { message, runId } of open) openCouncilMessage(runId, message, conversationId);
  }, [conversationId, open]);

  useEffect(() => {
    if (open.length === 0) return undefined;
    const readAgain = () => {
      if (document.visibilityState !== 'visible') return;
      for (const { runId } of open) followCouncil(runId);
    };
    window.addEventListener('focus', readAgain);
    document.addEventListener('visibilitychange', readAgain);
    return () => {
      window.removeEventListener('focus', readAgain);
      document.removeEventListener('visibilitychange', readAgain);
    };
  }, [open]);

  // One that is held leaves the composer, its Stop included, to the chat's own replies, and a
  // reply that is written beside one is what Stop means first.
  const replying = messages.some(
    (message) => message.isStreaming && !isOpenCouncilReference(message.metadata?.council),
  );
  const runningId = useCouncilRunStore((state) =>
    replying
      ? null
      : (open.find(({ message, runId }) => {
          const run = state.runs[runId];
          return run?.messageId === message.id && selectCouncilWorks(state, runId);
        })?.runId ?? null),
  );
  const { act } = useCouncilActions(runningId ?? '');
  const stopRequest = useCouncilStopRequest();
  const requestStop = useCallback(
    (confirm: (request: ConfirmActionRequest) => void) =>
      confirm(stopRequest(() => act({ action: 'cancel' }))),
    [act, stopRequest],
  );
  return { requestStop: runningId ? requestStop : null };
}

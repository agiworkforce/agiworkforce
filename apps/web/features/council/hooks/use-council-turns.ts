'use client';

import { useCallback, useEffect, useMemo } from 'react';
import { useChatStore, type Message } from '@shared/stores/web-chat-store';
import type { ConfirmActionRequest } from '@agiworkforce/ui';

import { isOpenCouncilReference } from '../lib/council-reference';
import {
  endCouncilStreaming,
  followCouncil,
  openCouncilMessage,
  selectCouncilWorks,
  useCouncilRunStore,
} from '../stores/council-run-store';
import { changeCouncilStart, useCouncilStartStore } from '../stores/council-start-store';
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
): {
  requestStop: ((confirm: (request: ConfirmActionRequest) => void) => void) | null;
  /** The message of the council that starts or works now, when nothing else is being answered. */
  atWork: string | null;
} {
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

  // The one that is starting, until Stop is pressed. An earlier turn that ends late leaves it busy.
  const starts = useCouncilStartStore((state) => state.starts);
  const starting = messages.find((message) => starts[message.id]?.stopped === false);
  const startingId = starting?.id ?? null;
  const startingStreams = starting?.isStreaming === true;
  useEffect(() => {
    if (conversationId && startingId && !startingStreams) {
      useChatStore.getState().startStreaming(startingId, conversationId);
    }
  }, [conversationId, startingId, startingStreams]);
  const stopStarting = useCallback(() => {
    if (!conversationId || !startingId) return;
    changeCouncilStart(startingId, { stopped: true });
    useChatStore
      .getState()
      .updateMessage(startingId, { metadata: { finishReason: 'stopped' } }, conversationId);
    endCouncilStreaming(startingId, conversationId);
  }, [conversationId, startingId]);

  // One that is held leaves the composer, its Stop included, to the chat's own replies, and a
  // reply that is written beside one is what Stop means first.
  const replying = messages.some(
    (message) =>
      message.isStreaming &&
      message.id !== startingId &&
      !isOpenCouncilReference(message.metadata?.council),
  );
  const running = useCouncilRunStore((state) =>
    replying
      ? undefined
      : open.find(({ message, runId }) => {
          const run = state.runs[runId];
          return run?.messageId === message.id && selectCouncilWorks(state, runId);
        }),
  );
  const { act } = useCouncilActions(running?.runId ?? '');
  const stopRequest = useCouncilStopRequest();
  const requestStop = useCallback(
    (confirm: (request: ConfirmActionRequest) => void) =>
      confirm(stopRequest(() => act({ action: 'cancel' }))),
    [act, stopRequest],
  );
  if (startingId && !replying) return { requestStop: stopStarting, atWork: startingId };
  return { requestStop: running ? requestStop : null, atWork: running?.message.id ?? null };
}

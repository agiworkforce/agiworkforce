import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import type { ChatMessage } from '@/types/chat';
import { councilReferenceOf, isCouncilMoving, isOpenCouncil } from './presentation';
import { actOnCouncil, useCouncilConfirm } from './useCouncilActions';
import { useCouncilRunStore, watchCouncil } from './runStore';

function useAppInFront(): boolean {
  const [inFront, setInFront] = useState(() => AppState.currentState !== 'background');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setInFront(state !== 'background'),
    );
    return () => subscription.remove();
  }, []);
  return inFront;
}

export interface CouncilChat {
  /** A council starts or works in this chat, so a message written now waits for it. */
  busy: boolean;
  /** Asks before it stops the council of this chat. Null while none starts or works. */
  requestStop: (() => void) | null;
}

/**
 * Follows the councils of one chat while its screen is in front. Leaving the
 * screen or the app only stops the reading: the council works on the server,
 * and its state is read again on return.
 */
export function useCouncilChat(input: {
  conversationId: string | undefined;
  messages: readonly ChatMessage[];
  screenFocused: boolean;
}): CouncilChat {
  const { conversationId, messages, screenFocused } = input;
  const inFront = useAppInFront();
  const openRuns = useMemo(
    () =>
      messages.flatMap((message) => {
        const reference = councilReferenceOf(message);
        return reference && isOpenCouncil(reference) ? [reference] : [];
      }),
    [messages],
  );
  const followed = openRuns.map((reference) => reference.runId).join(' ');

  useEffect(() => {
    if (!followed || !screenFocused || !inFront) return undefined;
    const stops = followed.split(' ').map((runId) => watchCouncil(runId));
    return () => stops.forEach((stop) => stop());
  }, [followed, inFront, screenFocused]);

  const movingRunId = useCouncilRunStore((state) => {
    const moving = openRuns.find((reference) => {
      const run = state.runs[reference.runId];
      return run
        ? isCouncilMoving(run)
        : reference.status === 'running' && !state.unreachable[reference.runId];
    });
    return moving?.runId ?? null;
  });
  const starting = useCouncilRunStore(
    (state) => conversationId !== undefined && state.starting[conversationId] === true,
  );
  const confirm = useCouncilConfirm();
  const working = useRef(movingRunId);
  working.current = movingRunId;
  const startingNow = useRef(starting);
  startingNow.current = starting;
  // Confirmed before the server answered the start: the council is stopped once it has an id.
  const stopOnceStarted = useRef(false);
  const stop = useCallback(async (runId: string) => {
    const refused = await actOnCouncil(runId, { action: 'cancel' });
    if (refused) Alert.alert(refused);
  }, []);
  const requestStop = useCallback(
    () =>
      confirm('cancel', () => {
        if (working.current) void stop(working.current);
        else stopOnceStarted.current = startingNow.current;
      }),
    [confirm, stop],
  );
  useEffect(() => {
    if (movingRunId && stopOnceStarted.current) void stop(movingRunId);
    if (movingRunId || !starting) stopOnceStarted.current = false;
  }, [movingRunId, starting, stop]);

  const busy = starting || movingRunId !== null;
  return { busy, requestStop: busy ? requestStop : null };
}

'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { keepsEarlierAnswer, type CouncilRun } from '@agiworkforce/cloud-contracts';

import { useChatStore, type Message } from '@shared/stores/web-chat-store';

import { isCouncilMoving, isOpenCouncilReference } from '../lib/council-reference';
import { followCouncil, selectCouncilRun, useCouncilRunStore } from '../stores/council-run-store';
import { useCouncilStartStore } from '../stores/council-start-store';

export interface CouncilRunView {
  run: CouncilRun | null;
  /** The last read did not get through; `run` is what was known before it. */
  unreachable: boolean;
  /** It cannot be read at all: it was deleted, or belongs to another account. */
  gone: boolean;
}

/**
 * One council's state, read when it is first shown and followed while it
 * moves. `read` false only shows what is already known.
 */
export function useCouncilRun(runId: string | null, read = true): CouncilRunView {
  const run = useCouncilRunStore(selectCouncilRun(runId));
  const lost = useCouncilRunStore((state) =>
    runId === null ? undefined : state.unreachable[runId],
  );
  const known = run !== null;
  useEffect(() => {
    if (read && runId !== null && !known) followCouncil(runId);
  }, [known, read, runId]);
  return { run, unreachable: lost !== undefined, gone: lost === 'gone' };
}

/**
 * Whether the open chat is the one the council answers. A branched chat keeps
 * the council's report, and what is done to the council belongs to the chat it
 * was asked in.
 */
export function useCouncilIsHere(run: CouncilRun): boolean {
  return useChatStore((state) => state.activeConversationId === run.conversationId);
}

/** The messages of this chat whose council still has to answer, and which what was queued for them waits for. */
export function useUnsettledCouncils(messages: readonly Message[]): readonly string[] {
  const starts = useCouncilStartStore((state) => state.starts);
  const unreachable = useCouncilRunStore((state) => state.unreachable);
  return useMemo(
    () =>
      messages.flatMap(({ id, metadata }) => {
        const council = metadata?.council;
        const open =
          council !== undefined &&
          isOpenCouncilReference(council) &&
          unreachable[council.runId] !== 'gone';
        return open || starts[id]?.stopped === false ? [id] : [];
      }),
    [messages, starts, unreachable],
  );
}

/** Whether the text of a council's message is still the answer an earlier council gave. */
export function useCouncilKeepsEarlierAnswer(runId: string | null): boolean {
  return useCouncilRunStore((state) => {
    const run = selectCouncilRun(runId)(state);
    return run !== null && keepsEarlierAnswer(run);
  });
}

/** Seconds the council has worked, counted on between two reads while it moves. */
export function useCouncilClock(run: CouncilRun | null): number {
  const readAt = useRef({ run, at: Date.now() });
  if (readAt.current.run !== run) readAt.current = { run, at: Date.now() };
  const moving = run !== null && isCouncilMoving(run);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!moving) return undefined;
    const timer = setInterval(() => tick((value) => value + 1), 1_000);
    return () => clearInterval(timer);
  }, [moving]);
  if (!run) return 0;
  return run.activeSeconds + (moving ? (Date.now() - readAt.current.at) / 1_000 : 0);
}

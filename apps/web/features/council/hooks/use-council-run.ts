'use client';

import { useEffect, useRef, useState } from 'react';
import type { CouncilRun } from '@agiworkforce/cloud-contracts';

import { isCouncilMoving } from '../lib/council-reference';
import { followCouncil, selectCouncilRun, useCouncilRunStore } from '../stores/council-run-store';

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

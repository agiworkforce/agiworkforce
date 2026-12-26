'use client';

import { useSyncExternalStore } from 'react';
import type { CloudCodeAgentTurn } from '@agiworkforce/cloud-contracts';
import type { CloudCodeTurnMode } from '@agiworkforce/types';
import { onAppCommand } from '@shared/lib/app-commands';
import { reportRunningTurns } from '@shared/lib/running-turns';
import { attendServerTurn, leaveServerTurn } from '@shared/lib/server-turns';

export interface CloudCodeBackgroundTurn {
  startedAt: string;
  goal: string;
  mode: CloudCodeTurnMode;
  /** True while the task waits for its environment and has not been sent. */
  queued: boolean;
  stop: () => void;
  giveBack: () => void;
}

interface CloudCodeBackgroundTask {
  goal: string;
  mode: CloudCodeTurnMode;
  /** Asks our servers to end the turn, also after the page that sent it is gone. */
  stop: () => void;
  /** Returns the words of a task that was cancelled before it was sent. */
  giveBack: () => void;
}

const emptyTurns: ReadonlyMap<string, CloudCodeBackgroundTurn> = new Map();
let turns = emptyTurns;
const queuedCancellations = new Map<string, () => void>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let releaseStopCommand: (() => void) | null = null;

function stopEveryTurn() {
  for (const [sessionId, turn] of [...turns]) {
    if (!turn.queued) turn.stop();
    else if (cancelQueuedCloudCodeTurn(sessionId)) turn.giveBack();
  }
}

function update(next: ReadonlyMap<string, CloudCodeBackgroundTurn>) {
  turns = next;
  reportRunningTurns('code-background', [...next.keys()]);
  if (next.size > 0) {
    releaseStopCommand ??= onAppCommand('stop-running-turns', stopEveryTurn);
  } else {
    releaseStopCommand?.();
    releaseStopCommand = null;
  }
  for (const listener of listeners) listener();
}

function publish(sessionId: string, entry: CloudCodeBackgroundTurn) {
  if (!entry.queued) attendServerTurn({ kind: 'code', id: sessionId }, entry);
  update(new Map(turns).set(sessionId, entry));
}

function withdraw(sessionId: string, entry: CloudCodeBackgroundTurn) {
  if (turns.get(sessionId) !== entry) return;
  leaveServerTurn({ kind: 'code', id: sessionId }, entry, { sawEnd: true });
  const next = new Map(turns);
  next.delete(sessionId);
  update(next);
}

export function useCloudCodeBackgroundTurns(): ReadonlyMap<string, CloudCodeBackgroundTurn> {
  return useSyncExternalStore(
    subscribe,
    () => turns,
    () => emptyTurns,
  );
}

export async function runCloudCodeBackgroundTurn(
  sessionId: string,
  task: CloudCodeBackgroundTask,
  send: () => Promise<CloudCodeAgentTurn>,
): Promise<CloudCodeAgentTurn> {
  const entry = { startedAt: new Date().toISOString(), ...task, queued: false };
  publish(sessionId, entry);
  try {
    return await send();
  } finally {
    withdraw(sessionId, entry);
  }
}

/**
 * Holds a session's first task until its environment is ready, then sends it.
 * The task lives here rather than in the page that took it, so a page that
 * navigates or remounts meanwhile does not lose it. Resolves to null when the
 * queued task was cancelled before it was sent.
 */
export async function queueCloudCodeBackgroundTurn<Ready>(
  sessionId: string,
  task: CloudCodeBackgroundTask,
  waitUntilReady: (signal: AbortSignal) => Promise<Ready>,
  send: (ready: Ready) => Promise<CloudCodeAgentTurn>,
): Promise<CloudCodeAgentTurn | null> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  let entry: CloudCodeBackgroundTurn = {
    startedAt: new Date().toISOString(),
    ...task,
    queued: true,
  };
  publish(sessionId, entry);
  queuedCancellations.set(sessionId, cancel);
  try {
    let ready: Ready;
    try {
      ready = await waitUntilReady(controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return null;
      throw error;
    }
    if (controller.signal.aborted) return null;
    queuedCancellations.delete(sessionId);
    entry = { ...entry, queued: false };
    publish(sessionId, entry);
    return await send(ready);
  } finally {
    if (queuedCancellations.get(sessionId) === cancel) queuedCancellations.delete(sessionId);
    withdraw(sessionId, entry);
  }
}

/** Cancels a task still waiting for its environment. False once it was sent. */
export function cancelQueuedCloudCodeTurn(sessionId: string): boolean {
  const entry = turns.get(sessionId);
  if (!entry?.queued) return false;
  queuedCancellations.get(sessionId)?.();
  withdraw(sessionId, entry);
  return true;
}

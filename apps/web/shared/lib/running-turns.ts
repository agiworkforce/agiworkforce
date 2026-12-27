'use client';

/**
 * What this page has working beside the chats the chat store knows of, by who
 * runs it. The desktop shell is told, so that its Stop can name what it stopped.
 */
export type RunningTurnSource = 'images' | 'code' | 'code-background';

const turnsBySource = new Map<RunningTurnSource, readonly string[]>();
const listeners = new Set<() => void>();

export function reportRunningTurns(source: RunningTurnSource, ids: readonly string[]): void {
  const known = turnsBySource.get(source) ?? [];
  if (known.length === ids.length && known.every((id, index) => id === ids[index])) return;
  turnsBySource.set(source, [...ids]);
  for (const listener of listeners) listener();
}

export function reportedRunningTurns(): string[] {
  return [...turnsBySource.values()].flat();
}

export function onRunningTurnsReported(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

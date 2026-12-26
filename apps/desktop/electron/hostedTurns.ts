import type { HostRunningTurns } from '@agiworkforce/local-runtime-contract';

/** How long Stop Agents waits for the pages to say their work ended before it says what it knows. */
export const HOSTED_STOP_WAIT_MS = 4_000;

/**
 * The chats and tasks the hosted pages have working. The pages own them and
 * say so; the shell only counts. One chat open in two windows is one chat.
 */
export interface HostedTurns {
  report: (pageId: number, turns: HostRunningTurns) => void;
  forget: (pageId: number) => void;
  /** Whether a page has said what it has working, which a page from before this never does. */
  heardFrom: (pageId: number) => boolean;
  running: () => string[];
  onThisComputer: () => string[];
  /** Resolves with those of `ids` still working once all ended, or after `timeoutMs`. */
  settled: (ids: readonly string[], timeoutMs: number) => Promise<string[]>;
}

export function createHostedTurns(onChanged: () => void): HostedTurns {
  const pages = new Map<number, HostRunningTurns>();
  const waiting = new Set<() => void>();
  const collect = (key: keyof HostRunningTurns): string[] => [
    ...new Set([...pages.values()].flatMap((turns) => turns[key])),
  ];
  const changed = (): void => {
    for (const check of [...waiting]) check();
    onChanged();
  };

  return {
    report: (pageId, turns) => {
      pages.set(pageId, turns);
      changed();
    },
    forget: (pageId) => {
      if (pages.delete(pageId)) changed();
    },
    heardFrom: (pageId) => pages.has(pageId),
    running: () => collect('running'),
    onThisComputer: () => collect('onThisComputer'),
    settled: (ids, timeoutMs) => {
      const left = (): string[] => {
        const running = new Set(collect('running'));
        return ids.filter((id) => running.has(id));
      };
      if (left().length === 0) return Promise.resolve([]);
      return new Promise((resolve) => {
        const finish = (): void => {
          clearTimeout(timer);
          waiting.delete(check);
          resolve(left());
        };
        const check = (): void => {
          if (left().length === 0) finish();
        };
        const timer = setTimeout(finish, timeoutMs);
        waiting.add(check);
      });
    },
  };
}

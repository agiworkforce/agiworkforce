import type { HostRunningTurns } from '@agiworkforce/local-runtime-contract';

/** How long Stop Agents waits for the pages to say their work ended before it says what it knows. */
export const HOSTED_STOP_WAIT_MS = 4_000;
/** How long a turn that was told to stop is stopped again on a page that takes it over. */
export const STOP_REMEMBERED_MS = 30_000;
/** How long the turns of a page that went are held to be running, unless a page says more. */
const LEFT_BEHIND_MS = 15_000;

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
  /**
   * The turns a stop is about to reach, those of a page just gone included. The
   * servers go on with a turn when its page is replaced, so a page that takes
   * one of these over is told to stop as well.
   */
  beginStop: () => string[];
  /** Resolves with those of `ids` still working once all ended, or after `timeoutMs`. */
  settled: (ids: readonly string[], timeoutMs: number) => Promise<string[]>;
}

export function createHostedTurns(options: {
  onChanged: () => void;
  stopPage: (pageId: number) => void;
}): HostedTurns {
  const pages = new Map<number, HostRunningTurns>();
  const leftBehind = new Map<string, { pageId: number; until: number }>();
  const stopping = new Map<string, number>();
  const waiting = new Set<() => void>();
  const collect = (key: keyof HostRunningTurns): string[] => [
    ...new Set([...pages.values()].flatMap((turns) => turns[key])),
  ];
  const unfinished = (): Set<string> => {
    const now = Date.now();
    for (const [id, { until }] of leftBehind) if (until <= now) leftBehind.delete(id);
    return new Set([...collect('running'), ...leftBehind.keys()]);
  };
  const changed = (): void => {
    for (const check of [...waiting]) check();
    options.onChanged();
  };

  return {
    report: (pageId, turns) => {
      const before = pages.get(pageId)?.running ?? [];
      pages.set(pageId, turns);
      for (const [id, left] of leftBehind) {
        if (left.pageId === pageId || turns.running.includes(id)) leftBehind.delete(id);
      }
      const now = Date.now();
      const still = unfinished();
      for (const [id, until] of stopping) {
        if (until <= now || !still.has(id)) stopping.delete(id);
      }
      if (turns.running.some((id) => stopping.has(id) && !before.includes(id))) {
        options.stopPage(pageId);
      }
      changed();
    },
    forget: (pageId) => {
      const gone = pages.get(pageId);
      if (!gone) return;
      pages.delete(pageId);
      const until = Date.now() + LEFT_BEHIND_MS;
      const elsewhere = new Set(collect('running'));
      for (const id of gone.running) {
        if (!elsewhere.has(id)) leftBehind.set(id, { pageId, until });
      }
      changed();
    },
    heardFrom: (pageId) => pages.has(pageId),
    running: () => collect('running'),
    onThisComputer: () => collect('onThisComputer'),
    beginStop: () => {
      const ids = [...unfinished()];
      const until = Date.now() + STOP_REMEMBERED_MS;
      for (const id of ids) stopping.set(id, until);
      return ids;
    },
    settled: (ids, timeoutMs) => {
      const left = (): string[] => {
        const running = unfinished();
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

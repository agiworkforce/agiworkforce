/**
 * How many turns AGI Code is running, for the parts of the shell that show it
 * or act on it without being asked: the menu bar icon and the hold on sleep.
 * Its server does not announce a turn, so it is asked while it runs.
 */
export const AGI_CODE_WORK_CHECK_MS = 5_000;

export interface AgiCodeWorkDeps {
  isRunning: () => boolean;
  /** Null when the server did not say. */
  runningTurns: () => Promise<number | null>;
  onChange: () => void;
}

export interface AgiCodeWork {
  /** Asks now, and goes on asking until AGI Code has ended. */
  watch: () => void;
  /** Null when the last answer did not say, which counts as work in progress. */
  turns: () => number | null;
  /**
   * The last number the server did give, so that a missed answer neither ends
   * the hold on sleep in the middle of a turn nor starts one while it is idle.
   */
  lastKnownTurns: () => number;
  release: () => void;
}

export function createAgiCodeWork(deps: AgiCodeWorkDeps): AgiCodeWork {
  let turns: number | null = 0;
  let lastKnown = 0;
  let checking = false;
  let released = false;
  let timer: NodeJS.Timeout | null = null;

  const check = async (): Promise<void> => {
    if (checking || released) return;
    checking = true;
    if (timer) clearTimeout(timer);
    timer = null;
    const answer = deps.isRunning() ? await deps.runningTurns().catch(() => null) : 0;
    checking = false;
    if (released) return;
    const running = deps.isRunning();
    const next = running ? answer : 0;
    const known = next ?? lastKnown;
    const changed = next !== turns || known !== lastKnown;
    turns = next;
    lastKnown = known;
    if (running) {
      timer = setTimeout(() => void check(), AGI_CODE_WORK_CHECK_MS);
      timer.unref?.();
    }
    if (changed) deps.onChange();
  };

  return {
    watch: () => void check(),
    turns: () => turns,
    lastKnownTurns: () => lastKnown,
    release() {
      released = true;
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}

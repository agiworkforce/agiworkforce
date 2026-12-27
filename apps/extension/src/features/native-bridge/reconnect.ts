export const NATIVE_RECONNECT_BASE_DELAY_MS = 1_000;
export const NATIVE_RECONNECT_MAX_DELAY_MS = 30_000;
export const NATIVE_RECONNECT_MAX_ATTEMPTS = 8;

/**
 * Chrome reports a host that is missing, forbidden, or blocked by policy only
 * through the disconnect message. Retrying those cannot succeed until the user
 * installs or re-authorizes AGI Desktop, so they end the reconnect sequence
 * instead of consuming the backoff budget.
 */
export function isPermanentNativeDisconnect(error: string): boolean {
  return (
    error.includes('Native host not found') ||
    error.includes('Specified native messaging host not found') ||
    error.includes('Access to the specified native messaging host is forbidden') ||
    error.includes('not allowed')
  );
}

/**
 * Delay before the given 1-based quick reconnect attempt, or null once they are
 * used up. Desktop is then closed rather than restarting, and the wait for it
 * moves from timers, which end with the worker, to the maintenance alarm.
 */
export function nativeReconnectDelayMs(attempt: number): number | null {
  if (attempt >= NATIVE_RECONNECT_MAX_ATTEMPTS) return null;
  return Math.min(
    NATIVE_RECONNECT_BASE_DELAY_MS * 2 ** Math.max(attempt - 1, 0),
    NATIVE_RECONNECT_MAX_DELAY_MS,
  );
}

const WAITING_ATTEMPT_MIN_GAP_MS = 30_000;
const WAITING_ATTEMPT_MAX_GAP_MS = 15 * 60_000;
const MAX_ANSWERED_ATTEMPTS = 16;

/** Kept for the browser session, so a new worker goes on waiting instead of starting over. */
export interface NativeReconnectProgress {
  attempt: number;
  lastAttemptAt: number;
  /** Attempts since something first answered on the bridge's port without being Desktop. */
  answeredAttempts: number;
}

export const NATIVE_RECONNECT_START: NativeReconnectProgress = {
  attempt: 0,
  lastAttemptAt: 0,
  answeredAttempts: 0,
};

export function parseNativeReconnectProgress(stored: unknown): NativeReconnectProgress {
  const progress = (stored ?? {}) as Partial<NativeReconnectProgress>;
  const count = (value: number | undefined): number =>
    Number.isSafeInteger(value) ? Math.max(value!, 0) : 0;
  return {
    attempt: count(progress.attempt),
    lastAttemptAt: count(progress.lastAttemptAt),
    answeredAttempts: Math.min(count(progress.answeredAttempts), MAX_ANSWERED_ATTEMPTS),
  };
}

export function isWaitingForDesktop(progress: NativeReconnectProgress): boolean {
  return progress.attempt >= NATIVE_RECONNECT_MAX_ATTEMPTS;
}

/** A first failure can be a Desktop that is still starting, so only the next ones wait longer. */
function answeredGapMs(answeredAttempts: number): number {
  return Math.min(
    WAITING_ATTEMPT_MIN_GAP_MS * 2 ** Math.max(answeredAttempts - 1, 0),
    WAITING_ATTEMPT_MAX_GAP_MS,
  );
}

/**
 * Each connection attempt makes Chrome start the Desktop program as a host, so
 * a long wait first asks whether anything answers on the bridge's port, which
 * costs one local request. When what answers there turns out not to be Desktop
 * the gaps grow, because every attempt also hands that program the pair token.
 * The port is still asked in between: once nobody answers, the next answer is
 * taken up at once again. A port that cannot be asked does not end the wait.
 */
export async function planWaitingAttempt(
  progress: NativeReconnectProgress,
  now: number,
  isBridgeAnswering: () => Promise<boolean>,
): Promise<{ due: boolean; answeredAttempts: number }> {
  const sinceLast = Math.abs(now - progress.lastAttemptAt);
  if (sinceLast < WAITING_ATTEMPT_MIN_GAP_MS)
    return { due: false, answeredAttempts: progress.answeredAttempts };
  if (!(await isBridgeAnswering()))
    return { due: sinceLast >= WAITING_ATTEMPT_MAX_GAP_MS, answeredAttempts: 0 };
  if (sinceLast < answeredGapMs(progress.answeredAttempts))
    return { due: false, answeredAttempts: progress.answeredAttempts };
  return {
    due: true,
    answeredAttempts: Math.min(progress.answeredAttempts + 1, MAX_ANSWERED_ATTEMPTS),
  };
}

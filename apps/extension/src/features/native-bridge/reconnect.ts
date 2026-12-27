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

/** Kept for the browser session, so a new worker goes on waiting instead of starting over. */
export interface NativeReconnectProgress {
  attempt: number;
  lastAttemptAt: number;
}

export function parseNativeReconnectProgress(stored: unknown): NativeReconnectProgress {
  const { attempt, lastAttemptAt } = (stored ?? {}) as Partial<NativeReconnectProgress>;
  return {
    attempt: Number.isSafeInteger(attempt) ? Math.max(attempt!, 0) : 0,
    lastAttemptAt: Number.isSafeInteger(lastAttemptAt) ? lastAttemptAt! : 0,
  };
}

export function isWaitingForDesktop(progress: NativeReconnectProgress): boolean {
  return progress.attempt >= NATIVE_RECONNECT_MAX_ATTEMPTS;
}

/**
 * Each connection attempt makes Chrome start the Desktop program as a host, so
 * a long wait first asks whether anything answers on the bridge's port, which
 * costs one local request. The gaps keep page loads from starting hosts when
 * another program holds that port, and keep a port that cannot be asked from
 * ending the wait.
 */
export async function isWaitingAttemptDue(
  progress: NativeReconnectProgress,
  now: number,
  isBridgeAnswering: () => Promise<boolean>,
): Promise<boolean> {
  const sinceLast = Math.abs(now - progress.lastAttemptAt);
  if (sinceLast < WAITING_ATTEMPT_MIN_GAP_MS) return false;
  return sinceLast >= WAITING_ATTEMPT_MAX_GAP_MS || (await isBridgeAnswering());
}

/** The wait a 503 carries when nothing it came from stated one. */
export const SERVICE_UNAVAILABLE_RETRY_AFTER_SECONDS = 5;
/** GitHub's primary rate-limit window, the longest wait any source here states. */
const SERVICE_UNAVAILABLE_RETRY_AFTER_MAX_SECONDS = 60 * 60;

const statedWaits = new WeakMap<object, number>();

/**
 * Records the wait the error's own source asked for, so the 503 built from it
 * carries that wait instead of the default. A wait that is not a positive
 * finite number is no wait.
 */
export function withRetryAfter<T extends object>(error: T, seconds: number | null | undefined): T {
  if (typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0) {
    statedWaits.set(
      error,
      Math.min(SERVICE_UNAVAILABLE_RETRY_AFTER_MAX_SECONDS, Math.ceil(seconds)),
    );
  }
  return error;
}

export function serviceUnavailableRetryHeaders(error?: object): Record<string, string> {
  const stated = error ? statedWaits.get(error) : undefined;
  return { 'retry-after': String(stated ?? SERVICE_UNAVAILABLE_RETRY_AFTER_SECONDS) };
}

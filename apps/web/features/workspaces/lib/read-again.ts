import { classifyRetryError, computeRetryDelayMs } from '@agiworkforce/utils/retry-policy';

const READ_AGAIN = {
  baseDelayMs: 4_000,
  maxDelayMs: 30_000,
  multiplier: 2,
  jitter: 'equal',
} as const;

/** When to repeat a failed read unasked, or null when the server's answer would be the same. */
export function readAgainDelayMs(error: unknown, failures: number): number | null {
  const { disposition, reason, retryAfterMs } = classifyRetryError(error);
  if (disposition === 'terminal' && reason.startsWith('http_')) return null;
  return computeRetryDelayMs(failures, READ_AGAIN, retryAfterMs);
}

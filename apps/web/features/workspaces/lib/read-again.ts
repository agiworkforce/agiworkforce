import { classifyRetryError, computeRetryDelayMs } from '@agiworkforce/utils/retry-policy';

const READ_AGAIN = {
  baseDelayMs: 4_000,
  maxDelayMs: 30_000,
  multiplier: 2,
  jitter: 'equal',
} as const;
const MAX_UNASKED_READS = 10;

/**
 * When to repeat a failed read unasked, or null when it is up to the person: the server
 * refused it, or has stayed away for minutes.
 */
export function readAgainDelayMs(error: unknown, failures: number): number | null {
  if (failures > MAX_UNASKED_READS) return null;
  const { disposition, reason, retryAfterMs } = classifyRetryError(error);
  if (disposition === 'terminal' && reason.startsWith('http_')) return null;
  return computeRetryDelayMs(failures, READ_AGAIN, retryAfterMs);
}

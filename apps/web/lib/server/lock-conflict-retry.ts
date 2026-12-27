import 'server-only';

import { logger } from '@/lib/logger';
import { secureRandomFloat } from '@/lib/secure-random';

/**
 * A deadlock (40P01) or a serialization failure (40001). PostgreSQL rolled the whole
 * transaction back, so running it once more is a fresh attempt and not a second write.
 */
export const LOCK_CONFLICT_CODES: ReadonlySet<string> = new Set(['40P01', '40001']);
const LOCK_CONFLICT_RETRY_JITTER_MS = { min: 20, max: 120 } as const;
const LOCK_CONFLICT_ATTEMPTS = 3;

export async function lockConflictPause(): Promise<void> {
  const { min, max } = LOCK_CONFLICT_RETRY_JITTER_MS;
  await new Promise((resolve) => setTimeout(resolve, min + secureRandomFloat() * (max - min)));
}

function isLockConflict(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string' &&
    LOCK_CONFLICT_CODES.has(error.code)
  );
}

/**
 * Runs a write again when it lost a lock conflict. `run` has to be one whole statement
 * or transaction and keep no state between runs; inside a caller's transaction a second
 * run fails on the aborted transaction, and the caller sees that error.
 */
export async function retryLockConflict<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      if (attempt >= LOCK_CONFLICT_ATTEMPTS || !isLockConflict(error)) throw error;
      logger.warn({ error, attempt }, 'A write lost a lock conflict and runs again');
      await lockConflictPause();
    }
  }
}

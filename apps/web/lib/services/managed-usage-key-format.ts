import { createHash } from 'node:crypto';

const MANAGED_USAGE_IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

export function isManagedUsageIdempotencyKey(key: string): boolean {
  return MANAGED_USAGE_IDEMPOTENCY_KEY_PATTERN.test(key);
}

const ATTEMPTS_PER_KEY = 20;
const ATTEMPT_DIGEST_CHARS = 48;

/**
 * The keys one request's attempts are booked under, first to last. An attempt
 * that failed keeps its row and its settled holds, so the next one needs a key
 * of its own; all of them follow from the key the caller sent.
 */
export function managedUsageAttemptKeys(key: string): string[] {
  const digest = createHash('sha256').update(key).digest('hex').slice(0, ATTEMPT_DIGEST_CHARS);
  return [
    key,
    ...Array.from({ length: ATTEMPTS_PER_KEY - 1 }, (_, index) => `retry.${index + 2}.${digest}`),
  ];
}

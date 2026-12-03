const MANAGED_USAGE_IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

export function isManagedUsageIdempotencyKey(key: string): boolean {
  return MANAGED_USAGE_IDEMPOTENCY_KEY_PATTERN.test(key);
}

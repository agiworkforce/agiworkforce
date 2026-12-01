export const PLATFORM_LEVER_PREFIX = 'platform.';

/**
 * A platform lever is written only through its own route, which checks the
 * typed phrase and the deployment pin and records the old and new value. The
 * generic flag writes and the stale clean-up leave it alone: an archived lever
 * falls back to its deployment variable, which can be on.
 */
export function isPlatformLeverKey(key: string): boolean {
  return key.startsWith(PLATFORM_LEVER_PREFIX);
}

import { INTERNAL_SECRET_MIN_LENGTH } from './constants.js';

/** The value `.env.example` ships; long enough to pass the length floor, so refused by value. */
export const INTERNAL_SECRET_PLACEHOLDER = 'replace-with-a-shared-random-internal-secret';

/**
 * Production refuses to start with a missing, short or placeholder internal
 * secret: the relay lets the correct secret through a locked-out address, which
 * is safe only while the secret cannot be guessed. The answer is null when it may start.
 */
export function weakInternalSecretProblem(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env['NODE_ENV'] !== 'production') return null;
  const secret = env['SIGNALING_INTERNAL_SECRET'] ?? '';
  if (secret === INTERNAL_SECRET_PLACEHOLDER) {
    return 'SIGNALING_INTERNAL_SECRET is still the .env.example placeholder; generate one from at least 32 random bytes.';
  }
  if (secret.length >= INTERNAL_SECRET_MIN_LENGTH) return null;
  return (
    `SIGNALING_INTERNAL_SECRET must be at least ${INTERNAL_SECRET_MIN_LENGTH} characters in ` +
    'production; generate one from at least 32 random bytes.'
  );
}

/**
 * Configuration of the Google account gate, read from the environment and validated by the
 * config key registry in `lib/validate-env.ts`. Kept free of server imports so the registry can
 * share these parsers.
 */

/**
 * Google allows an OAuth app it has not verified 100 users over the app's lifetime, counted
 * across every client in the Google Cloud project (docs/runbooks/connector-oauth-apps.md,
 * section 1). A configured limit above it would let the cap be reached.
 */
export const GOOGLE_UNVERIFIED_APP_USER_CAP = 100;

/**
 * The default stops new Google accounts at 80, leaving 20 for what our own count cannot see:
 * disconnected grants, test users and erased accounts Google still counts, a reconnect that replaced
 * one Google account with another on the same grant row, a consent whose callback never stored
 * a grant, the retained desktop app's client in the same project, starts admitted during one
 * cache lifetime, and an account that already holds a grant choosing a second Google account.
 */
export const DEFAULT_GOOGLE_NEW_ACCOUNT_LIMIT = 80;

export interface GoogleAccountGateConfig {
  /** False once Google has verified the app; the gate then reads nothing. */
  readonly enabled: boolean;
  /** New Google accounts stop being admitted when the count reaches this. */
  readonly limit: number;
  /** Set when a configured value was unrecognised and the safe value was used instead. */
  readonly invalid: readonly string[];
}

type Env = Readonly<Record<string, string | undefined>>;

const VERIFIED_SPELLINGS = new Set(['1', 'true', 'yes', 'on']);
const UNVERIFIED_SPELLINGS = new Set(['0', 'false', 'no', 'off']);

export function googleNewAccountLimitProblem(value: string): string | null {
  const trimmed = value.trim();
  const parsed = Number(trimmed);
  return /^\d+$/.test(trimmed) && parsed <= GOOGLE_UNVERIFIED_APP_USER_CAP
    ? null
    : `it is not a whole number from 0 to ${GOOGLE_UNVERIFIED_APP_USER_CAP}`;
}

/**
 * An unrecognised value keeps the gate on with the default limit: a typo must never open new
 * Google sign-ins past the cap.
 */
export function readGoogleAccountGateConfig(
  env: Env = {
    CONNECTOR_GOOGLE_OAUTH_APP_VERIFIED: process.env['CONNECTOR_GOOGLE_OAUTH_APP_VERIFIED'],
    CONNECTOR_GOOGLE_NEW_ACCOUNT_LIMIT: process.env['CONNECTOR_GOOGLE_NEW_ACCOUNT_LIMIT'],
  },
): GoogleAccountGateConfig {
  const invalid: string[] = [];

  const verifiedRaw = env['CONNECTOR_GOOGLE_OAUTH_APP_VERIFIED']?.trim().toLowerCase() ?? '';
  const verified = VERIFIED_SPELLINGS.has(verifiedRaw);
  if (verifiedRaw && !verified && !UNVERIFIED_SPELLINGS.has(verifiedRaw)) {
    invalid.push('CONNECTOR_GOOGLE_OAUTH_APP_VERIFIED');
  }

  const limitRaw = env['CONNECTOR_GOOGLE_NEW_ACCOUNT_LIMIT']?.trim() ?? '';
  let limit = DEFAULT_GOOGLE_NEW_ACCOUNT_LIMIT;
  if (limitRaw) {
    if (googleNewAccountLimitProblem(limitRaw) === null) limit = Number(limitRaw);
    else invalid.push('CONNECTOR_GOOGLE_NEW_ACCOUNT_LIMIT');
  }

  return { enabled: !verified, limit, invalid };
}

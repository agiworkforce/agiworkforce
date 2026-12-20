import 'server-only';

import {
  GOOGLE_SIGN_IN_CONNECTOR_IDS,
  connectorSignsInWithGoogle,
} from '@agiworkforce/cloud-contracts';
import {
  CONNECTOR_GOOGLE_ACCOUNT_CAP_CODE,
  CONNECTOR_GOOGLE_ACCOUNT_CAP_MESSAGE,
  CONNECTOR_GOOGLE_ACCOUNT_CAP_UNREADABLE_MESSAGE,
} from '@agiworkforce/types';

import {
  readGoogleAccountGateConfig,
  type GoogleAccountGateConfig,
} from '@/lib/connectors/google-account-gate-config';
import {
  tallyConnectorAccountGrants,
  userHoldsConnectorGrantOrAuthorization,
  type ConnectorAccountGrantTally,
} from '@/lib/connectors/oauth-store';
import { logger } from '@/lib/logger';
import { readRedisWithinBudget, wasRedisReadAbandoned } from '@/lib/server/bounded-redis-read';
import { getKeyValueStore } from '@/lib/server/key-value';

/**
 * @file Stops offering new Google connections before Google's limit on users of an OAuth app
 * it has not verified, while every existing Google connection keeps working.
 *
 * What is counted: distinct Google accounts holding a live grant to any connector that signs in
 * with Google, plus people holding an unfinished Google authorization and no live grant. One
 * account with Gmail, Calendar and Drive counts once. A grant whose account was never named
 * (Gmail grants made before the identity scopes) counts as one account each, never merged.
 *
 * The count is a lower bound on Google's own figure, which is lifetime: Google also counts
 * revoked grants (left out here, as every read of the grant table leaves them out), test users,
 * accounts erased with the person's account, a Google account replaced by another on the same
 * grant row, and consents whose callback never stored a grant. The configured limit keeps a
 * margin below Google's cap for that gap (google-account-gate-config.ts).
 *
 * Only the start of a new authorization is gated: the callback, token refresh and tool calls
 * never read this, and anyone holding a live Google grant, or an unfinished Google
 * authorization, may start one even at capacity.
 */

export type GoogleAccountGateState = 'open' | 'at_capacity' | 'unreadable';

export interface GoogleAccountGateRefusal {
  readonly code: typeof CONNECTOR_GOOGLE_ACCOUNT_CAP_CODE | 'connectors_unavailable';
  readonly reason: string;
  /** 403 for the limit, 503 when the count could not be read. */
  readonly httpStatus: 403 | 503;
}

const COUNT_CACHE_KEY = 'connectors:google-account-count:v1';
/** Shared across instances; with the per-instance memo, a count is at most 60 seconds old. */
const SHARED_COUNT_TTL_SECONDS = 45;
const INSTANCE_MEMO_TTL_MS = 15_000;

/** How long one person's holder answer is reused, the same bound as a count's age. */
const HOLDER_MEMO_TTL_MS = 60_000;
const HOLDER_MEMO_MAX_ENTRIES = 5_000;

let memo: { count: number; expiresAt: number } | null = null;
const holderMemo = new Map<string, { held: boolean; expiresAt: number }>();

export function __resetGoogleAccountGateForTests(): void {
  memo = null;
  holderMemo.clear();
}

export function isGoogleSignInConnector(connectorId: string): boolean {
  return connectorSignsInWithGoogle(connectorId);
}

/** Distinct named accounts across every Google connector, plus each unnamed grant as its own. */
export function countGoogleAccounts(
  grants: readonly ConnectorAccountGrantTally[],
  pendingPeople: number,
): number {
  const named = new Set<string>();
  let unnamed = 0;
  for (const tally of grants) {
    if (!isGoogleSignInConnector(tally.connectorId)) continue;
    const account = tally.account?.trim().toLowerCase();
    if (account) named.add(account);
    else unnamed += Math.max(0, tally.grants);
  }
  return named.size + unnamed + Math.max(0, pendingPeople);
}

function isCachedCount(value: unknown): value is { count: number } {
  return (
    typeof value === 'object' &&
    value !== null &&
    Number.isInteger((value as { count?: unknown }).count) &&
    (value as { count: number }).count >= 0
  );
}

async function readSharedCount(): Promise<number | null> {
  let store: ReturnType<typeof getKeyValueStore>;
  try {
    store = getKeyValueStore();
  } catch {
    return null;
  }
  if (!store) return null;
  try {
    const cached = await readRedisWithinBudget(store.get<unknown>(COUNT_CACHE_KEY));
    if (wasRedisReadAbandoned(cached) || !isCachedCount(cached)) return null;
    return cached.count;
  } catch (error) {
    logger.debug({ error }, '[google-account-gate] shared count unreadable');
    return null;
  }
}

async function writeSharedCount(count: number): Promise<void> {
  try {
    const store = getKeyValueStore();
    if (!store) return;
    await store.set(COUNT_CACHE_KEY, { count }, { ttlSeconds: SHARED_COUNT_TTL_SECONDS });
  } catch (error) {
    logger.debug({ error }, '[google-account-gate] shared count not written');
  }
}

/**
 * The Google account count, or null when neither the cache nor the database answers. A cached
 * count is read first (this instance's memo, then the shared store), so listing connectors costs
 * at most one database read per instance per memo lifetime, even when the shared store is down.
 */
export async function readGoogleAccountCount(now: () => number = Date.now): Promise<number | null> {
  if (memo && now() < memo.expiresAt) return memo.count;
  let count = await readSharedCount();
  if (count === null) {
    try {
      const tally = await tallyConnectorAccountGrants(GOOGLE_SIGN_IN_CONNECTOR_IDS);
      count = countGoogleAccounts(tally.grants, tally.pendingPeople);
    } catch (error) {
      logger.error(
        { error: error instanceof Error ? error.message : String(error) },
        '[google-account-gate] Google account count unreadable; new Google connections withheld',
      );
      return null;
    }
    await writeSharedCount(count);
  }
  memo = { count, expiresAt: now() + INSTANCE_MEMO_TTL_MS };
  return count;
}

export interface GoogleAccountGateAsk {
  userId: string;
  /**
   * Whether this person holds a live Google grant or an unfinished Google authorization, when
   * the caller has already read both. Omitted, it is read only if the gate would refuse, and the
   * answer is reused for a minute so a capped list or chat turn does not query it each time.
   */
  holdsGoogleGrant?: boolean;
  config?: GoogleAccountGateConfig;
}

async function holdsGoogleGrantOrAuthorization(
  userId: string,
  now: number = Date.now(),
): Promise<boolean> {
  const cached = holderMemo.get(userId);
  if (cached && now < cached.expiresAt) return cached.held;
  let held = false;
  try {
    held = await userHoldsConnectorGrantOrAuthorization(userId, GOOGLE_SIGN_IN_CONNECTOR_IDS);
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error), userId },
      '[google-account-gate] Google grant history unreadable; treated as none',
    );
    return false;
  }
  if (holderMemo.size >= HOLDER_MEMO_MAX_ENTRIES) holderMemo.clear();
  holderMemo.set(userId, { held, expiresAt: now + HOLDER_MEMO_TTL_MS });
  return held;
}

let reportedInvalidConfig = false;

/**
 * Whether this person may start a new Google authorization. The count is read only when the
 * gate is on and the person is not already known to hold a Google grant; whether they hold one
 * is read only when the gate would refuse them and the caller did not say.
 */
export async function googleAccountGateState(
  ask: GoogleAccountGateAsk,
): Promise<GoogleAccountGateState> {
  const config = ask.config ?? readGoogleAccountGateConfig();
  if (config.invalid.length > 0 && !reportedInvalidConfig) {
    reportedInvalidConfig = true;
    logger.error(
      { keys: config.invalid },
      '[google-account-gate] unrecognised configuration; the gate stays on with the default limit',
    );
  }
  if (!config.enabled || ask.holdsGoogleGrant === true) return 'open';

  const count = await readGoogleAccountCount();
  if (count !== null && count < config.limit) return 'open';

  const held =
    ask.holdsGoogleGrant === undefined
      ? await holdsGoogleGrantOrAuthorization(ask.userId)
      : ask.holdsGoogleGrant;
  if (held) return 'open';
  return count === null ? 'unreadable' : 'at_capacity';
}

export function googleAccountGateRefusal(
  state: GoogleAccountGateState,
): GoogleAccountGateRefusal | null {
  if (state === 'open') return null;
  return state === 'at_capacity'
    ? {
        code: CONNECTOR_GOOGLE_ACCOUNT_CAP_CODE,
        reason: CONNECTOR_GOOGLE_ACCOUNT_CAP_MESSAGE,
        httpStatus: 403,
      }
    : {
        code: 'connectors_unavailable',
        reason: CONNECTOR_GOOGLE_ACCOUNT_CAP_UNREADABLE_MESSAGE,
        httpStatus: 503,
      };
}

/**
 * The refusal for starting `connectorId` now, or null. Connectors that do not sign in with
 * Google never read anything.
 */
export async function googleAccountGateRefusalFor(
  ask: GoogleAccountGateAsk & { connectorId: string | null },
): Promise<GoogleAccountGateRefusal | null> {
  if (!ask.connectorId || !isGoogleSignInConnector(ask.connectorId)) return null;
  const state = await googleAccountGateState(ask);
  if (state === 'at_capacity') {
    logger.info(
      { userId: ask.userId, connectorId: ask.connectorId },
      '[google-account-gate] new Google connection withheld at the configured limit',
    );
  }
  return googleAccountGateRefusal(state);
}

/**
 * The offered list with the Google connectors this person may not start removed, and the
 * refusal each removed one carries. Reads nothing when the list holds no Google connector.
 */
export async function withheldGoogleConnectors(
  ask: GoogleAccountGateAsk & { connectorIds: readonly string[] },
): Promise<{ offered: string[]; withheld: Map<string, GoogleAccountGateRefusal> }> {
  const withheld = new Map<string, GoogleAccountGateRefusal>();
  const google = ask.connectorIds.filter(isGoogleSignInConnector);
  if (google.length === 0) return { offered: [...ask.connectorIds], withheld };
  const refusal = googleAccountGateRefusal(await googleAccountGateState(ask));
  if (!refusal) return { offered: [...ask.connectorIds], withheld };
  for (const connectorId of google) withheld.set(connectorId, refusal);
  return {
    offered: ask.connectorIds.filter((connectorId) => !withheld.has(connectorId)),
    withheld,
  };
}

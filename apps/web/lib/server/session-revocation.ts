import 'server-only';

import {
  isIdentityRequestRejected,
  type IdentityProvider,
  type IdentitySession,
} from '@agiworkforce/identity';
import { withTimeout } from '@agiworkforce/utils';

import { assertActiveSessionPage } from '@/lib/server/active-session-page';
import { logger } from '@/lib/logger';
import { recordAuditEvent } from '@/lib/security-audit';
import { revokeEveryMobileIntentToken } from '@/lib/server/mobile-intent-tokens';
import { IDENTITY_LOOKUP_TIMEOUT_MS } from '@/lib/server/identity-timeouts';
import { SESSION_STATUS_ACTIVE } from '@/lib/server/session-status';

export type IdentitySessionOperations = Pick<
  IdentityProvider,
  'listUserSessions' | 'revokeSession'
>;

const PAGE_SIZE = 100;
/** How many pages a caller that looks for certain sessions may read; past them they stay unknown. */
const MAX_SEARCHED_PAGES = 5;
const REVOKE_BATCH_SIZE = 10;
const MAX_REVOKE_PASSES = 200;
const REVOKE_MAX_ATTEMPTS = 3;
const REVOKE_BACKOFF_BASE_MS = 500;
const REVOKE_BACKOFF_CEILING_MS = 30_000;
const RATE_LIMITED_STATUS = 429;

export interface ActiveIdentitySessions {
  sessions: IdentitySession[];
  totalCount: number;
  truncated: boolean;
}

export interface RevokeOutcome {
  ended: string[];
  alreadyGone: string[];
  failed: string[];
}

export interface RevokeSweep extends RevokeOutcome {
  currentSession: IdentitySession | undefined;
  incomplete: boolean;
  targetCount: number;
}

/**
 * One page, plus what the provider says the account holds. Walking every page
 * used to end in a 503 with a Retry that could never succeed, and reading the
 * pages instead of throwing merely traded that for a provider rate limit: on an
 * account with three thousand sessions the twenty reads this took per view
 * returned 429 and the pane failed again. The count carries the rest.
 */
export async function listActiveIdentitySessions(
  identity: IdentitySessionOperations,
  userId: string,
): Promise<ActiveIdentitySessions> {
  const response = await identity.listUserSessions(userId, {
    status: SESSION_STATUS_ACTIVE,
    limit: PAGE_SIZE,
    offset: 0,
  });
  assertActiveSessionPage(response.sessions, userId);
  if (!Number.isSafeInteger(response.totalCount) || response.totalCount < 0) {
    throw new Error('Identity provider returned an invalid active session count');
  }
  const sessions = [...response.sessions];
  const totalCount = Math.max(response.totalCount, sessions.length);

  return { sessions, totalCount, truncated: sessions.length < totalCount };
}

/**
 * The active sessions of an account, read past the first page only when one of the `sought` ones is
 * not on it, and then up to {@link MAX_SEARCHED_PAGES}. A session missing here has ended only when
 * `truncated` is false: a list that changed while it was read can have moved it between two pages.
 * The whole search takes {@link IDENTITY_LOOKUP_TIMEOUT_MS} at most: a first page later than that is
 * an error, and further pages later than that leave what the first one said.
 */
export async function findActiveIdentitySessions(
  identity: IdentitySessionOperations,
  userId: string,
  sought: readonly string[],
): Promise<ActiveIdentitySessions> {
  const deadline = Date.now() + IDENTITY_LOOKUP_TIMEOUT_MS;
  const first = await withTimeout(
    () => listActiveIdentitySessions(identity, userId),
    IDENTITY_LOOKUP_TIMEOUT_MS,
  );
  const isHeld = new Set(first.sessions.map((session) => session.id));
  if (!first.truncated || sought.every((id) => isHeld.has(id))) return first;
  const pages = Math.min(MAX_SEARCHED_PAGES, Math.ceil(first.totalCount / PAGE_SIZE));
  try {
    const further = await withTimeout(
      () =>
        Promise.all(
          Array.from({ length: pages - 1 }, (_, index) =>
            identity.listUserSessions(userId, {
              status: SESSION_STATUS_ACTIVE,
              limit: PAGE_SIZE,
              offset: (index + 1) * PAGE_SIZE,
            }),
          ),
        ),
      deadline - Date.now(),
    );
    for (const page of further) assertActiveSessionPage(page.sessions, userId);
    const byId = new Map(
      [first, ...further].flatMap((page) =>
        page.sessions.map((session) => [session.id, session] as const),
      ),
    );
    const isUnchanged = further.every((page) => page.totalCount === first.totalCount);
    return {
      sessions: [...byId.values()],
      totalCount: first.totalCount,
      truncated: !isUnchanged || byId.size < first.totalCount,
    };
  } catch (error) {
    logger.warn({ error, userId }, 'The further active sessions of an account could not be read');
    return first;
  }
}

function errorStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null;
  const status = (error as { status?: unknown }).status;
  return typeof status === 'number' ? status : null;
}

// Only the adapter's typed finding counts: a numeric 400 or 404 on its own, or a message that says
// "not found", does not prove the provider dropped the session, so those stay in `failed`.
export function isAlreadyGone(error: unknown): boolean {
  return isIdentityRequestRejected(error) && error.absent;
}

/**
 * Milliseconds to wait before another attempt, or null when the error is not a
 * rate limit and retrying it would only spend another call. The provider sends
 * Retry-After in seconds and the SDK surfaces it as retryAfter; without one this
 * backs off exponentially rather than guessing the provider's window.
 */
function rateLimitDelayMs(error: unknown, attempt: number): number | null {
  if (errorStatus(error) !== RATE_LIMITED_STATUS) return null;
  const retryAfter = (error as { retryAfter?: unknown }).retryAfter;
  if (typeof retryAfter === 'number' && Number.isFinite(retryAfter)) {
    return Math.min(Math.max(retryAfter, 0) * 1000, REVOKE_BACKOFF_CEILING_MS);
  }
  return Math.min(REVOKE_BACKOFF_BASE_MS * 2 ** (attempt - 1), REVOKE_BACKOFF_CEILING_MS);
}

function delay(ms: number): Promise<void> {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

export async function revokeInBatches(
  identity: IdentitySessionOperations,
  sessions: IdentitySession[],
): Promise<RevokeOutcome> {
  const ended: string[] = [];
  const alreadyGone: string[] = [];
  const failed: string[] = [];
  let queue = sessions.map((session) => ({ id: session.id, attempts: 0 }));

  while (queue.length > 0) {
    const batch = queue.slice(0, REVOKE_BATCH_SIZE);
    queue = queue.slice(REVOKE_BATCH_SIZE);
    const results = await Promise.allSettled(batch.map(({ id }) => identity.revokeSession(id)));

    let pauseMs = 0;
    results.forEach((result, index) => {
      const item = batch[index];
      if (!item) return;
      if (result.status === 'fulfilled') {
        ended.push(item.id);
        return;
      }
      // A session the provider has already dropped is not a failure to report
      // back: the user asked for it to be gone and it is gone.
      if (isAlreadyGone(result.reason)) {
        alreadyGone.push(item.id);
        return;
      }
      const attempts = item.attempts + 1;
      const retryMs = rateLimitDelayMs(result.reason, attempts);
      if (retryMs === null || attempts >= REVOKE_MAX_ATTEMPTS) {
        failed.push(item.id);
        return;
      }
      pauseMs = Math.max(pauseMs, retryMs);
      queue.push({ id: item.id, attempts });
    });

    // The rate limit belongs to the account, not to one session, so the whole
    // sweep waits out the window the provider asked for.
    await delay(pauseMs);
  }

  return { ended, alreadyGone, failed };
}

async function revokeIntentTokensAfterSweep(userId: string): Promise<boolean> {
  try {
    await revokeEveryMobileIntentToken(userId);
    return true;
  } catch (error) {
    logger.error({ error, userId }, 'Ask from Siri tokens were not revoked with the sessions');
    await recordAuditEvent({
      userId,
      eventType: 'session_revoked',
      outcome: 'failure',
      detail: { resourceType: 'device', source: 'ask_intent', status: 'incomplete' },
    });
    return false;
  }
}

export async function finishIntentRevocation(sweep: RevokeSweep, userId: string): Promise<boolean> {
  return !sweep.incomplete || revokeIntentTokensAfterSweep(userId);
}

export async function revokeEveryOtherSession(
  identity: IdentitySessionOperations,
  userId: string,
  currentSessionId: string | null,
  identitySubject: string = userId,
): Promise<RevokeSweep> {
  let sweep: RevokeSweep;
  try {
    sweep = await sweepOtherSessions(identity, identitySubject, currentSessionId);
  } catch (error) {
    await revokeIntentTokensAfterSweep(userId);
    throw error;
  }
  return (await revokeIntentTokensAfterSweep(userId)) ? sweep : { ...sweep, incomplete: true };
}

/**
 * For a change that has already happened: device credentials, the notice and the
 * record still have to follow, so a sweep that threw counts as unfinished rather
 * than ending the request. Use as `revokeEveryOtherSession(...).catch(...)`.
 */
export function unfinishedSweep(error: unknown, userId: string): RevokeSweep {
  logger.error({ error, userId }, 'The other sessions could not be read or ended');
  return {
    ended: [],
    alreadyGone: [],
    failed: [],
    currentSession: undefined,
    incomplete: true,
    targetCount: 0,
  };
}

async function sweepOtherSessions(
  identity: IdentitySessionOperations,
  identitySubject: string,
  currentSessionId: string | null,
): Promise<RevokeSweep> {
  const ended: string[] = [];
  const alreadyGone: string[] = [];
  const failed: string[] = [];
  const attempted = new Set<string>();
  let currentSession: IdentitySession | undefined;
  let targetCount = 0;

  // A revoked session leaves the active list, so the first page always holds
  // the next batch of work and the whole account never has to be in memory.
  // The attempted set stops a session the provider refuses to revoke from being
  // retried for ever.
  for (let pass = 0; pass < MAX_REVOKE_PASSES; pass++) {
    const page = await listActiveIdentitySessions(identity, identitySubject);
    const foundCurrent = page.sessions.find((session) => session.id === currentSessionId);
    currentSession = foundCurrent ?? currentSession;
    if (pass === 0) {
      targetCount = Math.max(0, page.totalCount - (foundCurrent ? 1 : 0));
    }

    const pending = page.sessions.filter(
      (session) => session.id !== currentSessionId && !attempted.has(session.id),
    );
    if (pending.length === 0) {
      const incomplete =
        page.truncated || page.sessions.some((session) => session.id !== currentSessionId);
      if (page.truncated) {
        return { ended, alreadyGone, failed, currentSession, incomplete, targetCount };
      }
      // A refusal does not say whether the session still runs; the whole list read after it does.
      const active = new Set(page.sessions.map((session) => session.id));
      return {
        ended,
        alreadyGone: [...alreadyGone, ...failed.filter((id) => !active.has(id))],
        failed: failed.filter((id) => active.has(id)),
        currentSession,
        incomplete,
        targetCount,
      };
    }

    for (const session of pending) attempted.add(session.id);
    const outcome = await revokeInBatches(identity, pending);
    ended.push(...outcome.ended);
    alreadyGone.push(...outcome.alreadyGone);
    failed.push(...outcome.failed);
  }

  return { ended, alreadyGone, failed, currentSession, incomplete: true, targetCount };
}

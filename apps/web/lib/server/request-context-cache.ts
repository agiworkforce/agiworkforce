import 'server-only';

import { after } from 'next/server';

import { getKeyValueStore } from '@/lib/server/key-value';
import { logger } from '@/lib/logger';
import { readRedisWithinBudget, wasRedisReadAbandoned } from '@/lib/server/bounded-redis-read';

const CACHE_KEY_PREFIX = 'req-ctx:v1';
export const REQUEST_CONTEXT_CACHE_TTL_SECONDS = 5 * 60;

function writeOffRequestPath(write: () => Promise<void>): Promise<void> {
  const pending = write();
  try {
    after(pending);
  } catch {
    void pending;
  }
  return pending;
}

interface CachedAccountStatus {
  status: string | null;
}

interface CachedActiveOrganization {
  organizationId: string | null;
}

function accountStatusKey(userId: string): string {
  return `${CACHE_KEY_PREFIX}:account-status:${userId}`;
}

function activeOrganizationKey(userId: string): string {
  return `${CACHE_KEY_PREFIX}:active-org:${userId}`;
}

/**
 * Never throws. A misconfigured or unavailable Redis client is exactly the
 * outage this cache must fall through on, not a reason to fail the request.
 */
function resolveStore(): ReturnType<typeof getKeyValueStore> {
  try {
    return getKeyValueStore();
  } catch {
    return null;
  }
}

/**
 * Returns `undefined` on a cache miss or a Redis outage, either of which
 * means the caller must fall through to Postgres. A cached "no value" state
 * (status null, no active organization) comes back as `null`, distinct from
 * a miss.
 */
export async function getCachedAccountStatus(userId: string): Promise<string | null | undefined> {
  const store = resolveStore();
  if (!store) return undefined;
  try {
    const cached = await readRedisWithinBudget(
      store.get<CachedAccountStatus>(accountStatusKey(userId)),
    );
    if (wasRedisReadAbandoned(cached) || !cached) return undefined;
    return cached.status;
  } catch (err) {
    logger.debug({ err, userId }, '[request-context-cache] account-status read failed');
    return undefined;
  }
}

export async function setCachedAccountStatus(userId: string, status: string | null): Promise<void> {
  const store = resolveStore();
  if (!store) return;
  void writeOffRequestPath(async () => {
    try {
      await store.set(accountStatusKey(userId), { status } satisfies CachedAccountStatus, {
        ttlSeconds: REQUEST_CONTEXT_CACHE_TTL_SECONDS,
      });
    } catch (err) {
      logger.debug({ err, userId }, '[request-context-cache] account-status write failed');
    }
  });
}

export async function invalidateAccountStatusCache(userId: string): Promise<void> {
  const store = resolveStore();
  if (!store) return;
  try {
    await store.delete(accountStatusKey(userId));
  } catch (err) {
    logger.debug({ err, userId }, '[request-context-cache] account-status invalidation failed');
  }
}

export async function getCachedActiveOrganizationId(
  userId: string,
): Promise<string | null | undefined> {
  const store = resolveStore();
  if (!store) return undefined;
  try {
    const cached = await readRedisWithinBudget(
      store.get<CachedActiveOrganization>(activeOrganizationKey(userId)),
    );
    if (wasRedisReadAbandoned(cached) || !cached) return undefined;
    return cached.organizationId;
  } catch (err) {
    logger.debug({ err, userId }, '[request-context-cache] active-organization read failed');
    return undefined;
  }
}

/**
 * Keeps what a read found in Postgres. It never replaces an entry: a switch may have been
 * committed and published while that read was under way, and its answer is then the older one.
 */
export async function setCachedActiveOrganizationId(
  userId: string,
  organizationId: string | null,
): Promise<void> {
  const store = resolveStore();
  if (!store) return;
  void writeOffRequestPath(async () => {
    try {
      await store.set(
        activeOrganizationKey(userId),
        { organizationId } satisfies CachedActiveOrganization,
        { ttlSeconds: REQUEST_CONTEXT_CACHE_TTL_SECONDS, onlyIfAbsent: true },
      );
    } catch (err) {
      logger.debug({ err, userId }, '[request-context-cache] active-organization write failed');
    }
  });
}

/**
 * Puts a switch in front of every reader. Call it once the switch is committed: the page the
 * person opens next has to find it, so the write is waited for, within the budget of a read.
 */
export async function publishActiveOrganizationId(
  userId: string,
  organizationId: string | null,
): Promise<void> {
  const store = resolveStore();
  if (!store) return;
  await readRedisWithinBudget(
    writeOffRequestPath(async () => {
      try {
        await store.set(
          activeOrganizationKey(userId),
          { organizationId } satisfies CachedActiveOrganization,
          { ttlSeconds: REQUEST_CONTEXT_CACHE_TTL_SECONDS },
        );
      } catch (err) {
        logger.warn({ err, userId }, '[request-context-cache] workspace switch not published');
      }
    }),
  );
}

export async function invalidateActiveOrganizationCache(userId: string): Promise<void> {
  const store = resolveStore();
  if (!store) return;
  try {
    await store.delete(activeOrganizationKey(userId));
  } catch (err) {
    logger.debug(
      { err, userId },
      '[request-context-cache] active-organization invalidation failed',
    );
  }
}

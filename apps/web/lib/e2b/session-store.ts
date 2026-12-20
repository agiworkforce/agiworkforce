import 'server-only';

import type {
  FreeTurnSandboxHold,
  SandboxComputeReservationRecord,
} from '@/lib/e2b/compute-metering';
import { logger } from '@/lib/logger';
import { secureToken } from '@/lib/secure-random';
import { getKeyValueStore } from '@/lib/server/key-value';
import type { StagedStorageRecord } from '@/lib/e2b/types';
import type { CloudCodeNetworkAccess } from '@agiworkforce/types';

export interface StoredContext {
  id: string;
  language: string;
  cwd: string;
}

export interface E2BSession {
  sandboxId: string;
  contexts: Record<string, StoredContext>;
  activeSinceMs?: number;
  networkAccess?: CloudCodeNetworkAccess;
  extraHosts?: readonly string[];
  templateId?: string;
  /** Rate this sandbox was admitted at, in microUSD per second, settled from at teardown. */
  computeMicrousdPerSecond?: number;
  /** The credit reservation this sandbox's seconds are settled against. */
  computeReservation?: SandboxComputeReservationRecord;
  /** Large chat files already streamed into this sandbox, by asset id. */
  stagedStorage?: StagedStorageRecord;
}

export interface E2BSessionScope {
  tenantId: string;
  userId: string;
  conversationId?: string;
  resource?: {
    kind: 'code_session' | 'chat_run' | 'agent_home';
    id: string;
  };
  networkAccess?: CloudCodeNetworkAccess;
  planTier?: string;
  /** E2B template id. Omitted means the SDK's default image. */
  templateId?: string | null;
  /**
   * A harness credential the caller supplied directly, bypassing managed
   * provider resolution. Wins over it when present.
   */
  explicitCredential?: { envVar: string; value: string } | null;
  /** Extra hostnames allowed on top of the networkAccess preset. */
  extraHosts?: readonly string[];
  /**
   * A sandbox with no egress at all and no harness credential: not even the
   * provider-proxy host the presets add. Code Mode runs each script in one,
   * because a script talks to the host only through files.
   */
  isolated?: true;
  /**
   * For an isolated sandbox: the most it may live. It is killed, never paused,
   * when this runs out, and it never takes a slot from the person's own
   * sandboxes: with the plan's count full it is refused.
   */
  isolatedLifetimeMs?: number;
  /** The Free chat turn whose window hold a new sandbox lifetime is taken from. */
  freeTurnHold?: FreeTurnSandboxHold;
  /** The paid chat turn this sandbox runs inside, whose own hold its admission leaves out. */
  parentManagedUsageKey?: string;
  /**
   * When the caller pauses or releases this sandbox, as epoch milliseconds. A
   * chat turn pauses its sandbox when it ends, so the interval it admits is
   * funded and timed out to that moment rather than to the plan's longest run.
   */
  releaseByMs?: number;
  /**
   * Set only by the call that provisions a Code session. That sandbox holds the
   * session's clone, so every later call attaches to it or is refused: an empty
   * sandbox in its place would hold none of the session's work.
   */
  provisionsCodeSession?: boolean;
}

export const MANAGED_CLOUD_E2B_TENANT_ID = 'managed-cloud';

// Single source of truth for the chat sandbox's egress policy. It runs
// model-directed code that can act on untrusted content, so it gets the trusted
// package/source allowlist plus deny-all rather than the SDK's internet-open default.
export const CHAT_SANDBOX_NETWORK_ACCESS: CloudCodeNetworkAccess = 'trusted';

export function managedCloudE2BSessionScope(
  userId: string,
  conversationId: string,
): E2BSessionScope {
  return { tenantId: MANAGED_CLOUD_E2B_TENANT_ID, userId, conversationId };
}

/**
 * Sandbox metadata naming the agent whose home this is (beside `userId`, the
 * person it belongs to). The reclaim sweep
 * and the coldest-paused eviction both read it, so a home is never taken as an
 * idle cache: it is the user's computer, kept paused between uses.
 */
export const AGENT_HOME_METADATA_KEY = 'agentHome';

/**
 * One cloud computer per person and agent: an agent is a boundary, so two of a
 * person's agents never share a home, and two people using one shared agent
 * each get their own.
 */
export function managedCloudAgentHomeScope(userId: string, agentId: string): E2BSessionScope {
  return {
    tenantId: MANAGED_CLOUD_E2B_TENANT_ID,
    userId,
    resource: { kind: 'agent_home', id: agentId },
  };
}

export function managedCloudChatRunE2BSessionScope(userId: string, runId: string): E2BSessionScope {
  return {
    tenantId: MANAGED_CLOUD_E2B_TENANT_ID,
    userId,
    resource: { kind: 'chat_run', id: runId },
  };
}

export function managedCloudCodeSessionScope(
  userId: string,
  codeSessionId: string,
  networkAccess: CloudCodeNetworkAccess,
  planTier?: string,
  templateId?: string | null,
  explicitCredential?: { envVar: string; value: string } | null,
  extraHosts?: readonly string[],
): E2BSessionScope {
  return {
    tenantId: MANAGED_CLOUD_E2B_TENANT_ID,
    userId,
    resource: { kind: 'code_session', id: codeSessionId },
    networkAccess,
    ...(planTier ? { planTier } : {}),
    ...(templateId ? { templateId } : {}),
    ...(explicitCredential ? { explicitCredential } : {}),
    ...(extraHosts && extraHosts.length > 0 ? { extraHosts } : {}),
  };
}

const SESSION_TTL_SECONDS = 24 * 60 * 60;

function encodeKeyPart(value: string): string {
  return encodeURIComponent(value);
}

function sessionKey(scope: E2BSessionScope): string {
  if (scope.resource) {
    return [
      'e2b:session:v3',
      encodeKeyPart(scope.tenantId),
      encodeKeyPart(scope.userId),
      encodeKeyPart(scope.resource.kind),
      encodeKeyPart(scope.resource.id),
    ].join(':');
  }
  return [
    'e2b:session:v2',
    encodeKeyPart(scope.tenantId),
    encodeKeyPart(scope.userId),
    encodeKeyPart(scope.conversationId ?? ''),
  ].join(':');
}

function scopeLog(scope: E2BSessionScope): Record<string, string | undefined> {
  return {
    tenantId: scope.tenantId,
    userId: scope.userId,
    conversationId: scope.conversationId,
    resourceKind: scope.resource?.kind,
    resourceId: scope.resource?.id,
  };
}

export type E2BSessionLookup =
  { status: 'found'; session: E2BSession } | { status: 'missing' } | { status: 'unreadable' };

/** The scope's mapping, telling one that is not there apart from a store that could not answer. */
export async function lookupE2BSession(scope: E2BSessionScope): Promise<E2BSessionLookup> {
  const store = getKeyValueStore();
  if (!store) return { status: 'unreadable' };
  try {
    const value = await store.get<E2BSession>(sessionKey(scope));
    return value ? { status: 'found', session: value } : { status: 'missing' };
  } catch (err) {
    logger.warn({ err, ...scopeLog(scope) }, '[e2b] session-store get failed');
    return { status: 'unreadable' };
  }
}

/** The scope's mapping, or null when there is none or the store could not answer. */
export async function getE2BSession(scope: E2BSessionScope): Promise<E2BSession | null> {
  const found = await lookupE2BSession(scope);
  return found.status === 'found' ? found.session : null;
}

export async function saveE2BSession(scope: E2BSessionScope, session: E2BSession): Promise<void> {
  const store = getKeyValueStore();
  if (!store) return;
  try {
    // An agent home outlives any one conversation, so its mapping does not
    // expire: an expired mapping would orphan the person's paused computer.
    await store.set(
      sessionKey(scope),
      session,
      scope.resource?.kind === 'agent_home' ? {} : { ttlSeconds: SESSION_TTL_SECONDS },
    );
  } catch (err) {
    logger.warn({ err, ...scopeLog(scope) }, '[e2b] session-store save failed');
  }
}

export async function deleteE2BSession(scope: E2BSessionScope): Promise<void> {
  const store = getKeyValueStore();
  if (!store) return;
  try {
    await store.delete(sessionKey(scope));
  } catch (err) {
    logger.warn({ err, ...scopeLog(scope) }, '[e2b] session-store delete failed');
  }
}

export interface E2BCachePurgeResult {
  deleted: number;
  failed: number;
  reachable: boolean;
}

const GLOB_METACHARACTERS = /[*?[\]\\^]/u;
const SCAN_PAGE = 500;
const SCAN_START_CURSOR = '0';

function userScopedKeyPatterns(owner: string): string[] {
  return [
    `e2b:session:v2:*:${owner}:*`,
    `e2b:session:v3:*:${owner}:*`,
    `e2b:create-lock:v1:*:${owner}`,
  ];
}

export async function deleteE2BSessionsForUser(userId: string): Promise<E2BCachePurgeResult> {
  const store = getKeyValueStore();
  if (!store) return { deleted: 0, failed: 0, reachable: false };

  const owner = encodeKeyPart(userId);
  if (GLOB_METACHARACTERS.test(owner)) {
    logger.error(
      { userId },
      '[e2b] refusing to purge sandbox cache: the owner id would widen the match pattern',
    );
    return { deleted: 0, failed: userScopedKeyPatterns(owner).length, reachable: true };
  }

  let deleted = 0;
  let failed = 0;
  for (const match of userScopedKeyPatterns(owner)) {
    let cursor = SCAN_START_CURSOR;
    try {
      do {
        const page = await store.scan(cursor, { match, count: SCAN_PAGE });
        cursor = page.cursor;
        if (page.keys.length > 0) {
          await store.delete(...page.keys);
          deleted += page.keys.length;
        }
      } while (cursor !== SCAN_START_CURSOR);
    } catch (err) {
      failed += 1;
      logger.error({ err, userId, match }, '[e2b] sandbox cache purge failed for a key pattern');
    }
  }

  return { deleted, failed, reachable: true };
}

/**
 * Forgets every person's mapping of one agent's homes. Used when the agent goes
 * and the homes themselves could not all be killed: an unmapped home is an
 * orphan, which the reclaim sweep kills.
 */
export async function deleteAgentHomeMappingsForAgent(
  agentId: string,
): Promise<E2BCachePurgeResult> {
  const store = getKeyValueStore();
  if (!store) return { deleted: 0, failed: 0, reachable: false };
  const agent = encodeKeyPart(agentId);
  if (GLOB_METACHARACTERS.test(agent)) {
    logger.error({ agentId }, '[e2b] refusing to purge agent homes: the id would widen the match');
    return { deleted: 0, failed: 1, reachable: true };
  }
  const match = `e2b:session:v3:*:*:agent_home:${agent}`;
  let deleted = 0;
  let cursor = SCAN_START_CURSOR;
  try {
    do {
      const page = await store.scan(cursor, { match, count: SCAN_PAGE });
      cursor = page.cursor;
      if (page.keys.length > 0) {
        await store.delete(...page.keys);
        deleted += page.keys.length;
      }
    } while (cursor !== SCAN_START_CURSOR);
  } catch (err) {
    logger.error({ err, agentId }, '[e2b] agent home mappings could not be purged');
    return { deleted, failed: 1, reachable: true };
  }
  return { deleted, failed: 0, reachable: true };
}

const SANDBOX_LOCK_TTL_MS = 30_000;
const SANDBOX_LOCK_WAIT_MS = 10_000;
const SANDBOX_LOCK_POLL_MS = 100;

function sandboxLockKey(tenantId: string, userId: string): string {
  return ['e2b:create-lock:v1', encodeKeyPart(tenantId), encodeKeyPart(userId)].join(':');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withUserSandboxLock<T>(
  scope: Pick<E2BSessionScope, 'tenantId' | 'userId'>,
  critical: () => Promise<T>,
): Promise<{ locked: boolean; result?: T }> {
  const store = getKeyValueStore();
  if (!store) return { locked: true, result: await critical() };

  const key = sandboxLockKey(scope.tenantId, scope.userId);
  const token = `${Date.now()}-${secureToken()}`;
  const deadline = Date.now() + SANDBOX_LOCK_WAIT_MS;

  let held = false;
  try {
    while (Date.now() < deadline) {
      const acquired = await store.set(key, token, {
        onlyIfAbsent: true,
        ttlMilliseconds: SANDBOX_LOCK_TTL_MS,
      });
      if (acquired) {
        held = true;
        break;
      }
      await sleep(SANDBOX_LOCK_POLL_MS);
    }
  } catch (err) {
    logger.warn({ err, userId: scope.userId }, '[e2b] sandbox lock unavailable; proceeding');
    return { locked: true, result: await critical() };
  }

  if (!held) {
    logger.warn(
      { userId: scope.userId },
      '[e2b] sandbox create lock not acquired within the wait budget',
    );
    return { locked: false };
  }

  try {
    return { locked: true, result: await critical() };
  } finally {
    try {
      const current = await store.get<string>(key);
      if (current === token) await store.delete(key);
    } catch (err) {
      logger.warn({ err, userId: scope.userId }, '[e2b] sandbox lock release failed');
    }
  }
}

import { beginPublicationCleanup } from '@features/sites/stores/published-sites-store';
import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { authService, AuthUser } from '@shared/services/authentication-manager';
import { logger } from '@shared/lib/logger';
import { useMediaStore } from './media-store';
import {
  clerkSessionCookieValue,
  clerkSessionSubject,
  hasClerkSessionCookie,
  subscribeToClerkSessionChange,
} from '@/lib/clerk-session';

interface PersistHandle {
  getOptions: () => { name?: string };
  clearStorage: () => void;
  rehydrate?: () => unknown;
}

interface ZustandStoreHandle {
  getState: () => unknown;
  persist?: PersistHandle;
}

function asZustandStore(value: unknown): ZustandStoreHandle | null {
  if (!value || (typeof value !== 'object' && typeof value !== 'function')) return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate['getState'] !== 'function') return null;
  return value as ZustandStoreHandle;
}

function hasPersistApi(handle: ZustandStoreHandle): boolean {
  const api = handle.persist;
  return (
    !!api &&
    typeof api === 'object' &&
    typeof api.getOptions === 'function' &&
    typeof api.clearStorage === 'function'
  );
}

function rehydratablePersist(handle: ZustandStoreHandle): PersistHandle | null {
  const api = handle.persist;
  return api && hasPersistApi(handle) && typeof api.rehydrate === 'function' ? api : null;
}

function invokeStateMethod(state: unknown, method: string): boolean {
  if (!state || typeof state !== 'object') return false;
  const fn = (state as Record<string, unknown>)[method];
  if (typeof fn !== 'function') return false;
  (fn as () => void)();
  return true;
}

const STORE_RESET_METHODS = ['resetOnLogout', 'reset', 'clearAll', 'clear'] as const;
/** Called after an in-memory reset when the shared storage already holds the next account's state. */
const STORE_RELOAD_METHODS = ['reloadFromStorage'] as const;
const MODULE_ACCOUNT_CLEANUP_METHODS = new Set([
  'invalidateModelFavouritesCache',
  'invalidateConnectorsCache',
  'invalidateConnectorCapabilityCatalog',
  'invalidatePreferencesSnapshot',
  'forgetPreferencesAccount',
  'resetMemoryCapabilityCache',
  'forgetSupportMessengerAccount',
]);

const MODULE_WORKSPACE_CLEANUP_METHODS = new Set([
  'invalidateConnectorsCache',
  'invalidateConnectorCapabilityCatalog',
]);

function resetStoreState(
  handle: ZustandStoreHandle,
  methods: readonly string[] = STORE_RESET_METHODS,
): void {
  const state = handle.getState();
  for (const method of methods) {
    if (invokeStateMethod(state, method)) return;
  }
}

const USER_SCOPED_STORE_MODULES: ReadonlyArray<{ label: string; load: () => Promise<unknown> }> = [
  { label: 'layout-store', load: () => import('./layout-store') },
  { label: 'web-chat-store', load: () => import('./web-chat-store') },
  { label: 'web-settings-store', load: () => import('./web-settings-store') },
  { label: 'media-store', load: () => import('./media-store') },
  { label: 'model-store', load: () => import('./model-store') },
  { label: 'thinking-store', load: () => import('./thinking-store') },
  { label: 'artifacts-store', load: () => import('@/features/chat/stores/artifacts-store') },
  { label: 'voice-input-store', load: () => import('@/features/chat/stores/voice-input-store') },
  {
    label: 'voice-session-store',
    load: () => import('@/features/chat/stores/voice-session-store'),
  },
  { label: 'style-store', load: () => import('@/features/chat/stores/style-store') },
  {
    label: 'tool-permissions-store',
    load: () => import('@/features/connectors/stores/tool-permissions-store'),
  },
  {
    label: 'model-favourites-cache',
    load: () => import('@/features/chat/lib/use-model-favourites'),
  },
  {
    label: 'connectors-cache',
    load: () => import('@/features/connectors/hooks/use-connectors'),
  },
  {
    label: 'connector-capabilities-cache',
    load: () => import('@/features/connectors/hooks/use-connector-capabilities'),
  },
  { label: 'unified-chat-stores', load: () => import('@agiworkforce/unified-chat') },
  {
    label: 'preferences-snapshot',
    load: () => import('@/app/settings/_lib/preferences-client'),
  },
  { label: 'memory-capability-cache', load: () => import('@/lib/runtime/memory-capability') },
  {
    label: 'unread-conversations-store',
    load: () => import('./unread-conversations-store'),
  },
  { label: 'cowork-folder-store', load: () => import('./cowork-folder-store') },
  {
    label: 'image-transcript-recovery-store',
    load: () => import('@/features/chat/stores/image-transcript-recovery-store'),
  },
  {
    label: 'support-messenger-store',
    load: () => import('@/features/support/lib/messenger-store'),
  },
];

const WORKSPACE_SCOPED_STORE_LABELS = new Set([
  'web-chat-store',
  'media-store',
  'artifacts-store',
  'connectors-cache',
  'connector-capabilities-cache',
  'unread-conversations-store',
]);

const WORKSPACE_SCOPED_STORE_MODULES = USER_SCOPED_STORE_MODULES.filter(({ label }) =>
  WORKSPACE_SCOPED_STORE_LABELS.has(label),
);

const WORKSPACE_RESET_METHODS = ['resetOnWorkspaceSwitch', ...STORE_RESET_METHODS] as const;

const WORKSPACE_STORAGE_KEY_PATTERNS: readonly RegExp[] = [
  /^agi-composer-draft:/,
  /^agi-chat-artifact-sync-cursor:/,
  /^agi\.composer-pending-draft$/,
  /^agi\.sidebar\.unreadConversationIds$/,
  /^agi\.workspace-policy\./,
  /^agi:mcp-context-pending$/,
  /^agi:steps-card:/,
];

const APP_STORAGE_KEY_PATTERNS: readonly RegExp[] = [
  /^agi[-_.]/i,
  /^agiworkforce[-_.]/i,
  /^agi:/i,
  /^chat-/i,
  /^tool-storage$/,
  /^agent-metrics-storage$/,
  /^__clerk_db_jwt$/,
  /^sb-[a-z0-9]+-auth-token$/i,
  /^auth_token$/,
  /^refresh_token$/,
];

// /cookies tells people a notice they dismissed stays dismissed after signing out.
const KEPT_ON_SIGN_OUT_KEY_PATTERNS: readonly RegExp[] = [/^agi\.notice\./];

function isClearedOnSignOut(key: string): boolean {
  if (KEPT_ON_SIGN_OUT_KEY_PATTERNS.some((pattern) => pattern.test(key))) return false;
  return APP_STORAGE_KEY_PATTERNS.some((pattern) => pattern.test(key));
}

function purgeAppOwnedStorage(area: Storage | undefined): number {
  if (!area) return 0;
  const doomed: string[] = [];
  try {
    for (let i = 0; i < area.length; i++) {
      const key = area.key(i);
      if (key && isClearedOnSignOut(key)) doomed.push(key);
    }
  } catch {
    return 0;
  }
  let removed = 0;
  for (const key of doomed) {
    try {
      area.removeItem(key);
      removed++;
    } catch {
      // Ignore per-key storage errors; keep purging the rest.
    }
  }
  return removed;
}

function purgeStorageKeys(area: Storage | undefined, patterns: readonly RegExp[]): number {
  if (!area) return 0;
  const doomed: string[] = [];
  try {
    for (let index = 0; index < area.length; index += 1) {
      const key = area.key(index);
      if (key && patterns.some((pattern) => pattern.test(key))) doomed.push(key);
    }
  } catch {
    return 0;
  }
  let removed = 0;
  for (const key of doomed) {
    try {
      area.removeItem(key);
      removed += 1;
    } catch {
      // Keep clearing the remaining workspace-bound keys.
    }
  }
  return removed;
}

/**
 * Central cleanup on sign-out. Resets every user-scoped store's in-memory
 * state AND clears its persisted payload, then sweeps any remaining app-owned
 * storage keys. Exported so BOTH sign-out paths (`useAuthStore.logout()` and
 * `useBillingStore.signOut()`) run the exact same cleanup.
 *
 * Every step is independent and runs through `Promise.allSettled`: this
 * function's whole purpose is preventing cross-user data leaks, so one module
 * failing to load (a stale chunk hash right after a deploy, a transient
 * network blip) must never skip the rest. A partial failure is strictly better
 * than an all-or-nothing one.
 *
 * `isCurrent` lets the caller that owns the sign-out stop it. A sign-out scoped
 * to one session must not go on clearing the stores a replacement session has
 * begun to fill. What a stop leaves behind is removed by the replacement
 * session's next resolution, whatever its outcome (`takeUnfinishedCleanup`);
 * one for the same account has nothing of the old session to remove. Left out,
 * the cleanup runs to the end, as for every unscoped sign-out.
 */
export async function cleanupAllStores(options: { isCurrent?: () => boolean } = {}): Promise<void> {
  const isCurrent = options.isCurrent ?? (() => true);
  // This fences publication work across common cleanup, not cookie/session identity.
  const finishPublicationCleanup = beginPublicationCleanup();
  try {
    const results = await Promise.allSettled(
      USER_SCOPED_STORE_MODULES.map(async ({ label, load }) => {
        try {
          const mod = await load();
          if (!isCurrent() || !mod || typeof mod !== 'object') return;
          for (const exported of Object.values(mod as Record<string, unknown>)) {
            if (!isCurrent()) return;
            const handle = asZustandStore(exported);
            if (!handle) continue;
            resetStoreState(handle);
            if (hasPersistApi(handle)) handle.persist?.clearStorage();
          }
          for (const [exportName, exported] of Object.entries(mod as Record<string, unknown>)) {
            if (!isCurrent()) return;
            if (MODULE_ACCOUNT_CLEANUP_METHODS.has(exportName) && typeof exported === 'function') {
              (exported as () => void)();
            }
          }
        } catch (error) {
          logger.error(`Error cleaning up ${label} on logout:`, error);
          throw error;
        }
      }),
    );
    const failedCount = results.filter((result) => result.status === 'rejected').length;

    if (typeof window !== 'undefined' && isCurrent()) {
      purgeAppOwnedStorage(window.localStorage);
      purgeAppOwnedStorage(window.sessionStorage);
    }

    if (!isCurrent()) {
      logger.auth('Store cleanup on logout stopped: a replacement session took over');
    } else if (failedCount === 0) {
      logger.auth('All stores cleaned up on logout');
    } else {
      logger.auth(
        `Store cleanup on logout completed with ${failedCount} of ${USER_SCOPED_STORE_MODULES.length} module(s) failing; see preceding errors`,
      );
    }
  } finally {
    finishPublicationCleanup();
  }
}

type SavedEntries = ReadonlyMap<string, string>;

function readSavedEntries(): SavedEntries {
  const entries = new Map<string, string>();
  try {
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      const value = key === null ? null : window.localStorage.getItem(key);
      if (key !== null && value !== null) entries.set(key, value);
    }
  } catch {
    logger.debug('Could not read the saved entries before an account change');
  }
  return entries;
}

/**
 * Persist writes on every set, so the entry saved before this tab acted is put
 * back after the reset and read in again. Every account store persists to
 * localStorage under its own name; one that persists elsewhere breaks this.
 */
async function resetKeepingStoredState(
  handle: ZustandStoreHandle,
  api: PersistHandle,
  saved: SavedEntries,
): Promise<void> {
  const { name } = api.getOptions();
  resetStoreState(handle);
  if (!name) return;
  const entry = saved.get(name);
  try {
    if (entry === undefined) window.localStorage.removeItem(name);
    else window.localStorage.setItem(name, entry);
  } catch {
    logger.debug(`Could not put back the saved entry of ${name}`);
  }
  await api.rehydrate?.();
}

/**
 * The account change when another tab has already moved the shared storage on:
 * this tab's memory goes, and what the next account saved from that tab stays.
 */
async function resetAccountStoresInMemory(saved: SavedEntries): Promise<void> {
  const finishPublicationCleanup = beginPublicationCleanup();
  try {
    await resetAccountStoreModulesInMemory(saved);
  } finally {
    finishPublicationCleanup();
  }
}

async function resetAccountStoreModulesInMemory(saved: SavedEntries): Promise<void> {
  if (typeof window !== 'undefined') purgeAppOwnedStorage(window.sessionStorage);
  await Promise.allSettled(
    USER_SCOPED_STORE_MODULES.map(async ({ label, load }) => {
      try {
        const mod = await load();
        if (!mod || typeof mod !== 'object') return;
        for (const exported of Object.values(mod as Record<string, unknown>)) {
          const handle = asZustandStore(exported);
          if (!handle) continue;
          const api = rehydratablePersist(handle);
          if (api) {
            await resetKeepingStoredState(handle, api, saved);
          } else {
            resetStoreState(handle);
            resetStoreState(handle, STORE_RELOAD_METHODS);
          }
        }
        for (const [exportName, exported] of Object.entries(mod as Record<string, unknown>)) {
          if (MODULE_ACCOUNT_CLEANUP_METHODS.has(exportName) && typeof exported === 'function') {
            (exported as () => void)();
          }
        }
      } catch (error) {
        logger.error(`Error resetting ${label} on account change:`, error);
      }
    }),
  );
}

const CACHE_SCOPE_STORAGE_KEY = 'agi.cache-scope';
const ANONYMOUS_ACCOUNT_SEGMENT = 'anonymous';
const PERSONAL_WORKSPACE_SEGMENT = 'personal';

/**
 * Stopped before the caches are dropped: a stream, a listening microphone or a
 * running tool belongs to the workspace it started in and must not deliver into
 * the next one.
 */
const IN_FLIGHT_CANCEL_METHODS = [
  'stopStreaming',
  'cancelListening',
  'cancelActiveOperations',
] as const;

export interface CacheScopeSelector {
  accountId: string | null;
  /** Omitted keeps the recorded workspace; null is the personal workspace. */
  workspaceId?: string | null;
}

function cacheScopeSegments(id: string | null): { account: string; workspace: string } {
  const [account, workspace] = (id ?? '').split('/');
  return {
    account: account || ANONYMOUS_ACCOUNT_SEGMENT,
    workspace: workspace || PERSONAL_WORKSPACE_SEGMENT,
  };
}

function readRecordedCacheScope(): string | null {
  try {
    return window.localStorage.getItem(CACHE_SCOPE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function recordCacheScope(id: string): void {
  try {
    window.localStorage.setItem(CACHE_SCOPE_STORAGE_KEY, id);
  } catch {
    logger.debug('Could not record the active cache scope');
  }
}

function forgetCacheScope(): void {
  try {
    window.localStorage.removeItem(CACHE_SCOPE_STORAGE_KEY);
  } catch {
    logger.debug('Could not forget the active cache scope');
  }
}

/**
 * First on an account change: a mutation of the previous account sends no new
 * attempt, and its option callbacks are skipped.
 */
async function retireAccountMutationsNow(): Promise<void> {
  try {
    const { retireAccountMutations } = await import('./query-client');
    retireAccountMutations();
  } catch (error) {
    logger.error('Error retiring mutations on account change:', error);
  }
}

/** Server data fetched for one account is not shown to the next: active queries go back to loading. */
async function resetQueryCache(): Promise<void> {
  try {
    const { queryClient } = await import('./query-client');
    await queryClient.cancelQueries();
    void queryClient.resetQueries().catch(() => undefined);
  } catch (error) {
    logger.error('Error resetting the query cache on account change:', error);
  }
}

async function cancelWorkspaceBoundOperations(isCurrent: () => boolean): Promise<void> {
  await Promise.allSettled(
    USER_SCOPED_STORE_MODULES.map(async ({ label, load }) => {
      try {
        const mod = await load();
        if (!isCurrent() || !mod || typeof mod !== 'object') return;
        for (const exported of Object.values(mod as Record<string, unknown>)) {
          if (!isCurrent()) return;
          const handle = asZustandStore(exported);
          if (!handle) continue;
          const state = handle.getState();
          for (const method of IN_FLIGHT_CANCEL_METHODS) {
            if (!isCurrent()) return;
            invokeStateMethod(state, method);
          }
        }
      } catch (error) {
        logger.error(`Error cancelling in-flight work in ${label}:`, error);
      }
    }),
  );
}

async function cleanupWorkspaceStores(isCurrent: () => boolean): Promise<void> {
  await Promise.allSettled(
    WORKSPACE_SCOPED_STORE_MODULES.map(async ({ label, load }) => {
      try {
        const mod = await load();
        if (!isCurrent() || !mod || typeof mod !== 'object') return;
        for (const exported of Object.values(mod as Record<string, unknown>)) {
          if (!isCurrent()) return;
          const handle = asZustandStore(exported);
          if (handle) resetStoreState(handle, WORKSPACE_RESET_METHODS);
        }
        for (const [exportName, exported] of Object.entries(mod as Record<string, unknown>)) {
          if (!isCurrent()) return;
          if (MODULE_WORKSPACE_CLEANUP_METHODS.has(exportName) && typeof exported === 'function') {
            (exported as () => void)();
          }
        }
      } catch (error) {
        logger.error(`Error cleaning up ${label} on workspace switch:`, error);
      }
    }),
  );
  if (!isCurrent()) return;
  purgeStorageKeys(window.localStorage, WORKSPACE_STORAGE_KEY_PATTERNS);
  purgeStorageKeys(window.sessionStorage, WORKSPACE_STORAGE_KEY_PATTERNS);
}

/**
 * Binds the local caches to one account and workspace. A change of either stops
 * the work the previous scope started and drops its cached content before the
 * new scope can read it. Returns true when a change was acted on.
 */
export async function applyCacheScope(
  scope: CacheScopeSelector,
  ownerIsCurrent?: () => boolean,
): Promise<boolean> {
  const isCurrent = ownerIsCurrent ?? (() => true);
  if (typeof window === 'undefined' || !isCurrent()) return false;

  const recorded = readRecordedCacheScope();
  const previous = cacheScopeSegments(recorded);
  const next = {
    account: scope.accountId?.trim() || ANONYMOUS_ACCOUNT_SEGMENT,
    workspace:
      scope.workspaceId === undefined
        ? previous.workspace
        : scope.workspaceId?.trim() || PERSONAL_WORKSPACE_SEGMENT,
  };
  const nextId = `${next.account}/${next.workspace}`;

  if (recorded === nextId) return false;
  // First observation is not a switch: adopting it must not wipe the state of
  // the account already signed in when this shipped.
  if (recorded === null) {
    recordCacheScope(nextId);
    return false;
  }

  if (ownerIsCurrent && previous.account !== next.account) {
    throw new Error('Account cache scope is still resolving. Reload the page.');
  }
  if (previous.account !== next.account) await retireAccountMutationsNow();
  await cancelWorkspaceBoundOperations(isCurrent);
  if (!isCurrent()) return false;
  if (previous.account === next.account) {
    await cleanupWorkspaceStores(isCurrent);
  } else {
    await cleanupAllStores();
    await resetQueryCache();
  }
  if (!isCurrent()) return false;
  recordCacheScope(nextId);
  logger.auth(`Cache scope changed from ${recorded} to ${nextId}; local caches dropped`);
  return true;
}

export interface AuthState {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  initialized: boolean;
  logout: (scope?: { sessionId: string }) => Promise<void>;
  fetchUser: () => Promise<void>;
  initialize: () => Promise<void>;
  resyncSession: () => Promise<void>;
  updateUser: (user: AuthUser) => void;
  reset: () => void;
}

const enableDevtools = process.env.NODE_ENV !== 'production';

let _initializingPromise: Promise<void> | null = null;

let _resolvedFromSessionToken: string | null = null;
let _sessionSettled = false;
let _lastResolveAttemptAt = 0;

const SESSION_RETRY_COOLDOWN_MS = 10_000;
const SESSION_RESOLVE_TIMEOUT_MS = 5000;

/**
 * A scoped sign-out that a replacement session took over before its cleanup
 * ended. The data of `accountId` (null when unknown) may still sit in the stores
 * and in persisted storage, so the next session resolution settles it even when
 * that resolution fails or times out: `applyCacheScope` alone is skipped then.
 */
let _unfinishedCleanup: { accountId: string | null } | null = null;

function markUnfinishedCleanup(accountId: string | null): void {
  _unfinishedCleanup = { accountId: _unfinishedCleanup ? null : accountId };
}

/** True when the resolution of `resolvedAccountId` must drop the old account's leftovers. */
function takeUnfinishedCleanup(resolvedAccountId: string | null): boolean {
  const pending = _unfinishedCleanup;
  _unfinishedCleanup = null;
  if (!pending) return false;
  return pending.accountId === null || pending.accountId !== resolvedAccountId;
}

/**
 * Moves on whenever the account changes (a sign-out, a reset, or the session
 * naming another account). A resolution keeps the epoch it started under and
 * writes nothing once the epoch has moved, so a late answer for one account
 * never lands on the next.
 */
let _accountEpoch = 0;
let _seenSubject: string | null = null;
/** The previous account's caches being dropped; the next resolution reads nothing before they are. */
let _leavingPreviousAccount: { epoch: number; done: Promise<void> } | null = null;

/**
 * The shared storage is wiped only by the first tab to see the change, the one
 * that still finds the leaving account recorded. A tab that sees it later would
 * otherwise delete what the next account has saved from the first one since.
 */
async function dropPreviousAccountCaches(leavingAccountId: string | null): Promise<void> {
  const recorded = readRecordedCacheScope();
  const storageHoldsLeavingAccount =
    leavingAccountId !== null &&
    recorded !== null &&
    cacheScopeSegments(recorded).account === leavingAccountId;
  // Read before the first await: the cancel step below writes this tab's state.
  const saved = readSavedEntries();
  await retireAccountMutationsNow();
  await cancelWorkspaceBoundOperations(() => true);
  if (storageHoldsLeavingAccount) {
    await cleanupAllStores();
    // The next resolution adopts its account as a first observation instead of
    // treating it as a change and dropping what that account has loaded since.
    forgetCacheScope();
  } else {
    // Whose the shared storage is, when this tab cannot tell, is settled by
    // `applyCacheScope` once the next account resolves.
    await resetAccountStoresInMemory(saved);
  }
  _unfinishedCleanup = null;
  await resetQueryCache();
}

/**
 * True when the session now names a different account than the one last seen.
 * The previous account's resolution state goes at once, and its caches are
 * dropped before the next resolution may read anything.
 */
function adoptSessionSubject(): boolean {
  const subject = clerkSessionSubject();
  if (subject === null || subject === _seenSubject) return false;
  const previous = _seenSubject;
  _seenSubject = subject;
  if (previous === null) return false;
  const leavingAccountId = useAuthStore.getState().user?.id ?? null;
  _accountEpoch += 1;
  _initializingPromise = null;
  clearSessionResolution();
  const done = dropPreviousAccountCaches(leavingAccountId).catch((error: unknown) => {
    logger.error('Error dropping the previous account caches:', error);
  });
  _leavingPreviousAccount = { epoch: _accountEpoch, done };
  return true;
}

/** Resolves the session for `epoch`, or null when the account changed before it could. */
async function resolveSessionForEpoch(epoch: number): Promise<SessionResolution | null> {
  const leaving = _leavingPreviousAccount;
  if (leaving?.epoch === epoch) await leaving.done;
  if (epoch !== _accountEpoch) return null;
  const resolution = await resolveSession();
  return epoch === _accountEpoch ? resolution : null;
}

function retireAccountEpoch(): void {
  _accountEpoch += 1;
  _initializingPromise = null;
  _leavingPreviousAccount = null;
}

/** The boot state, which every consumer already treats as loading rather than signed out. */
const SWITCHING_ACCOUNT_STATE = {
  user: null,
  isAuthenticated: false,
  isLoading: true,
  initialized: false,
} as const;

function clearSessionResolution(): void {
  _resolvedFromSessionToken = null;
  _sessionSettled = false;
  _lastResolveAttemptAt = 0;
}

function clearStaleAuthStorage(): void {
  try {
    localStorage.removeItem('__clerk_db_jwt');
  } catch (_e) {
    logger.debug('Could not clear localStorage');
  }
}

interface SessionResolution {
  user: AuthUser | null;
  error: string | null;
  settled: boolean;
}

async function resolveSession(): Promise<SessionResolution> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<SessionResolution>((resolve) => {
    timer = setTimeout(
      () => resolve({ user: null, error: 'Auth initialization timeout', settled: false }),
      SESSION_RESOLVE_TIMEOUT_MS,
    );
  });

  try {
    return await Promise.race([
      authService.getCurrentUser().then((result): SessionResolution => {
        if (!result) {
          return { user: null, error: 'Empty auth response', settled: false };
        }
        return { user: result.user, error: result.error, settled: !result.transient };
      }),
      timeoutPromise,
    ]);
  } catch (error) {
    logger.error('Session resolution error:', error);
    return {
      user: null,
      error: error instanceof Error ? error.message : String(error),
      settled: false,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const useAuthStore = create<AuthState>()(
  devtools(
    immer((set, get) => ({
      user: null,
      isLoading: true,
      isAuthenticated: false,
      initialized: false,

      initialize: async () => {
        await get().resyncSession();
      },

      resyncSession: async () => {
        if (typeof window === 'undefined') return;

        if (adoptSessionSubject()) set(SWITCHING_ACCOUNT_STATE);
        const token = clerkSessionCookieValue();

        if (get().initialized && _sessionSettled && _resolvedFromSessionToken === token) return;

        if (!hasClerkSessionCookie()) {
          // The session ended outside this store (another tab, expiry): a
          // lookup still in flight for it must not sign it back in.
          clearSessionResolution();
          retireAccountEpoch();
          if (get().user) void retireAccountMutationsNow();
          _lastResolveAttemptAt = Date.now();
          _resolvedFromSessionToken = token;
          _sessionSettled = true;
          if (takeUnfinishedCleanup(null)) await cleanupAllStores();
          useMediaStore.getState().reset();
          set({ user: null, isAuthenticated: false, isLoading: false, initialized: true });
          return;
        }

        if (
          !_sessionSettled &&
          _lastResolveAttemptAt !== 0 &&
          Date.now() - _lastResolveAttemptAt < SESSION_RETRY_COOLDOWN_MS
        ) {
          return;
        }

        if (_initializingPromise) return _initializingPromise;

        _lastResolveAttemptAt = Date.now();

        const epoch = _accountEpoch;
        const resolution: Promise<void> = (async () => {
          logger.auth('Resolving auth state...');
          set({ isLoading: true });

          const resolved = await resolveSessionForEpoch(epoch);
          if (!resolved) return;
          if (adoptSessionSubject()) {
            set(SWITCHING_ACCOUNT_STATE);
            void get().resyncSession();
            return;
          }
          const { user, error, settled } = resolved;

          if (error) {
            logger.debug('No existing session:', error);
            // The replacement session is unknown, so the old account's leftovers
            // and its user go even when this attempt could not settle.
            const droppedLeftovers = takeUnfinishedCleanup(null);
            if (droppedLeftovers) await cleanupAllStores();
            if (epoch !== _accountEpoch) return;
            if (settled) {
              clearStaleAuthStorage();
              set({ user: null, isAuthenticated: false, isLoading: false, initialized: true });
            } else if (droppedLeftovers) {
              set({ user: null, isAuthenticated: false, isLoading: false, initialized: true });
            } else {
              set((state) => ({ ...state, isLoading: false, initialized: true }));
            }
          } else {
            logger.auth('Restored user session:', user?.email);
            const shownUserId = get().user?.id;
            if (shownUserId !== undefined && shownUserId !== user?.id) {
              set(SWITCHING_ACCOUNT_STATE);
            }
            if (takeUnfinishedCleanup(user?.id ?? null)) await cleanupAllStores();
            if (epoch !== _accountEpoch) return;
            await applyCacheScope({ accountId: user?.id ?? null });
            if (epoch !== _accountEpoch) return;
            set({ user, isAuthenticated: !!user, isLoading: false, initialized: true });
          }

          _sessionSettled = settled;
          _resolvedFromSessionToken = settled ? token : null;
        })().finally(() => {
          if (_initializingPromise === resolution) _initializingPromise = null;
        });
        _initializingPromise = resolution;
        return resolution;
      },

      logout: async (scope) => {
        const superseded = () =>
          scope !== undefined && authService.isSessionSuperseded(scope.sessionId);
        if (superseded()) return;
        const previousAccountId = get().user?.id ?? null;
        // A replacement session leaves this account's data to its own resolution.
        const abandon = () => {
          markUnfinishedCleanup(previousAccountId);
          set({ isLoading: false });
        };
        set({ isLoading: true });

        // Before the session goes: the push subscription is bound to this
        // browser, not to the tab, so leaving it registered keeps delivering the
        // signed-out account's notifications to whoever uses this machine next.
        // The DELETE needs the session cookie, so it has to run first.
        try {
          const { disableWebPush } = await import('@/features/notifications/lib/web-push-client');
          if (superseded()) {
            abandon();
            return;
          }
          await disableWebPush();
        } catch (err) {
          console.warn('[Auth] Web Push revocation failed, proceeding with cleanup:', err);
        }

        if (superseded()) {
          abandon();
          return;
        }

        try {
          const result = await (scope
            ? authService.logout({ sessionId: scope.sessionId })
            : authService.logout());
          if (result?.error) {
            console.warn('[Auth] Clerk sign-out failed, proceeding with cleanup:', result.error);
          }
        } catch (err) {
          console.warn('[Auth] authService.logout() failed, proceeding with cleanup:', err);
        }

        if (superseded()) {
          abandon();
          return;
        }

        await retireAccountMutationsNow();
        await cleanupAllStores(scope ? { isCurrent: () => !superseded() } : {});

        if (superseded()) {
          abandon();
          return;
        }

        _unfinishedCleanup = null;
        clearSessionResolution();
        retireAccountEpoch();

        set({
          user: null,
          isAuthenticated: false,
          isLoading: false,
          initialized: false,
        });

        logger.auth('User logged out, all stores reset');
      },

      fetchUser: async () => {
        if (adoptSessionSubject()) set(SWITCHING_ACCOUNT_STATE);
        const epoch = _accountEpoch;
        set({ isLoading: true });
        const token = clerkSessionCookieValue();
        _lastResolveAttemptAt = Date.now();
        const resolved = await resolveSessionForEpoch(epoch);
        if (!resolved) return;
        if (adoptSessionSubject()) {
          set(SWITCHING_ACCOUNT_STATE);
          void get().resyncSession();
          return;
        }
        const { user, error, settled } = resolved;
        if (error) {
          // A failed refetch (a rate limit, a dropped connection) is not proof
          // the session ended: only replace a previously resolved user with
          // null when this attempt actually settled one way or the other, or
          // when that user belongs to a sign-out a replacement session cut short.
          const droppedLeftovers = takeUnfinishedCleanup(null);
          if (droppedLeftovers) await cleanupAllStores();
          if (epoch !== _accountEpoch) return;
          set((state) => ({
            user: settled || droppedLeftovers ? null : state.user,
            isAuthenticated: settled || droppedLeftovers ? false : state.isAuthenticated,
            isLoading: false,
            initialized: true,
          }));
        } else {
          const shownUserId = get().user?.id;
          if (shownUserId !== undefined && shownUserId !== user?.id) {
            set(SWITCHING_ACCOUNT_STATE);
          }
          if (takeUnfinishedCleanup(user?.id ?? null)) await cleanupAllStores();
          if (epoch !== _accountEpoch) return;
          await applyCacheScope({ accountId: user?.id ?? null });
          if (epoch !== _accountEpoch) return;
          set({ user, isAuthenticated: !!user, isLoading: false, initialized: true });
        }
        _sessionSettled = settled;
        _resolvedFromSessionToken = settled ? token : null;
      },

      updateUser: (user: AuthUser) => {
        set({ user, isAuthenticated: !!user });
      },

      reset: () => {
        clearSessionResolution();
        retireAccountEpoch();
        set({
          user: null,
          isAuthenticated: false,
          isLoading: false,
          initialized: false,
        });
      },
    })),
    { name: 'AuthStore', enabled: enableDevtools },
  ),
);

if (typeof window !== 'undefined') {
  _seenSubject = clerkSessionSubject();
  void useAuthStore.getState().initialize();
  subscribeToClerkSessionChange(() => {
    void useAuthStore.getState().resyncSession();
  });
}

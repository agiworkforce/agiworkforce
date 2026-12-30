import { beginPublicationCleanup } from '@features/sites/stores/published-sites-store';
import { supportEntriesOfHolder } from '@features/support/lib/messenger-store';
import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { authService, AuthUser, type AuthResponse } from '@shared/services/authentication-manager';
import { logger } from '@shared/lib/logger';
import {
  isBrowserOffline,
  putNotificationsBack,
  SessionNotEndedError,
  stopWaitingForLateAnswer,
} from '@/lib/identity/end-session';
import { useMediaStore } from './media-store';
import {
  DRAFT_DOCUMENT_OWNER_KEY,
  notePageAccount,
  notePageLoggedOut,
  pageAuthorId,
} from './page-account';
import {
  noteSessionEndExplained,
  noteSessionEnd,
  noteSessionEndedWhileShown,
  noteSessionLifetime,
  takeSessionEndedWhileShown,
} from './session-note';
import {
  noteLoggedOut,
  noteLogOutBegins,
  noteLogOutGivenUp,
  noteSessionFoundOver,
  personIsLoggingOut,
} from './session-over';
import type { UnconfirmedSession } from './session-standing';
import {
  ANONYMOUS_ACCOUNT_SEGMENT,
  CACHE_SCOPE_STORAGE_KEY,
  KEPT_UNSENT_WORK_KEY,
  LOGGING_OUT_KEY,
  accountOfEntry,
  expireKeptUnsentWork,
  isBeingLoggedOut,
  keepUnsentWork,
  keepsUnsentWorkOf,
  noteLoggingOut,
  recordedAccountId,
  settleKeptUnsentWork,
} from './kept-unsent-work';
import {
  clerkSessionCookieValue,
  clerkSessionEnded,
  clerkSessionId,
  clerkSessionSubject,
  hasClerkSessionCookie,
  subscribeToClerkSessionChange,
} from '@/lib/clerk-session';

interface PersistHandle {
  getOptions: () => { name?: string; partialize?: (state: unknown) => unknown; version?: number };
  clearStorage: () => void;
  rehydrate?: () => unknown;
}

interface ZustandStoreHandle {
  getState: () => unknown;
  getInitialState?: () => unknown;
  setState?: (state: unknown, replace?: boolean) => unknown;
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
  'forgetManagedUsageAccount',
  'forgetFreeModelPromotionAccount',
  'invalidateChatTabs',
  'clearCsrfToken',
]);

/**
 * Called after the account cleanup's storage step. A module that reads its
 * saved entry lazily would cache the leaving account's entry again if a read
 * landed between the forget and the purge.
 */
const MODULE_ACCOUNT_STORAGE_CLEARED_METHODS = new Set(['forgetLastPickedModelAccount']);

function collectStorageClearedMethods(mod: Record<string, unknown>, into: Array<() => void>): void {
  for (const [exportName, exported] of Object.entries(mod)) {
    if (MODULE_ACCOUNT_STORAGE_CLEARED_METHODS.has(exportName) && typeof exported === 'function') {
      into.push(exported as () => void);
    }
  }
}

/** Called once the next account has resolved after the account cleanups above ran. */
const MODULE_ACCOUNT_RESOLVED_METHODS = new Set(['readManagedUsageForAccount']);

const MODULE_WORKSPACE_CLEANUP_METHODS = new Set([
  'invalidateConnectorsCache',
  'invalidateConnectorCapabilityCatalog',
  'invalidateChatTabs',
]);

/**
 * Persisted stores the generic reset leaves alone. The chat UI store holds this
 * device's sidebar, theme and panel width, not an account's, and setting it back
 * rewrites the desktop shell's saved layout.
 */
const NO_GENERIC_RESET_STORES: ReadonlySet<string> = new Set(['chat-ui-store']);

function resetStoreState(
  handle: ZustandStoreHandle,
  methods: readonly string[] = STORE_RESET_METHODS,
): void {
  const state = handle.getState();
  for (const method of methods) {
    if (invokeStateMethod(state, method)) return;
  }
  // A persisted account store without a reset method would keep the leaving
  // account in memory after its saved entry is gone: it goes back to its start.
  if (
    methods === STORE_RESET_METHODS &&
    hasPersistApi(handle) &&
    !NO_GENERIC_RESET_STORES.has(handle.persist?.getOptions().name ?? '') &&
    typeof handle.getInitialState === 'function' &&
    typeof handle.setState === 'function'
  ) {
    handle.setState(handle.getInitialState(), true);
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
  {
    label: 'agent-roster-store',
    load: () => import('@/features/agents/stores/agent-roster-store'),
  },
  {
    label: 'side-panel-store',
    load: () => import('@/features/chat/components/side-panel/side-panel-store'),
  },
  {
    label: 'research-panel-store',
    load: () => import('@/features/chat/stores/research-panel-store'),
  },
  {
    label: 'managed-usage-summary',
    load: () => import('@/lib/hooks/useManagedUsageSummary'),
  },
  {
    label: 'free-model-promotion',
    load: () => import('@/features/chat/hooks/use-free-model-promotion'),
  },
  { label: 'free-trial-store', load: () => import('@/features/chat/stores/freeTrialStore') },
  {
    label: 'reported-responses-store',
    load: () => import('@/features/chat/stores/reported-responses-store'),
  },
  { label: 'last-picked-model', load: () => import('@/features/chat/lib/last-picked-model') },
  { label: 'csrf-token', load: () => import('@/lib/client/csrf') },
  { label: 'chat-tab-strip', load: () => import('@/features/desktop-host/lib/chat-tab-strip') },
];

const WORKSPACE_SCOPED_STORE_LABELS = new Set([
  'web-chat-store',
  'media-store',
  'artifacts-store',
  'side-panel-store',
  'connectors-cache',
  'connector-capabilities-cache',
  'unread-conversations-store',
  'chat-tab-strip',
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

function purgeAppOwnedStorage(
  area: Storage | undefined,
  ...spared: readonly (string | null)[]
): number {
  if (!area) return 0;
  const doomed: string[] = [];
  try {
    for (let i = 0; i < area.length; i++) {
      const key = area.key(i);
      if (key && !spared.includes(key) && isClearedOnSignOut(key)) doomed.push(key);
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

/** A cleanup can come long after its account left: what the next one wrote to support since stays. */
function purgeSessionEntries(spared: string | null): number {
  return purgeAppOwnedStorage(window.sessionStorage, spared, ...supportEntriesOfHolder());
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

const PAGE_PART_LIMIT_MS = 5_000;

/** A part of the page that has not arrived by now holds nothing, and may never arrive. */
async function withinLoadLimit<T>(load: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('This part of the page did not load in time.')),
      PAGE_PART_LIMIT_MS,
    );
  });
  try {
    return await Promise.race([load, late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Central cleanup on sign-out. Resets every user-scoped store's in-memory
 * state AND clears its persisted payload, then sweeps any remaining app-owned
 * storage keys. `useAuthStore.logout()` and an account change both run it.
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
 *
 * `sparesUnsentWorkOf` names the account whose session ended by itself, or who
 * is signing in: the one entry with its unsent work stays. Everything else, and
 * the entry in every other cleanup, goes.
 */
export async function cleanupAllStores(
  options: { isCurrent?: () => boolean; sparesUnsentWorkOf?: string | null } = {},
): Promise<void> {
  const isCurrent = options.isCurrent ?? (() => true);
  _moduleCachesForgotten = true;
  // This fences publication work across common cleanup, not cookie/session identity.
  const finishPublicationCleanup = beginPublicationCleanup();
  const afterStorage: Array<() => void> = [];
  try {
    const results = await Promise.allSettled(
      USER_SCOPED_STORE_MODULES.map(async ({ label, load }) => {
        try {
          const mod = await withinLoadLimit(load());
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
          collectStorageClearedMethods(mod as Record<string, unknown>, afterStorage);
        } catch (error) {
          logger.error(`Error cleaning up ${label} on logout:`, error);
          throw error;
        }
      }),
    );
    const failedCount = results.filter((result) => result.status === 'rejected').length;

    if (typeof window !== 'undefined' && isCurrent()) {
      const spared = keepsUnsentWorkOf(options.sparesUnsentWorkOf ?? null)
        ? KEPT_UNSENT_WORK_KEY
        : null;
      purgeAppOwnedStorage(window.localStorage, spared);
      purgeSessionEntries(spared && DRAFT_DOCUMENT_OWNER_KEY);
      // What other tabs wrote before this purge is gone; nothing may put it back.
      forgetOtherTabWrites();
      for (const forget of afterStorage) forget();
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

/**
 * The value each app-owned key last got from another tab, as told by its
 * storage events. A tab gets no event for its own writes, so a key whose value
 * is not the one recorded here was last written by this tab.
 */
const otherTabWrites = new Map<string, string>();
/** When each of those writes arrived, in the order the storage events came. */
const otherTabWriteOrder = new Map<string, number>();
let otherTabWriteCount = 0;
/**
 * The account another tab last recorded in the cache scope, and when the scope
 * started naming it. A workspace change within that account keeps the time.
 */
let otherTabScopeAccount: { account: string | null; since: number } | null = null;

function forgetOtherTabWrites(): void {
  otherTabWrites.clear();
  otherTabWriteOrder.clear();
  otherTabScopeAccount = null;
}

function recordOtherTabWrite(event: StorageEvent): void {
  if (event.storageArea !== window.localStorage) return;
  if (event.key === null) {
    forgetOtherTabWrites();
    return;
  }
  // A tab loaded before SESSION_OVER_KEY existed tells of a log out only this way. Remove after
  // 2027-03-01: a session lives 30 days at most, so no such tab has one left to log out of by then.
  if (event.key === LOGGING_OUT_KEY && event.newValue !== null) {
    // Without a session: the cookies may already name the next one.
    if (!personIsLoggingOut()) noteLoggedOut(null);
    noteSessionEndExplained();
  }
  if (!isClearedOnSignOut(event.key)) return;
  otherTabWriteCount += 1;
  if (event.newValue === null) {
    otherTabWrites.delete(event.key);
    otherTabWriteOrder.delete(event.key);
  } else {
    otherTabWrites.set(event.key, event.newValue);
    otherTabWriteOrder.set(event.key, otherTabWriteCount);
  }
  if (event.key === CACHE_SCOPE_STORAGE_KEY) {
    const account = event.newValue === null ? null : cacheScopeSegments(event.newValue).account;
    if (otherTabScopeAccount?.account !== account) {
      otherTabScopeAccount = { account, since: otherTabWriteCount };
    }
    // Another tab found the session over and cleaned up. This one looks at once: the sign-in
    // screen can open here before the next look at the cookies, and then nothing stored says
    // any more that an account was shown.
    if (event.newValue === null && clerkSessionEnded())
      void useAuthStore.getState().resyncSession();
  }
}

function appOwnedLocalKeys(): string[] {
  const keys: string[] = [];
  try {
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key !== null && isClearedOnSignOut(key)) keys.push(key);
    }
  } catch {
    logger.debug('Could not list the saved entries before an account change');
  }
  return keys;
}

/**
 * The entry persist last wrote for this store from this tab: what the store
 * holds, in the form `createJSONStorage` writes it. No account store passes a
 * replacer; one that does is never recognized here, so its entry is not kept.
 */
function ownPersistedEntry(handle: ZustandStoreHandle, api: PersistHandle): string | null {
  try {
    const { partialize = (state: unknown) => state, version = 0 } = api.getOptions();
    return JSON.stringify({ state: partialize({ ...(handle.getState() as object) }), version });
  } catch {
    return null;
  }
}

type OwnEntries = ReadonlyMap<string, string>;

const NO_OWN_ENTRIES: OwnEntries = new Map();

/**
 * What each account store of this tab would write, read before this tab stops
 * its work. Another tab still on the leaving account may have put back this
 * tab's own entry, taking it for a visitor's: an entry equal to one of these
 * is this tab's, whichever tab wrote it last.
 */
async function readOwnStoreEntries(): Promise<OwnEntries> {
  const loaded = await Promise.allSettled(USER_SCOPED_STORE_MODULES.map(({ load }) => load()));
  const entries = new Map<string, string>();
  for (const result of loaded) {
    if (result.status !== 'fulfilled' || !result.value || typeof result.value !== 'object') {
      continue;
    }
    for (const exported of Object.values(result.value as Record<string, unknown>)) {
      const handle = asZustandStore(exported);
      const api = handle ? rehydratablePersist(handle) : null;
      const name = api?.getOptions().name;
      const own = handle && api ? ownPersistedEntry(handle, api) : null;
      if (name && own !== null) entries.set(name, own);
    }
  }
  return entries;
}

/** The latest entry another tab wrote under `name`, unless it is this tab's own. */
function otherTabEntry(name: string, ownEntries: OwnEntries, ownNow: string | null): string | null {
  const entry = otherTabWrites.get(name);
  if (entry === undefined || entry === ownNow || entry === ownEntries.get(name)) return null;
  return entry;
}

/**
 * Resets the store and puts back the latest entry another tab wrote for it, if
 * any: whatever else the shared storage holds under its name is this tab's own
 * state, written for the leaving account. Returns whether an entry was put back.
 */
function resetKeepingOtherTabEntry(
  handle: ZustandStoreHandle,
  api: PersistHandle,
  ownEntries: OwnEntries,
): boolean {
  const { name } = api.getOptions();
  const ownNow = ownPersistedEntry(handle, api);
  resetStoreState(handle);
  const entry = name ? otherTabEntry(name, ownEntries, ownNow) : null;
  if (!name || entry === null) return false;
  try {
    window.localStorage.setItem(name, entry);
    return true;
  } catch {
    logger.debug(`Could not put back the saved entry of ${name}`);
    return false;
  }
}

/**
 * Reads the store in from the entry another tab wrote after `since`, the
 * latest one, which may have come in after the reset.
 */
async function loadOtherTabEntry(
  api: PersistHandle,
  ownEntries: OwnEntries,
  since: number,
): Promise<void> {
  const { name } = api.getOptions();
  const entry = name ? otherTabEntry(name, ownEntries, null) : null;
  if (!name || entry === null || (otherTabWriteOrder.get(name) ?? 0) <= since) return;
  try {
    window.localStorage.setItem(name, entry);
  } catch {
    logger.debug(`Could not put back the saved entry of ${name}`);
    return;
  }
  await api.rehydrate?.();
}

/**
 * Leaves in the shared storage only what other tabs wrote and this tab has not
 * written over: anything else holds the leaving account's state.
 */
function keepOnlyOtherTabEntries(leavingAccountId: string | null): void {
  for (const key of appOwnedLocalKeys()) {
    if (key === KEPT_UNSENT_WORK_KEY) continue;
    try {
      const value = window.localStorage.getItem(key);
      const owner = value === null ? null : accountOfEntry(key, value);
      // A tab that slept may not have been told of the write, but the entry says whose it is.
      if (owner !== null && leavingAccountId !== null && owner !== leavingAccountId) continue;
      if (value === null || otherTabWrites.get(key) !== value) window.localStorage.removeItem(key);
    } catch {
      logger.debug(`Could not remove the saved entry of ${key}`);
    }
  }
}

/**
 * When another tab recorded an account other than the leaving one, or null
 * when the shared storage is not known to have moved on to one. What other
 * tabs wrote after that time is the next account's and is loaded; what they
 * wrote before may be a visitor's or the leaving account's and stays unloaded.
 * A tab still on the leaving account that writes after that time is not told
 * apart: it drops its own writes when it sees the change.
 */
function nextAccountRecordedSince(leavingAccountId: string | null): number | null {
  const scope = otherTabScopeAccount;
  if (
    leavingAccountId === null ||
    scope === null ||
    scope.account === null ||
    scope.account === leavingAccountId ||
    scope.account === ANONYMOUS_ACCOUNT_SEGMENT ||
    readRecordedCacheScope() !== otherTabWrites.get(CACHE_SCOPE_STORAGE_KEY)
  ) {
    return null;
  }
  return scope.since;
}

/** True when every saved entry outside the account stores came from another tab after `since`. */
function rawEntriesWrittenSince(since: number, storeNames: ReadonlySet<string>): boolean {
  return appOwnedLocalKeys().every(
    (key) =>
      key === CACHE_SCOPE_STORAGE_KEY ||
      storeNames.has(key) ||
      (otherTabWriteOrder.get(key) ?? 0) > since,
  );
}

/**
 * The account change when another tab has already moved the shared storage
 * on. This tab's memory goes back to defaults and the shared storage keeps
 * only what other tabs wrote, never what this tab wrote for the leaving
 * account. After a switch (`leavingAccountId` given), those entries are loaded
 * when they are the next account's (`otherTabsMovedStorageOnFrom`); after a
 * session end they never are.
 */
interface InMemoryReset {
  ownEntries: OwnEntries;
  leavingAccountId: string | null;
  loadNextAccount: boolean;
}

async function resetAccountStoresInMemory(reset: InMemoryReset): Promise<void> {
  const finishPublicationCleanup = beginPublicationCleanup();
  try {
    await resetAccountStoreModulesInMemory(reset);
  } finally {
    finishPublicationCleanup();
  }
}

async function resetAccountStoreModulesInMemory(reset: InMemoryReset): Promise<void> {
  _moduleCachesForgotten = true;
  if (typeof window !== 'undefined') {
    // What is typed on after a session ended names its account, and is found by this key.
    purgeSessionEntries(reset.loadNextAccount ? null : DRAFT_DOCUMENT_OWNER_KEY);
  }
  const storeLoads: Array<(since: number) => Promise<void>> = [];
  const rawLoads: Array<() => void> = [];
  const storeNames = new Set<string>();
  const afterStorage: Array<() => void> = [];
  await Promise.allSettled(
    USER_SCOPED_STORE_MODULES.map(async ({ label, load }) => {
      try {
        const mod = await load();
        if (!mod || typeof mod !== 'object') return;
        for (const exported of Object.values(mod as Record<string, unknown>)) {
          const handle = asZustandStore(exported);
          if (!handle) continue;
          const api = rehydratablePersist(handle);
          const name = api?.getOptions().name;
          if (api) {
            if (name) storeNames.add(name);
            if (resetKeepingOtherTabEntry(handle, api, reset.ownEntries)) {
              storeLoads.push((since) => loadOtherTabEntry(api, reset.ownEntries, since));
            }
          } else {
            resetStoreState(handle);
            rawLoads.push(() => resetStoreState(handle, STORE_RELOAD_METHODS));
          }
        }
        for (const [exportName, exported] of Object.entries(mod as Record<string, unknown>)) {
          if (MODULE_ACCOUNT_CLEANUP_METHODS.has(exportName) && typeof exported === 'function') {
            (exported as () => void)();
          }
        }
        collectStorageClearedMethods(mod as Record<string, unknown>, afterStorage);
      } catch (error) {
        logger.error(`Error resetting ${label} on account change:`, error);
      }
    }),
  );
  keepOnlyOtherTabEntries(reset.leavingAccountId ?? pageAuthorId());
  for (const forget of afterStorage) forget();
  const since = reset.loadNextAccount ? nextAccountRecordedSince(reset.leavingAccountId) : null;
  if (since === null) return;
  if (rawEntriesWrittenSince(since, storeNames)) for (const reload of rawLoads) reload();
  await Promise.allSettled(storeLoads.map((loadEntry) => loadEntry(since)));
}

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

function recordedScopeNamesAnAccount(recorded: string | null): boolean {
  return recorded !== null && cacheScopeSegments(recorded).account !== ANONYMOUS_ACCOUNT_SEGMENT;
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
    const { retireAccountMutations } = await withinLoadLimit(import('./query-client'));
    retireAccountMutations();
  } catch (error) {
    logger.error('Error retiring mutations on account change:', error);
  }
}

/**
 * Set when the cache was emptied with no account signed in. The next account
 * to resolve may be the same one, which is not a switch, so the queries
 * emptied for the sign-out are read again then.
 */
let _queriesForgotten = false;

/** Server data fetched for one account is not shown to the next: active queries go back to loading. */
async function resetQueryCache(): Promise<void> {
  _queriesForgotten = false;
  try {
    const { queryClient } = await import('./query-client');
    await queryClient.cancelQueries();
    void queryClient.resetQueries().catch(() => undefined);
  } catch (error) {
    logger.error('Error resetting the query cache on account change:', error);
  }
}

/** No account is signed in any more: the cache keeps nothing of the last one and asks for nothing. */
async function forgetQueryCache(): Promise<void> {
  try {
    const { forgetAccountQueries } = await withinLoadLimit(import('./query-client'));
    await forgetAccountQueries();
    _queriesForgotten = true;
  } catch (error) {
    logger.error('Error clearing the query cache on sign-out:', error);
  }
}

async function refetchForgottenQueries(): Promise<void> {
  if (!_queriesForgotten) return;
  _queriesForgotten = false;
  try {
    const { queryClient } = await import('./query-client');
    void queryClient.refetchQueries({ type: 'active' }).catch(() => undefined);
  } catch (error) {
    logger.error('Error reading the queries again after sign-in:', error);
  }
}

/**
 * Set when the module caches were forgotten. They start no read then, so no
 * read is made as a visitor; a mounted reader reads again once the next
 * account has resolved.
 */
let _moduleCachesForgotten = false;

async function rereadForgottenModuleCaches(): Promise<void> {
  if (!_moduleCachesForgotten) return;
  _moduleCachesForgotten = false;
  await Promise.allSettled(
    USER_SCOPED_STORE_MODULES.map(async ({ label, load }) => {
      try {
        const mod = await load();
        if (!mod || typeof mod !== 'object') return;
        for (const [exportName, exported] of Object.entries(mod as Record<string, unknown>)) {
          if (MODULE_ACCOUNT_RESOLVED_METHODS.has(exportName) && typeof exported === 'function') {
            (exported as () => void)();
          }
        }
      } catch (error) {
        logger.error(`Error reading ${label} again after sign-in:`, error);
      }
    }),
  );
}

/**
 * Every resolved account, a visitor's first sign-in included (no cleanup ran
 * then): a promotion reader that got no answer for this account reads again.
 */
async function readPromotionForResolvedAccount(): Promise<void> {
  try {
    const { readFreeModelPromotionForAccount } =
      await import('@/features/chat/hooks/use-free-model-promotion');
    readFreeModelPromotionForAccount();
  } catch (error) {
    logger.error('Error reading the free model promotion after sign-in:', error);
  }
}

/** The plan is read from the same answer: one that failed with it is asked for again. */
async function readBillingAgainAfterFailedCheck(): Promise<void> {
  try {
    const { useBillingStore } = await import('./web-auth-store');
    const { subscription, error, refreshUser } = useBillingStore.getState();
    if (subscription === null && error !== null) await refreshUser();
  } catch (error) {
    logger.error('Error reading the plan again after the session was confirmed:', error);
  }
}

/** Runs once an account has resolved and is shown. */
async function readAgainForResolvedAccount(): Promise<void> {
  await refetchForgottenQueries();
  await rereadForgottenModuleCaches();
  await readPromotionForResolvedAccount();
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
    await cleanupAllStores({ sparesUnsentWorkOf: next.account });
    await resetQueryCache();
  }
  if (!isCurrent()) return false;
  recordCacheScope(nextId);
  logger.auth(`Cache scope changed from ${recorded} to ${nextId}; local caches dropped`);
  return true;
}

export interface LogoutScope {
  sessionId?: string;
  endedByItself?: boolean;
  /** This product's server has ended the session already, so the account goes from here either way. */
  alreadyEnded?: boolean;
  /** Where the page goes; the home page when it is left out. */
  redirectUrl?: string;
  /** Runs once the session is over, before the page moves. */
  onEnded?: () => void;
}

export interface AuthState {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  /** True once the first lookup answered or gave up; who is signed in is `sessionStanding`. */
  initialized: boolean;
  /** Set while a session cookie is present and no lookup could say whose it is. */
  unconfirmedSession: UnconfirmedSession | null;
  /** `endedByItself` is the inactivity limit: nobody was there to be asked about unsent work. */
  /**
   * Rejects, with nothing changed, when the session is still alive: only a session that is over
   * takes what this browser holds of the account with it.
   */
  logout: (scope?: LogoutScope) => Promise<void>;
  fetchUser: () => Promise<void>;
  initialize: () => Promise<void>;
  resyncSession: () => Promise<void>;
  /** Asks again at once, for a person who pressed "Try again". */
  retrySession: () => Promise<void>;
  updateUser: (user: AuthUser) => void;
  reset: () => void;
}

/** The sign-in service moves the end while the session is used. */
const SESSION_END_NOTE_INTERVAL_MS = 15_000;

const enableDevtools = process.env.NODE_ENV !== 'production';

let _initializingPromise: Promise<void> | null = null;

let _resolvedFromSessionToken: string | null = null;
let _sessionSettled = false;
let _lastResolveAttemptAt = 0;

const SESSION_RETRY_COOLDOWN_MS = 10_000;
/** How long a caller waits for a lookup; an answer after that is still used. */
const SESSION_RESOLVE_TIMEOUT_MS = 5000;
/** How long an unanswered lookup is shown as still checking before the page says it could not. */
const SESSION_CHECK_LIMIT_MS = 15_000;
const SESSION_RETRY_MAX_DELAY_MS = 60_000;

let _lookupSequence = 0;
let _failedSessionChecks = 0;
let _sessionCheckTimer: ReturnType<typeof setTimeout> | null = null;

function afterSessionCheckDelay(delay: number, run: () => void): void {
  if (_sessionCheckTimer) clearTimeout(_sessionCheckTimer);
  _sessionCheckTimer = setTimeout(() => {
    _sessionCheckTimer = null;
    run();
  }, delay);
}

function stopSessionChecks(): void {
  if (_sessionCheckTimer) clearTimeout(_sessionCheckTimer);
  _sessionCheckTimer = null;
  _failedSessionChecks = 0;
}

/** A tab that is not seen asks nothing: coming back to it resolves the session anyway. */
function retrySessionCheckLater(): void {
  const delay = Math.min(
    SESSION_RETRY_COOLDOWN_MS * 2 ** _failedSessionChecks,
    SESSION_RETRY_MAX_DELAY_MS,
  );
  _failedSessionChecks += 1;
  afterSessionCheckDelay(delay, () => {
    if (document.visibilityState !== 'hidden') void checkSessionAgain();
  });
}

async function checkSessionAgain(): Promise<void> {
  _lastResolveAttemptAt = 0;
  await useAuthStore.getState().resyncSession();
}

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
/** The log out under way. True once the session is over, false when another one took its place. */
let _logOut: Promise<boolean> | null = null;
let _seenSubject: string | null = null;
/**
 * The account cache work of this tab (dropping the previous account on a
 * switch, sweeping an ended session) runs one piece at a time, in the order
 * the changes were seen. A sweep started while a switch is still putting the
 * next account's entries back and reading them in therefore comes after it
 * and removes them, whatever the timing. A resolution reads nothing before
 * the work queued ahead of it is done.
 */
let _accountCacheWork: Promise<void> = Promise.resolve();
let _accountCacheWorkQueued = 0;

function queueAccountCacheWork(work: () => Promise<void>, failure: string): Promise<void> {
  _accountCacheWorkQueued += 1;
  const run = _accountCacheWork
    .then(work)
    .catch((error: unknown) => {
      logger.error(failure, error);
    })
    .finally(() => {
      _accountCacheWorkQueued -= 1;
    });
  _accountCacheWork = run;
  return run;
}
/**
 * A sign-out seen while the cookies are not yet the ones Clerk treats as signed
 * out. The tab shows no account, but what it saved stays until they are. The
 * recorded cache scope carries the same debt across a reload.
 */
let _endedSessionSweepOwed = false;
let _endedUserWasShown = false;

/** Before the account leaves the page: whether this page showed one that nobody logged out here. */
function noteShownUserLosesSession(): void {
  const shownUserId = useAuthStore.getState().user?.id;
  _endedUserWasShown ||= shownUserId !== undefined && !isBeingLoggedOut(shownUserId);
}

/**
 * The shared storage is wiped only by the first tab to see the change, the one
 * that still finds the leaving account recorded. A tab that sees it later would
 * otherwise delete what the next account has saved from the first one since.
 */
async function dropPreviousAccountCaches(
  leavingAccountId: string | null,
  isCurrent: () => boolean,
): Promise<void> {
  const recorded = readRecordedCacheScope();
  const storageHoldsLeavingAccount =
    leavingAccountId !== null &&
    recorded !== null &&
    cacheScopeSegments(recorded).account === leavingAccountId;
  // Read before this tab stops its work: the cancel step below writes its state.
  const ownEntries = storageHoldsLeavingAccount ? NO_OWN_ENTRIES : await readOwnStoreEntries();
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
    await resetAccountStoresInMemory({ ownEntries, leavingAccountId, loadNextAccount: true });
  }
  // The account moved on meanwhile, possibly to no session: a reset here would
  // read the queries again without one, so they are forgotten until the next
  // account resolves.
  if (!isCurrent()) {
    await forgetQueryCache();
    return;
  }
  _unfinishedCleanup = null;
  await resetQueryCache();
}

/**
 * The session ended outside this tab. The shared storage is swept only while
 * it is still recorded for an account: a tab that signed out first has swept
 * it already, and what a visitor has saved there since stays.
 */
async function dropEndedSessionCaches(isCurrent: () => boolean): Promise<void> {
  const recorded = readRecordedCacheScope();
  const storageHoldsAnAccount = recordedScopeNamesAnAccount(recorded);
  const endedAccountId = storageHoldsAnAccount ? cacheScopeSegments(recorded).account : null;
  // Before anything is awaited: the page may be on its way to the sign-in screen.
  const keptFor =
    endedAccountId !== null && keepUnsentWork(endedAccountId, 'gone') ? endedAccountId : null;
  const ownEntries = storageHoldsAnAccount ? NO_OWN_ENTRIES : await readOwnStoreEntries();
  await retireAccountMutationsNow();
  await cancelWorkspaceBoundOperations(isCurrent);
  if (!isCurrent()) return;
  if (storageHoldsAnAccount) {
    await cleanupAllStores({ isCurrent, sparesUnsentWorkOf: keptFor });
  } else {
    await resetAccountStoresInMemory({
      ownEntries,
      leavingAccountId: null,
      loadNextAccount: false,
    });
  }
  if (!isCurrent()) return;
  await forgetQueryCache();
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
  stopWaitingForLateAnswer();
  const leavingAccountId = useAuthStore.getState().user?.id ?? null;
  _accountEpoch += 1;
  const epoch = _accountEpoch;
  _initializingPromise = null;
  clearSessionResolution();
  void queueAccountCacheWork(
    () => dropPreviousAccountCaches(leavingAccountId, () => epoch === _accountEpoch),
    'Error dropping the previous account caches:',
  );
  return true;
}

/** Resolves the session for `epoch`, or null when the account changed before it could. */
async function resolveSessionForEpoch(epoch: number): Promise<SessionResolution | null> {
  if (_accountCacheWorkQueued > 0) await _accountCacheWork;
  if (epoch !== _accountEpoch) return null;
  const resolution = await resolveSession();
  return epoch === _accountEpoch ? resolution : null;
}

function retireAccountEpoch(): void {
  _accountEpoch += 1;
  _initializingPromise = null;
}

/** The boot state, which every consumer already treats as loading rather than signed out. */
const SWITCHING_ACCOUNT_STATE = {
  user: null,
  isAuthenticated: false,
  isLoading: true,
  initialized: false,
  unconfirmedSession: null,
} as const;

function clearSessionResolution(): void {
  stopSessionChecks();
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
  session?: AuthResponse['session'];
  /** The answer of a lookup the caller stopped waiting for. */
  late?: Promise<SessionResolution>;
}

async function lookUpSession(): Promise<SessionResolution> {
  try {
    const result = await authService.getCurrentUser();
    if (!result) return { user: null, error: 'Empty auth response', settled: false };
    return {
      user: result.user,
      error: result.error,
      settled: !result.transient,
      session: result.session,
    };
  } catch (error) {
    logger.error('Session resolution error:', error);
    return {
      user: null,
      error: error instanceof Error ? error.message : String(error),
      settled: false,
    };
  }
}

async function resolveSession(): Promise<SessionResolution> {
  const lookup = lookUpSession();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<SessionResolution>((resolve) => {
    timer = setTimeout(
      () =>
        resolve({ user: null, error: 'Auth initialization timeout', settled: false, late: lookup }),
      SESSION_RESOLVE_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([lookup, timeoutPromise]);
  } finally {
    clearTimeout(timer);
  }
}

async function confirmSession(epoch: number): Promise<void> {
  const lookup = ++_lookupSequence;
  const token = clerkSessionCookieValue();
  _lastResolveAttemptAt = Date.now();
  const resolved = await resolveSessionForEpoch(epoch);
  if (!resolved) return;
  await applyResolution(epoch, token, resolved);
  void resolved.late?.then((answer) => {
    if (epoch !== _accountEpoch || _sessionSettled) return undefined;
    // A later lookup speaks for a failure; an account is an account whichever lookup found it.
    if (answer.error !== null && lookup !== _lookupSequence) return undefined;
    return applyResolution(epoch, token, answer);
  });
}

/** The one place an answer about the session, on time or late, reaches the store. */
async function applyResolution(
  epoch: number,
  token: string | null,
  resolved: SessionResolution,
): Promise<void> {
  const { getState: get, setState: set } = useAuthStore;
  if (adoptSessionSubject()) {
    set(SWITCHING_ACCOUNT_STATE);
    void get().resyncSession();
    return;
  }
  const { user, error, settled, session, late } = resolved;

  if (error) {
    logger.debug('No existing session:', error);
    // A failed lookup (a rate limit, a dropped connection) is not proof the
    // session ended, so the account shown stays, unless it belongs to a sign-out
    // a replacement session cut short: its leftovers go whatever the answer.
    const droppedLeftovers = takeUnfinishedCleanup(null);
    if (droppedLeftovers) await cleanupAllStores();
    if (epoch !== _accountEpoch) return;
    if (settled) {
      clearStaleAuthStorage();
      // The server ended the session of the account on show; its cookies can go a moment later.
      noteShownUserLosesSession();
      if (_endedUserWasShown) noteSessionEndedWhileShown();
      _endedUserWasShown = false;
    }
    const keptUser = settled || droppedLeftovers ? null : get().user;
    const unconfirmed = !settled && keptUser === null && hasClerkSessionCookie();
    if (settled) stopSessionChecks();
    set({
      user: keptUser,
      isAuthenticated: keptUser !== null,
      isLoading: false,
      initialized: true,
      unconfirmedSession: !unconfirmed
        ? null
        : late && get().unconfirmedSession !== 'unavailable'
          ? 'checking'
          : 'unavailable',
    });
    if (unconfirmed && late) {
      afterSessionCheckDelay(SESSION_CHECK_LIMIT_MS - SESSION_RESOLVE_TIMEOUT_MS, () => {
        set({ unconfirmedSession: 'unavailable' });
        retrySessionCheckLater();
      });
    } else if (unconfirmed) {
      retrySessionCheckLater();
    }
  } else {
    logger.auth('Restored user session:', user?.email);
    const shownUserId = get().user?.id;
    if (shownUserId !== undefined && shownUserId !== user?.id) {
      stopWaitingForLateAnswer();
      set(SWITCHING_ACCOUNT_STATE);
    }
    if (takeUnfinishedCleanup(user?.id ?? null)) await cleanupAllStores();
    if (epoch !== _accountEpoch) return;
    await applyCacheScope({ accountId: user?.id ?? null });
    if (epoch !== _accountEpoch) return;
    if (user) {
      _endedSessionSweepOwed = false;
      _endedUserWasShown = false;
      await settleKeptUnsentWork(user.id);
      noteSessionEnd();
      if (session) noteSessionLifetime(user.id, session);
      if (epoch !== _accountEpoch) return;
    }
    const wasUnconfirmed = get().unconfirmedSession !== null;
    stopSessionChecks();
    set({
      user,
      isAuthenticated: !!user,
      isLoading: false,
      initialized: true,
      unconfirmedSession: null,
    });
    if (user) void putNotificationsBack();
    if (user) await readAgainForResolvedAccount();
    if (user && wasUnconfirmed) void readBillingAgainAfterFailedCheck();
  }

  _sessionSettled = settled;
  _resolvedFromSessionToken = settled ? token : null;
}

/**
 * The page can be gone before `cleanupAllStores` has run: the next one is often a page load of its
 * own, and with our server out of reach it is the browser's error page, which cleans nothing. So the
 * saved entries go in the same breath in which the session is over, and what the stores write after
 * that goes with the page. Returns what ends the wait for the page to go, for when the cleanup is done.
 */
function purgeStoredAccountAtOnce(keptFor: string | null, isCurrent: () => boolean): () => void {
  const kept = () => (keepsUnsentWorkOf(keptFor) ? KEPT_UNSENT_WORK_KEY : null);
  // The other tabs still have to read that this is a log out, and the cleanup whose entries these were.
  purgeAppOwnedStorage(window.localStorage, kept(), LOGGING_OUT_KEY, CACHE_SCOPE_STORAGE_KEY);
  // Nobody can have written anything since the account left, so nothing is spared as somebody else's.
  purgeAppOwnedStorage(window.sessionStorage, kept() && DRAFT_DOCUMENT_OWNER_KEY);
  const purgeWithPage = () => {
    if (!isCurrent()) return;
    purgeAppOwnedStorage(window.localStorage, kept());
    purgeSessionEntries(kept() && DRAFT_DOCUMENT_OWNER_KEY);
  };
  window.addEventListener('pagehide', purgeWithPage);
  return () => window.removeEventListener('pagehide', purgeWithPage);
}

/** Ends the session and clears what this browser holds of its account. False when another took over. */
async function endAccountSession(scope: LogoutScope | undefined): Promise<boolean> {
  const { getState: get, setState: set } = useAuthStore;
  const sessionId = scope?.sessionId;
  // Named at the start: whoever is signed in once this one is over is somebody else.
  const endingId = sessionId ?? clerkSessionId();
  const superseded = () => endingId !== null && authService.isSessionSuperseded(endingId);
  if (sessionId !== undefined && superseded()) return false;
  const previousAccountId = get().user?.id ?? null;
  const keepsWork = scope?.endedByItself === true;
  const subject = clerkSessionSubject();
  if (keepsWork && previousAccountId && subject && subject !== previousAccountId) {
    // This tab is behind: the session that would end is another account's.
    await get().resyncSession();
    return false;
  }
  const alreadyEnded = scope?.alreadyEnded === true;
  if (!alreadyEnded && isBrowserOffline()) throw new SessionNotEndedError();
  // A replacement session leaves this account's data to its own resolution.
  const abandon = () => {
    stopPurgingWithPage();
    markUnfinishedCleanup(previousAccountId);
    set({ isLoading: false });
  };
  let keptFor: string | null = null;
  let over = false;
  let stopPurgingWithPage = () => {};
  // Not before the session is over: another tab believes the note, and unsent work moves.
  const sessionIsOver = () => {
    if (over) return;
    over = true;
    noteSessionEndExplained();
    // A lookup still under way would sign the account in again and put its kept work back.
    retireAccountEpoch();
    if (!keepsWork) {
      noteLoggingOut(previousAccountId ?? recordedAccountId(), endingId);
      notePageLoggedOut(scope?.redirectUrl);
    } else {
      // A page loaded again can end the session before a lookup has said whose it is.
      const accountId = previousAccountId ?? subject ?? recordedAccountId();
      // Another tab can have kept it a moment ago, for the same end of the same session.
      if (accountId && (keepUnsentWork(accountId, 'inactivity') || keepsUnsentWorkOf(accountId)))
        keptFor = accountId;
      noteSessionFoundOver(endingId);
    }
    stopPurgingWithPage = purgeStoredAccountAtOnce(keptFor, () => {
      const held = clerkSessionId();
      return held === null || held === endingId;
    });
    scope?.onEnded?.();
  };

  const forgetAccount = async () => {
    try {
      await clearWhatIsHeld();
    } finally {
      stopPurgingWithPage();
    }
  };

  const clearWhatIsHeld = async () => {
    await retireAccountMutationsNow();
    await cleanupAllStores({
      ...(endingId !== null ? { isCurrent: () => !superseded() } : {}),
      sparesUnsentWorkOf: keptFor,
    });

    if (superseded()) {
      abandon();
      return;
    }

    await forgetQueryCache();

    if (superseded()) {
      abandon();
      return;
    }

    _unfinishedCleanup = null;
    _endedSessionSweepOwed = false;
    _endedUserWasShown = false;
    takeSessionEndedWhileShown();
    // The session change that follows finds no account left to clean up.
    _seenSubject = null;
    clearSessionResolution();
    retireAccountEpoch();

    set({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      initialized: false,
      unconfirmedSession: null,
    });

    logger.auth('User logged out, all stores reset');
  };

  if (!keepsWork) noteLogOutBegins(endingId);
  const { error, cause, end, goOn } = await authService.logout({
    ...(sessionId === undefined ? {} : { sessionId }),
    ...(scope?.redirectUrl === undefined ? {} : { redirectUrl: scope.redirectUrl }),
    ...(alreadyEnded ? { alreadyEnded } : {}),
    onEnded: sessionIsOver,
  });
  if (!over) noteLogOutGivenUp();
  if (error !== null && !alreadyEnded) {
    void cause?.laterAnswer.then((late) => {
      const shownId = get().user?.id ?? previousAccountId;
      return late === 'ended' && shownId === previousAccountId ? forgetAccount() : undefined;
    });
    throw cause ?? new SessionNotEndedError();
  }
  if (end === 'taken-over') {
    // Nothing was cleared, so nothing is owed: seeing the next account drops this one's data, and a
    // debt would take what that account has saved since.
    set({ isLoading: false });
    return false;
  }
  if (superseded()) {
    abandon();
    return false;
  }
  sessionIsOver();
  await forgetAccount();
  goOn?.();
  return true;
}

export const useAuthStore = create<AuthState>()(
  devtools(
    immer((set, get) => ({
      user: null,
      isLoading: true,
      isAuthenticated: false,
      initialized: false,
      unconfirmedSession: null,

      initialize: async () => {
        await get().resyncSession();
      },

      resyncSession: async () => {
        if (typeof window === 'undefined') return;
        expireKeptUnsentWork();

        if (adoptSessionSubject()) set(SWITCHING_ACCOUNT_STATE);
        const token = clerkSessionCookieValue();

        if (get().initialized && _sessionSettled && _resolvedFromSessionToken === token) return;

        if (!hasClerkSessionCookie()) {
          // The session ended outside this store (another tab, expiry): a
          // lookup still in flight for it must not sign it back in.
          // A visitor tab, and one that signed out itself, held no account here.
          // What an account saved, before this tab resolved it or before a
          // reload, is still recorded as its. A session token left behind is
          // not: it names the account again after a sign-out.
          const heldAccount =
            takeUnfinishedCleanup(null) ||
            _endedSessionSweepOwed ||
            get().user !== null ||
            recordedScopeNamesAnAccount(readRecordedCacheScope());
          const ended = clerkSessionEnded();
          noteShownUserLosesSession();
          if (get().user) void retireAccountMutationsNow();
          clearSessionResolution();
          retireAccountEpoch();
          _lastResolveAttemptAt = Date.now();
          _resolvedFromSessionToken = token;
          _sessionSettled = true;
          useMediaStore.getState().reset();
          set({
            user: null,
            isAuthenticated: false,
            isLoading: false,
            initialized: true,
            unconfirmedSession: null,
          });
          if (!ended) {
            // Clerk resolves a session token without a live client cookie with
            // a handshake: the session may still be alive, so nothing is erased.
            _endedSessionSweepOwed ||= heldAccount;
            return;
          }
          _endedSessionSweepOwed = false;
          if (heldAccount) noteSessionFoundOver(null);
          if (_endedUserWasShown) noteSessionEndedWhileShown();
          _endedUserWasShown = false;
          _seenSubject = null;
          if (!heldAccount) return;
          const epoch = _accountEpoch;
          // A sign-in during the sweep resolves only after it.
          await queueAccountCacheWork(
            () => dropEndedSessionCaches(() => epoch === _accountEpoch),
            'Error dropping the caches of an ended session:',
          );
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

        logger.auth('Resolving auth state...');
        if (get().unconfirmedSession === null) set({ isLoading: true });
        const resolution: Promise<void> = confirmSession(_accountEpoch).finally(() => {
          if (_initializingPromise === resolution) _initializingPromise = null;
        });
        _initializingPromise = resolution;
        return resolution;
      },

      retrySession: async () => {
        stopSessionChecks();
        if (get().unconfirmedSession !== null) set({ unconfirmedSession: 'checking' });
        await checkSessionAgain();
      },

      logout: async (scope) => {
        while (_logOut) {
          // One at a time: a second press gets the answer of the first.
          const ended = await _logOut.catch((error: unknown) => {
            if (scope?.alreadyEnded) return null;
            throw error;
          });
          if (ended === null) continue;
          if (ended) scope?.onEnded?.();
          return;
        }
        const attempt = endAccountSession(scope).finally(() => {
          _logOut = null;
        });
        _logOut = attempt;
        await attempt;
      },

      fetchUser: async () => {
        if (adoptSessionSubject()) set(SWITCHING_ACCOUNT_STATE);
        // Repeating a check that failed keeps the page as it is, as `resyncSession` does.
        if (get().unconfirmedSession === null) set({ isLoading: true });
        await confirmSession(_accountEpoch);
      },

      updateUser: (user: AuthUser) => {
        set({ user, isAuthenticated: !!user, unconfirmedSession: null });
      },

      reset: () => {
        clearSessionResolution();
        retireAccountEpoch();
        set({
          user: null,
          isAuthenticated: false,
          isLoading: false,
          initialized: false,
          unconfirmedSession: null,
        });
      },
    })),
    { name: 'AuthStore', enabled: enableDevtools },
  ),
);

if (typeof window !== 'undefined') {
  window.addEventListener('storage', recordOtherTabWrite);
  _seenSubject = clerkSessionSubject();
  useAuthStore.subscribe((state) => notePageAccount(state.user?.id ?? null));
  window.setInterval(noteSessionEnd, SESSION_END_NOTE_INTERVAL_MS);
  void useAuthStore.getState().initialize();
  subscribeToClerkSessionChange(() => {
    void useAuthStore.getState().resyncSession();
    void putNotificationsBack();
  });
}

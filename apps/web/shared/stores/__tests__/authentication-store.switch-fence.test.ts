import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eventually } from './eventually';
import type { AuthResponse, AuthUser } from '@shared/services/authentication-manager';

type ClerkSessionModule = typeof import('@/lib/clerk-session');
type WebPushClientModule = typeof import('@/features/notifications/lib/web-push-client');

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  logout: vi.fn(async (): Promise<{ error: string | null }> => ({ error: null })),
}));

vi.mock('@shared/lib/logger', () => {
  const logger = { auth: vi.fn(), debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() };
  return { logger, default: logger };
});
vi.mock('@shared/services/authentication-manager', () => ({
  authService: {
    getCurrentUser: mocks.getCurrentUser,
    logout: mocks.logout,
    isSessionSuperseded: vi.fn(() => false),
  },
}));
// A session watcher left polling from an earlier test would take this test's lookups.
vi.mock('@/lib/clerk-session', async (importOriginal) => ({
  ...(await importOriginal<ClerkSessionModule>()),
  subscribeToClerkSessionChange: () => () => undefined,
}));
vi.mock('@/features/notifications/lib/web-push-client', async (importOriginal) => ({
  ...(await importOriginal<WebPushClientModule>()),
  disableWebPush: vi.fn(async () => true),
}));

const held = vi.hoisted(() => ({
  release: null as (() => void) | null,
  rehydrateCalls: 0,
}));

// An account store whose saved entry is read in asynchronously, as persist allows: the
// read starts when rehydrate is called and lands when the test releases it.
vi.mock('@/features/chat/stores/freeTrialStore', () => {
  const name = 'agi-held-store';
  const store = {
    state: { owner: null as string | null, reset: () => undefined as void },
  };
  store.state.reset = () => {
    store.state = { ...store.state, owner: null };
  };
  return {
    useHeldStore: {
      getState: () => store.state,
      setOwner: (owner: string | null) => {
        store.state = { ...store.state, owner };
      },
      persist: {
        getOptions: () => ({
          name,
          partialize: (state: { owner: string | null }) => ({ owner: state.owner }),
          version: 0,
        }),
        clearStorage: () => localStorage.removeItem(name),
        rehydrate: () => {
          held.rehydrateCalls += 1;
          const raw = localStorage.getItem(name);
          return new Promise<void>((resolve) => {
            held.release = () => {
              if (raw) {
                store.state = {
                  ...store.state,
                  owner: (JSON.parse(raw) as { state: { owner: string | null } }).state.owner,
                };
              }
              resolve();
            };
          });
        },
      },
    },
  };
});

const SCOPE_KEY = 'agi.cache-scope';
const pendingLookups: Array<(response: AuthResponse) => void> = [];

function base64Url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function signInAs(subject: string, updatedAt: number): void {
  const token = `${base64Url({ alg: 'none' })}.${base64Url({ sub: subject })}.fixture`;
  document.cookie = `__client_uat=${updatedAt}; path=/`;
  document.cookie = `__session=${token}; path=/`;
}

function signOutCookies(): void {
  document.cookie = '__client_uat=; Max-Age=0; path=/';
  document.cookie = '__session=; Max-Age=0; path=/';
}

/** What this tab sees when another tab writes the shared storage: the write and its storage event. */
function writeFromOtherTab(key: string, value: string | null): void {
  const oldValue = localStorage.getItem(key);
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
  window.dispatchEvent(
    new StorageEvent('storage', { key, oldValue, newValue: value, storageArea: localStorage }),
  );
}

/** Another tab left the account: its cleanup removed every app-owned key, one storage event each. */
function otherTabSweeps(): void {
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key !== null) keys.push(key);
  }
  for (const key of keys) writeFromOtherTab(key, null);
}

function account(id: string): AuthUser {
  return { id, email: `${id}@example.com`, name: `Account ${id}`, plan: 'max' };
}

async function loadSignedInAs(subject: string) {
  signInAs(subject, 100);
  const { useAuthStore } = await import('../authentication-store');
  await eventually(() => expect(pendingLookups).toHaveLength(1));
  pendingLookups[0]?.({ user: account(subject), error: null });
  await eventually(() => expect(useAuthStore.getState().user?.id).toBe(subject));
  return useAuthStore;
}

async function settle(): Promise<void> {
  await vi.dynamicImportSettled();
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function everythingStored(): string {
  const entries: Record<string, string | null> = {};
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key !== null) entries[key] = localStorage.getItem(key);
  }
  return JSON.stringify(entries);
}

const HELD_KEY = 'agi-held-store';

beforeAll(async () => {
  const { cleanupAllStores } = await import('../authentication-store');
  await cleanupAllStores();
}, 60_000);

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  pendingLookups.length = 0;
  held.release = null;
  held.rehydrateCalls = 0;
  mocks.getCurrentUser.mockReset();
  mocks.logout.mockClear();
  mocks.getCurrentUser.mockImplementation(
    () => new Promise<AuthResponse>((resolve) => pendingLookups.push(resolve)),
  );
});

afterEach(() => {
  held.release?.();
  signOutCookies();
});

describe('a session end seen while a switch is still reading the next account in', () => {
  it('leaves nothing of the next account once the switch lands after the sweep began', async () => {
    const store = await loadSignedInAs('user_a');
    const { useHeldStore } = (await import('@/features/chat/stores/freeTrialStore')) as unknown as {
      useHeldStore: { getState: () => { owner: string | null } };
    };

    otherTabSweeps();
    writeFromOtherTab(SCOPE_KEY, 'user_b/personal');
    writeFromOtherTab(HELD_KEY, JSON.stringify({ state: { owner: 'user_b' }, version: 0 }));

    signInAs('user_b', 200);
    const switching = store.getState().resyncSession();
    await eventually(() => expect(held.rehydrateCalls).toBe(1));

    // B's session ends while the switch is still reading B's entry in.
    signOutCookies();
    const ended = store.getState().resyncSession();
    await settle();
    held.release?.();
    await switching;
    await ended;
    await settle();

    expect(store.getState().user).toBeNull();
    expect(useHeldStore.getState().owner).toBeNull();
    expect(localStorage.getItem(HELD_KEY)).toBeNull();
    expect(everythingStored()).not.toContain('user_b');
  });
});

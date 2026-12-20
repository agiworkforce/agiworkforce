import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MutationObserver } from '@tanstack/react-query';
import type { AuthResponse, AuthUser } from '@shared/services/authentication-manager';

type ClerkSessionModule = typeof import('@/lib/clerk-session');
type WebPushClientModule = typeof import('@/features/notifications/lib/web-push-client');

const mocks = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));

vi.mock('@shared/lib/logger', () => {
  const logger = { auth: vi.fn(), debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() };
  return { logger, default: logger };
});
vi.mock('@shared/services/authentication-manager', () => ({
  authService: {
    getCurrentUser: mocks.getCurrentUser,
    logout: vi.fn(async () => ({ error: null })),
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

const SCOPE_KEY = 'agi.cache-scope';
const CHAT_KEY = 'agiworkforce-web-chat';
const PREFERENCES_KEY = ['settings', 'preferences', undefined] as const;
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

function account(id: string): AuthUser {
  return { id, email: `${id}@example.com`, name: `Account ${id}`, plan: 'max' };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

async function loadSignedInAs(subject: string) {
  signInAs(subject, 100);
  const { useAuthStore } = await import('../authentication-store');
  await vi.waitFor(() => expect(pendingLookups).toHaveLength(1));
  pendingLookups[0]?.({ user: account(subject), error: null });
  await vi.waitFor(() => expect(useAuthStore.getState().user?.id).toBe(subject));
  return useAuthStore;
}

function storedParkedSends(): Record<string, string> | undefined {
  const raw = localStorage.getItem(CHAT_KEY);
  return raw
    ? (JSON.parse(raw) as { state: { parkedSendsByFingerprint?: Record<string, string> } }).state
        .parkedSendsByFingerprint
    : undefined;
}

// The account cleanup loads every account store; the first load must not eat a test's wait budget.
beforeAll(async () => {
  const { cleanupAllStores } = await import('../authentication-store');
  await cleanupAllStores();
}, 60_000);

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  pendingLookups.length = 0;
  mocks.getCurrentUser.mockReset();
  mocks.getCurrentUser.mockImplementation(
    () => new Promise<AuthResponse>((resolve) => pendingLookups.push(resolve)),
  );
});

afterEach(() => {
  signOutCookies();
});

describe('a tab that sees the account switch after another tab did', () => {
  it('keeps the parked message the next account saved and drops the one of the previous account', async () => {
    const store = await loadSignedInAs('user_a');
    const { useChatStore } = await import('../web-chat-store');
    useChatStore.getState().parkBlockedSend('fp-a', 'secret text of A');
    expect(storedParkedSends()).toEqual({ 'fp-a': 'secret text of A' });

    // Another tab switched to B first, and B parked a message there.
    localStorage.setItem(SCOPE_KEY, 'user_b/personal');
    localStorage.setItem(
      CHAT_KEY,
      JSON.stringify({
        state: {
          parkedSendsByFingerprint: { 'fp-b': 'queued text of B' },
          parkedSendCreatedAtByFingerprint: { 'fp-b': Date.now() },
        },
        version: 5,
      }),
    );

    signInAs('user_b', 200);
    void store.getState().resyncSession();
    await vi.waitFor(() => expect(pendingLookups).toHaveLength(2));
    pendingLookups[1]?.({ user: account('user_b'), error: null });
    await vi.waitFor(() => expect(store.getState().user?.id).toBe('user_b'));

    expect(storedParkedSends()).toEqual({ 'fp-b': 'queued text of B' });
    expect(useChatStore.getState().parkedSendsByFingerprint).toEqual({
      'fp-b': 'queued text of B',
    });
    expect(localStorage.getItem(SCOPE_KEY)).toBe('user_b/personal');
  });
});

describe('a sign-out with a mutation of the account in flight', () => {
  it('logout keeps the late answer out of the cache', async () => {
    const store = await loadSignedInAs('user_a');
    const { queryClient } = await import('../query-client');
    const answer = deferred<{ owner: string }>();
    const onSuccess = vi.fn((data: { owner: string }) => {
      queryClient.setQueryData(PREFERENCES_KEY, data);
    });
    const observer = new MutationObserver<{ owner: string }, Error, void>(queryClient, {
      mutationFn: () => answer.promise,
      onSuccess,
    });
    const settled = observer.mutate().catch(() => undefined);
    await vi.waitFor(() => expect(observer.getCurrentResult().isPending).toBe(true));

    await store.getState().logout();
    answer.resolve({ owner: 'account a' });
    await settled;

    expect(onSuccess).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(PREFERENCES_KEY)).toBeUndefined();
  });

  it('a sign-out seen only through the session cookie keeps the late answer out of the cache', async () => {
    const store = await loadSignedInAs('user_a');
    const { queryClient } = await import('../query-client');
    const answer = deferred<{ owner: string }>();
    const onSuccess = vi.fn((data: { owner: string }) => {
      queryClient.setQueryData(PREFERENCES_KEY, data);
    });
    const observer = new MutationObserver<{ owner: string }, Error, void>(queryClient, {
      mutationFn: () => answer.promise,
      onSuccess,
    });
    const settled = observer.mutate().catch(() => undefined);
    await vi.waitFor(() => expect(observer.getCurrentResult().isPending).toBe(true));

    signOutCookies();
    await store.getState().resyncSession();
    expect(store.getState().user).toBeNull();
    await vi.dynamicImportSettled();
    answer.resolve({ owner: 'account a' });
    await settled;

    expect(onSuccess).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(PREFERENCES_KEY)).toBeUndefined();
  });
});

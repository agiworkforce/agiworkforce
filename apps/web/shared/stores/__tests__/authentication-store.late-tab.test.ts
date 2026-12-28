import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eventually } from './eventually';
import { MutationObserver, QueryObserver } from '@tanstack/react-query';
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

const SCOPE_KEY = 'agi.cache-scope';
const CHAT_KEY = 'agiworkforce-web-chat';
const PREFERENCES_KEY = ['settings', 'preferences', undefined] as const;
const ACCOUNT_DATA_KEY = ['account-data', 'user_a'] as const;
const VISITOR_DRAFT_KEY = 'agi-composer-draft:v2:visitor-tab:new';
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

/** The client cookie gone or zero while the session token stays: Clerk resolves this with a handshake. */
function dropClientCookieOnly(): void {
  document.cookie = '__client_uat=0; path=/';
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

/** Another tab signed out: its cleanup removed every app-owned key, one storage event each. */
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
  await eventually(() => expect(pendingLookups).toHaveLength(1));
  pendingLookups[0]?.({ user: account(subject), error: null });
  await eventually(() => expect(useAuthStore.getState().user?.id).toBe(subject));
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
  mocks.logout.mockClear();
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
    writeFromOtherTab(SCOPE_KEY, 'user_b/personal');
    writeFromOtherTab(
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
    await eventually(() => expect(pendingLookups).toHaveLength(2));
    pendingLookups[1]?.({ user: account('user_b'), error: null });
    await eventually(() => expect(store.getState().user?.id).toBe('user_b'));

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
    await eventually(() => expect(observer.getCurrentResult().isPending).toBe(true));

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
    await eventually(() => expect(observer.getCurrentResult().isPending).toBe(true));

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

async function watchAccountData(queryFn: () => Promise<string>) {
  const { queryClient } = await import('../query-client');
  const observer = new QueryObserver<string>(queryClient, {
    queryKey: ACCOUNT_DATA_KEY,
    queryFn,
    retry: false,
  });
  const unsubscribe = observer.subscribe(() => undefined);
  return { queryClient, observer, unsubscribe };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('the query cache when the account leaves', () => {
  it.each([
    ['a sign-out in this tab', 'logout'],
    ['a session that ended outside this tab', 'cookie'],
  ] as const)(
    '%s leaves no query result of the account and asks for none again',
    async (_, how) => {
      const store = await loadSignedInAs('user_a');
      const queryFn = vi.fn(async () => 'data of account a');
      const { queryClient, observer, unsubscribe } = await watchAccountData(queryFn);
      await eventually(() => expect(observer.getCurrentResult().data).toBe('data of account a'));
      queryClient.setQueryData(['inactive-account-data', 'user_a'], 'kept from a');

      if (how === 'logout') {
        await store.getState().logout();
        signOutCookies();
      } else {
        signOutCookies();
        await store.getState().resyncSession();
      }
      await eventually(() => expect(queryClient.getQueryData(ACCOUNT_DATA_KEY)).toBeUndefined());
      await settle();

      expect(observer.getCurrentResult().data).toBeUndefined();
      expect(queryClient.getQueryData(['inactive-account-data', 'user_a'])).toBeUndefined();
      expect(queryFn).toHaveBeenCalledTimes(1);
      unsubscribe();
    },
  );

  it('keeps a query answer of the account that arrives after the sign-out out of the cache', async () => {
    const store = await loadSignedInAs('user_a');
    const answer = deferred<string>();
    const { queryClient, observer, unsubscribe } = await watchAccountData(() => answer.promise);
    await eventually(() => expect(observer.getCurrentResult().fetchStatus).toBe('fetching'));

    await store.getState().logout();
    answer.resolve('late data of account a');
    await settle();

    expect(queryClient.getQueryData(ACCOUNT_DATA_KEY)).toBeUndefined();
    expect(observer.getCurrentResult().data).toBeUndefined();
    unsubscribe();
  });

  it('keeps everything while the identity provider has not ended the session', async () => {
    const store = await loadSignedInAs('user_a');
    mocks.logout.mockResolvedValueOnce({ error: 'provider unavailable' });
    const { useChatStore } = await import('../web-chat-store');
    useChatStore.getState().parkBlockedSend('fp-a', 'secret text of A');
    const { queryClient, observer, unsubscribe } = await watchAccountData(async () => 'data of a');
    await eventually(() => expect(observer.getCurrentResult().data).toBe('data of a'));

    await expect(store.getState().logout()).rejects.toThrow();
    expect(localStorage.getItem('agi.logging-out')).toBeNull();

    expect(store.getState().user?.id).toBe('user_a');
    expect(useChatStore.getState().parkedSendsByFingerprint).toEqual({
      'fp-a': 'secret text of A',
    });
    expect(queryClient.getQueryData(ACCOUNT_DATA_KEY)).toBe('data of a');
    unsubscribe();
  });
});

describe('a tab whose session ends outside it', () => {
  it('drops what the account held when the session expires', async () => {
    const store = await loadSignedInAs('user_a');
    const { useChatStore } = await import('../web-chat-store');
    useChatStore.getState().parkBlockedSend('fp-a', 'secret text of A');
    expect(storedParkedSends()).toEqual({ 'fp-a': 'secret text of A' });

    signOutCookies();
    await store.getState().resyncSession();

    expect(store.getState().user).toBeNull();
    expect(useChatStore.getState().parkedSendsByFingerprint).toEqual({});
    expect(storedParkedSends() ?? {}).toEqual({});
    expect(localStorage.getItem(SCOPE_KEY)).toBeNull();
  });

  it('drops what the account held in memory and keeps what was saved since another tab signed out', async () => {
    const store = await loadSignedInAs('user_a');
    const { useChatStore } = await import('../web-chat-store');
    useChatStore.getState().parkBlockedSend('fp-a', 'secret text of A');
    sessionStorage.setItem('agi.tab-state', 'this tab, account A');

    // Another tab signed out first, which swept the shared storage, and a visitor wrote a draft there.
    otherTabSweeps();
    writeFromOtherTab(VISITOR_DRAFT_KEY, 'a visitor draft');
    signOutCookies();
    await store.getState().resyncSession();

    expect(store.getState().user).toBeNull();
    expect(useChatStore.getState().parkedSendsByFingerprint).toEqual({});
    expect(storedParkedSends() ?? {}).toEqual({});
    expect(sessionStorage.getItem('agi.tab-state')).toBeNull();
    expect(localStorage.getItem(VISITOR_DRAFT_KEY)).toBe('a visitor draft');
  });

  it('drops what the account saved when its session ends before this tab resolved it', async () => {
    localStorage.setItem(SCOPE_KEY, 'user_a/personal');
    localStorage.setItem(
      CHAT_KEY,
      JSON.stringify({
        state: {
          parkedSendsByFingerprint: { 'fp-a': 'secret text of A' },
          parkedSendCreatedAtByFingerprint: { 'fp-a': Date.now() },
        },
        version: 5,
      }),
    );
    signInAs('user_a', 100);
    const { useAuthStore } = await import('../authentication-store');
    const { useChatStore } = await import('../web-chat-store');
    await eventually(() => expect(pendingLookups).toHaveLength(1));
    expect(useAuthStore.getState().user).toBeNull();

    signOutCookies();
    await useAuthStore.getState().resyncSession();
    pendingLookups[0]?.({ user: account('user_a'), error: null });
    await settle();

    expect(useAuthStore.getState().user).toBeNull();
    expect(useChatStore.getState().parkedSendsByFingerprint).toEqual({});
    expect(storedParkedSends() ?? {}).toEqual({});
  });

  it('runs no account cleanup in a tab that never had an account', async () => {
    localStorage.setItem(VISITOR_DRAFT_KEY, 'a visitor draft');
    sessionStorage.setItem('agi.tab-state', 'a visitor tab');
    const { useAuthStore } = await import('../authentication-store');
    await eventually(() => expect(useAuthStore.getState().initialized).toBe(true));
    // The boot pass is not awaited here; this one is, sweep included.
    useAuthStore.getState().reset();
    await useAuthStore.getState().resyncSession();
    await vi.dynamicImportSettled();
    await settle();

    expect(useAuthStore.getState().user).toBeNull();
    expect(localStorage.getItem(VISITOR_DRAFT_KEY)).toBe('a visitor draft');
    expect(sessionStorage.getItem('agi.tab-state')).toBe('a visitor tab');
    expect(mocks.getCurrentUser).not.toHaveBeenCalled();
  });

  it('does not clean up again after a sign-out in this tab once a visitor has saved something', async () => {
    const store = await loadSignedInAs('user_a');
    await store.getState().logout();
    signOutCookies();
    localStorage.setItem(VISITOR_DRAFT_KEY, 'a visitor draft');
    sessionStorage.setItem('agi.tab-state', 'a visitor tab');

    await store.getState().resyncSession();
    await settle();

    expect(store.getState().user).toBeNull();
    expect(store.getState().initialized).toBe(true);
    expect(localStorage.getItem(VISITOR_DRAFT_KEY)).toBe('a visitor draft');
    expect(sessionStorage.getItem('agi.tab-state')).toBe('a visitor tab');
  });
});

describe('a sign-out in this tab that a session check lands in', () => {
  it('drops the account and leaves what a visitor saved after it', async () => {
    const store = await loadSignedInAs('user_a');
    const { useChatStore } = await import('../web-chat-store');
    const { queryClient } = await import('../query-client');
    useChatStore.getState().parkBlockedSend('fp-a', 'secret text of A');
    // The provider clears the cookies inside its sign-out.
    mocks.logout.mockImplementationOnce(async () => {
      signOutCookies();
      return { error: null };
    });
    // A poll lands while the sign-out still empties the query cache, before it is done.
    let checkDuringSignOut: Promise<void> = Promise.resolve();
    const cancelQueries = queryClient.cancelQueries.bind(queryClient);
    vi.spyOn(queryClient, 'cancelQueries').mockImplementationOnce((...args) => {
      checkDuringSignOut = store.getState().resyncSession();
      return cancelQueries(...args);
    });

    await store.getState().logout();
    localStorage.setItem(VISITOR_DRAFT_KEY, 'a visitor draft');
    sessionStorage.setItem('agi.tab-state', 'a visitor tab');
    await checkDuringSignOut;
    await store.getState().resyncSession();
    await vi.dynamicImportSettled();
    await settle();

    expect(store.getState().user).toBeNull();
    expect(useChatStore.getState().parkedSendsByFingerprint).toEqual({});
    expect(localStorage.getItem(VISITOR_DRAFT_KEY)).toBe('a visitor draft');
    expect(sessionStorage.getItem('agi.tab-state')).toBe('a visitor tab');
  });
});

describe('a session that comes back after the query cache was emptied', () => {
  it.each(['user_a', 'user_b'])('reads the queries again for %s', async (next) => {
    const store = await loadSignedInAs('user_a');
    let owner = 'user_a';
    const queryFn = vi.fn(async () => `data of ${owner}`);
    const { observer, unsubscribe } = await watchAccountData(queryFn);
    await eventually(() => expect(observer.getCurrentResult().data).toBe('data of user_a'));

    signOutCookies();
    await store.getState().resyncSession();
    await eventually(() => expect(observer.getCurrentResult().data).toBeUndefined());
    expect(queryFn).toHaveBeenCalledTimes(1);

    owner = next;
    signInAs(next, 300);
    void store.getState().resyncSession();
    await eventually(() => expect(pendingLookups).toHaveLength(2));
    pendingLookups[1]?.({ user: account(next), error: null });
    await eventually(() => expect(store.getState().user?.id).toBe(next));

    await eventually(() => expect(observer.getCurrentResult().data).toBe(`data of ${next}`));
    expect(queryFn).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it('lets an account that signs in during the sweep resolve only after it', async () => {
    const store = await loadSignedInAs('user_a');
    const { useChatStore } = await import('../web-chat-store');
    useChatStore.getState().parkBlockedSend('fp-a', 'secret text of A');
    const storedAtLookup: Array<Record<string, string> | undefined> = [];
    mocks.getCurrentUser.mockImplementation(() => {
      storedAtLookup.push(storedParkedSends());
      return new Promise<AuthResponse>((resolve) => pendingLookups.push(resolve));
    });

    signOutCookies();
    const sweep = store.getState().resyncSession();
    signInAs('user_b', 300);
    const resolution = store.getState().resyncSession();
    await sweep;
    await eventually(() => expect(pendingLookups).toHaveLength(2));
    pendingLookups[1]?.({ user: account('user_b'), error: null });
    await resolution;

    expect(storedAtLookup).toEqual([undefined]);
    expect(store.getState().user?.id).toBe('user_b');
    useChatStore.getState().parkBlockedSend('fp-b', 'queued text of B');
    await settle();
    expect(storedParkedSends()).toEqual({ 'fp-b': 'queued text of B' });
    expect(localStorage.getItem(SCOPE_KEY)).toBe('user_b/personal');
  });
});

describe('a session whose cookies are not yet the ones of a sign-out', () => {
  it('keeps what the account saved while the session token is there without the client cookie', async () => {
    const store = await loadSignedInAs('user_a');
    const { useChatStore } = await import('../web-chat-store');
    useChatStore.getState().parkBlockedSend('fp-a', 'secret text of A');

    dropClientCookieOnly();
    await store.getState().resyncSession();
    await vi.dynamicImportSettled();
    await settle();

    expect(store.getState().user).toBeNull();
    expect(storedParkedSends()).toEqual({ 'fp-a': 'secret text of A' });
    expect(localStorage.getItem(SCOPE_KEY)).toBe('user_a/personal');
  });

  it('keeps what the account saved while the client cookie of this instance is still live', async () => {
    const store = await loadSignedInAs('user_a');
    const { useChatStore } = await import('../web-chat-store');
    useChatStore.getState().parkBlockedSend('fp-a', 'secret text of A');

    // Clerk also writes each cookie with a suffix of its instance and prefers that one.
    document.cookie = '__client_uat_instance=100; path=/';
    signOutCookies();
    const check = store.getState().resyncSession();
    // A live client cookie is a session: it is looked up, not shown as signed out.
    await eventually(() => expect(pendingLookups).toHaveLength(2));
    pendingLookups[1]?.({ user: account('user_a'), error: null });
    await check;
    await vi.dynamicImportSettled();
    await settle();
    document.cookie = '__client_uat_instance=; Max-Age=0; path=/';

    expect(store.getState().user?.id).toBe('user_a');
    expect(storedParkedSends()).toEqual({ 'fp-a': 'secret text of A' });
  });

  it('drops what the account saved once the session token goes too', async () => {
    const store = await loadSignedInAs('user_a');
    const { useChatStore } = await import('../web-chat-store');
    useChatStore.getState().parkBlockedSend('fp-a', 'secret text of A');
    dropClientCookieOnly();
    await store.getState().resyncSession();

    signOutCookies();
    await store.getState().resyncSession();

    expect(useChatStore.getState().parkedSendsByFingerprint).toEqual({});
    expect(storedParkedSends() ?? {}).toEqual({});
    expect(localStorage.getItem(SCOPE_KEY)).toBeNull();
  });

  it('keeps the account and what it saved when the client cookie comes back', async () => {
    const store = await loadSignedInAs('user_a');
    const { useChatStore } = await import('../web-chat-store');
    useChatStore.getState().parkBlockedSend('fp-a', 'secret text of A');
    dropClientCookieOnly();
    await store.getState().resyncSession();

    signInAs('user_a', 400);
    void store.getState().resyncSession();
    await eventually(() => expect(pendingLookups).toHaveLength(2));
    pendingLookups[1]?.({ user: account('user_a'), error: null });
    await eventually(() => expect(store.getState().user?.id).toBe('user_a'));
    await settle();

    expect(useChatStore.getState().parkedSendsByFingerprint).toEqual({
      'fp-a': 'secret text of A',
    });
    expect(storedParkedSends()).toEqual({ 'fp-a': 'secret text of A' });
  });

  it('keeps what a visitor saved here after a sign-out that left the session token behind', async () => {
    const store = await loadSignedInAs('user_a');
    mocks.logout.mockImplementationOnce(async () => {
      dropClientCookieOnly();
      return { error: null };
    });
    await store.getState().logout();
    await store.getState().resyncSession();
    localStorage.setItem(VISITOR_DRAFT_KEY, 'a visitor draft');

    signOutCookies();
    await store.getState().resyncSession();
    await vi.dynamicImportSettled();
    await settle();

    expect(localStorage.getItem(VISITOR_DRAFT_KEY)).toBe('a visitor draft');
  });

  it('keeps what a visitor saved when the page loads with only a session token left', async () => {
    signInAs('user_a', 100);
    dropClientCookieOnly();
    localStorage.setItem(VISITOR_DRAFT_KEY, 'a visitor draft');
    const { useAuthStore } = await import('../authentication-store');
    await eventually(() => expect(useAuthStore.getState().initialized).toBe(true));

    signOutCookies();
    await useAuthStore.getState().resyncSession();
    await vi.dynamicImportSettled();
    await settle();

    expect(localStorage.getItem(VISITOR_DRAFT_KEY)).toBe('a visitor draft');
  });

  it('drops what an ended session left saved when the page loads after it, and only once', async () => {
    localStorage.setItem(SCOPE_KEY, 'user_a/personal');
    localStorage.setItem(
      CHAT_KEY,
      JSON.stringify({
        state: {
          parkedSendsByFingerprint: { 'fp-a': 'secret text of A' },
          parkedSendCreatedAtByFingerprint: { 'fp-a': Date.now() },
        },
        version: 5,
      }),
    );
    const { useAuthStore } = await import('../authentication-store');
    const { useChatStore } = await import('../web-chat-store');
    await eventually(() => expect(localStorage.getItem(SCOPE_KEY)).toBeNull());
    await vi.dynamicImportSettled();
    await settle();

    expect(useChatStore.getState().parkedSendsByFingerprint).toEqual({});
    expect(storedParkedSends() ?? {}).toEqual({});

    localStorage.setItem(VISITOR_DRAFT_KEY, 'a visitor draft');
    sessionStorage.setItem('agi.tab-state', 'a visitor tab');
    useAuthStore.getState().reset();
    await useAuthStore.getState().resyncSession();
    await vi.dynamicImportSettled();
    await settle();

    expect(localStorage.getItem(VISITOR_DRAFT_KEY)).toBe('a visitor draft');
    expect(sessionStorage.getItem('agi.tab-state')).toBe('a visitor tab');
    expect(mocks.getCurrentUser).not.toHaveBeenCalled();
  });
});

describe('a tab that writes for the account after another tab signed out', () => {
  it('leaves nothing it wrote for the account and keeps what a visitor saved from the other tab', async () => {
    const store = await loadSignedInAs('user_a');
    const { useChatStore } = await import('../web-chat-store');
    useChatStore.getState().parkBlockedSend('fp-a', 'secret text of A');

    otherTabSweeps();
    writeFromOtherTab(VISITOR_DRAFT_KEY, 'a visitor draft');
    // This tab has not seen the sign-out yet and goes on writing for A.
    useChatStore.getState().parkBlockedSend('fp-late', 'late text of A');
    localStorage.setItem('agi-composer-draft:v2:late-tab:new', 'late draft of A');
    localStorage.setItem('agi.sidebar.unreadConversationIds', '["conversation-of-a"]');
    expect(storedParkedSends()).toMatchObject({ 'fp-late': 'late text of A' });

    signOutCookies();
    await store.getState().resyncSession();
    await vi.dynamicImportSettled();
    await settle();

    expect(store.getState().user).toBeNull();
    expect(useChatStore.getState().parkedSendsByFingerprint).toEqual({});
    expect(storedParkedSends() ?? {}).toEqual({});
    expect(localStorage.getItem('agi-composer-draft:v2:late-tab:new')).toBeNull();
    expect(localStorage.getItem('agi.sidebar.unreadConversationIds')).toBeNull();
    expect(localStorage.getItem(VISITOR_DRAFT_KEY)).toBe('a visitor draft');
  });

  it('keeps a visitor entry of an account store saved from the other tab, without loading it', async () => {
    const store = await loadSignedInAs('user_a');
    const { useChatStore } = await import('../web-chat-store');
    useChatStore.getState().parkBlockedSend('fp-a', 'secret text of A');

    otherTabSweeps();
    const visitorEntry = JSON.stringify({
      state: {
        parkedSendsByFingerprint: { 'fp-visitor': 'visitor text' },
        parkedSendCreatedAtByFingerprint: { 'fp-visitor': 1 },
      },
      version: 5,
    });
    writeFromOtherTab(CHAT_KEY, visitorEntry);

    signOutCookies();
    await store.getState().resyncSession();
    await vi.dynamicImportSettled();
    await settle();

    expect(localStorage.getItem(CHAT_KEY)).toBe(visitorEntry);
    expect(useChatStore.getState().parkedSendsByFingerprint).toEqual({});
  });

  it('drops its own entry when another tab still on the account put it back', async () => {
    const store = await loadSignedInAs('user_a');
    const { useChatStore } = await import('../web-chat-store');
    otherTabSweeps();
    useChatStore.getState().parkBlockedSend('fp-late', 'late text of A');
    const ownEntry = localStorage.getItem(CHAT_KEY);
    expect(ownEntry).toContain('late text of A');

    // Another late tab swept first: its reset wrote its defaults, then it put back what it took for a visitor's.
    writeFromOtherTab(CHAT_KEY, JSON.stringify({ state: {}, version: 5 }));
    writeFromOtherTab(CHAT_KEY, ownEntry);

    signOutCookies();
    await store.getState().resyncSession();
    await vi.dynamicImportSettled();
    await settle();

    expect(JSON.stringify(storedParkedSends() ?? {})).not.toContain('late text of A');
    expect(useChatStore.getState().parkedSendsByFingerprint).toEqual({});
  });

  it('does not keep a visitor entry that this tab wrote over for the account', async () => {
    const store = await loadSignedInAs('user_a');
    const { useChatStore } = await import('../web-chat-store');

    otherTabSweeps();
    writeFromOtherTab(
      CHAT_KEY,
      JSON.stringify({
        state: {
          parkedSendsByFingerprint: { 'fp-visitor': 'visitor text' },
          parkedSendCreatedAtByFingerprint: { 'fp-visitor': Date.now() },
        },
        version: 5,
      }),
    );
    useChatStore.getState().parkBlockedSend('fp-late', 'late text of A');

    signOutCookies();
    await store.getState().resyncSession();
    await vi.dynamicImportSettled();
    await settle();

    expect(useChatStore.getState().parkedSendsByFingerprint).toEqual({});
    expect(JSON.stringify(storedParkedSends() ?? {})).not.toContain('late text of A');
  });
});

describe('a switch whose next session ends while the previous account is still being dropped', () => {
  it('keeps no query answer of the previous account when the next session settles after a handshake', async () => {
    const store = await loadSignedInAs('user_a');
    let owner = 'user_a';
    const queryFn = vi.fn(async () => `data of ${owner}`);
    const { observer, unsubscribe } = await watchAccountData(queryFn);
    await eventually(() => expect(observer.getCurrentResult().data).toBe('data of user_a'));

    owner = 'user_b';
    signInAs('user_b', 200);
    const switching = store.getState().resyncSession();
    // The client cookie drops while B's token stays, then comes back.
    dropClientCookieOnly();
    await store.getState().resyncSession();
    await switching;
    await vi.dynamicImportSettled();
    await settle();
    expect(queryFn).toHaveBeenCalledTimes(1);

    signInAs('user_b', 300);
    void store.getState().resyncSession();
    await eventually(() => expect(pendingLookups.length).toBeGreaterThanOrEqual(2));
    pendingLookups.at(-1)?.({ user: account('user_b'), error: null });
    await eventually(() => expect(store.getState().user?.id).toBe('user_b'));

    await eventually(() => expect(observer.getCurrentResult().data).toBe('data of user_b'));
    expect(queryFn).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it('reads nothing without a session and leaves nothing of the next account behind', async () => {
    const store = await loadSignedInAs('user_a');
    const queryFn = vi.fn(async () => 'data of the account');
    const { observer, unsubscribe } = await watchAccountData(queryFn);
    await eventually(() => expect(observer.getCurrentResult().data).toBe('data of the account'));

    // Another tab switched to B first, and B parked a message there.
    writeFromOtherTab(SCOPE_KEY, 'user_b/personal');
    writeFromOtherTab(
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
    const switching = store.getState().resyncSession();
    signOutCookies();
    await store.getState().resyncSession();
    await switching;
    await vi.dynamicImportSettled();
    await settle();

    expect(store.getState().user).toBeNull();
    expect(storedParkedSends() ?? {}).toEqual({});
    expect(queryFn).toHaveBeenCalledTimes(1);

    signInAs('user_b', 300);
    void store.getState().resyncSession();
    await eventually(() => expect(pendingLookups.length).toBeGreaterThanOrEqual(2));
    pendingLookups.at(-1)?.({ user: account('user_b'), error: null });
    await eventually(() => expect(store.getState().user?.id).toBe('user_b'));
    await eventually(() => expect(queryFn).toHaveBeenCalledTimes(2));
    unsubscribe();
  });
});

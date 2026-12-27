import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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
const SETTINGS_KEY = 'agiworkforce-web-settings';
const CHAT_SETTINGS_KEY = 'chat-settings-store';
const MEMORY_KEY = 'agi-memory-store-v1';
const UNREAD_KEY = 'agi.sidebar.unreadConversationIds';
const LATE_DRAFT_KEY = 'agi-composer-draft:v2:late-tab:new';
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

/** A step of the switch loads modules, which a busy machine does not do within the usual second. */
const eventually = (check: () => void) => vi.waitFor(check, { timeout: 30_000 });

vi.setConfig({ testTimeout: 60_000 });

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

function chatEntry(parked: Record<string, string>): string {
  const createdAt = Object.fromEntries(Object.keys(parked).map((key) => [key, Date.now()]));
  return JSON.stringify({
    state: { parkedSendsByFingerprint: parked, parkedSendCreatedAtByFingerprint: createdAt },
    version: 5,
  });
}

function storedState(key: string): Record<string, unknown> | null {
  const raw = localStorage.getItem(key);
  return raw ? (JSON.parse(raw) as { state: Record<string, unknown> }).state : null;
}

function everythingStored(): string {
  const entries: Record<string, string | null> = {};
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key !== null) entries[key] = localStorage.getItem(key);
  }
  return JSON.stringify(entries);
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

describe('a tab still on the previous account that writes after another tab switched', () => {
  it('carries none of its late writes into the next account and loads what the next account saved', async () => {
    const store = await loadSignedInAs('user_a');
    const { useChatStore } = await import('../web-chat-store');
    useChatStore.getState().parkBlockedSend('fp-a', 'secret text of A');

    // Another tab switched to B: it swept, recorded B, and B parked a message there.
    otherTabSweeps();
    writeFromOtherTab(SCOPE_KEY, 'user_b/personal');
    writeFromOtherTab(CHAT_KEY, chatEntry({ 'fp-b': 'queued text of B' }));
    // This tab has not seen the switch yet and goes on writing for A.
    useChatStore.getState().parkBlockedSend('fp-late', 'late text of A');
    localStorage.setItem(LATE_DRAFT_KEY, 'late draft of A');
    localStorage.setItem(UNREAD_KEY, '["conversation-of-a"]');

    signInAs('user_b', 200);
    void store.getState().resyncSession();
    await eventually(() => expect(pendingLookups).toHaveLength(2));
    pendingLookups[1]?.({ user: account('user_b'), error: null });
    await eventually(() => expect(store.getState().user?.id).toBe('user_b'));
    await settle();

    expect(useChatStore.getState().parkedSendsByFingerprint).toEqual({
      'fp-b': 'queued text of B',
    });
    expect(storedState(CHAT_KEY)?.['parkedSendsByFingerprint']).toEqual({
      'fp-b': 'queued text of B',
    });
    expect(everythingStored()).not.toContain('of A');
    expect(localStorage.getItem(SCOPE_KEY)).toBe('user_b/personal');
  });

  it('keeps without loading what was saved before the next account was recorded', async () => {
    const store = await loadSignedInAs('user_a');
    const { useChatStore } = await import('../web-chat-store');

    // Another tab's session ended (sweep, no scope left) and a visitor parked a message there.
    otherTabSweeps();
    const visitorEntry = chatEntry({ 'fp-visitor': 'visitor text' });
    writeFromOtherTab(CHAT_KEY, visitorEntry);
    useChatStore.getState().parkBlockedSend('fp-late', 'late text of A');

    signInAs('user_b', 200);
    void store.getState().resyncSession();
    await eventually(() => expect(pendingLookups).toHaveLength(2));
    pendingLookups[1]?.({ user: account('user_b'), error: null });
    await eventually(() => expect(store.getState().user?.id).toBe('user_b'));
    await settle();

    expect(useChatStore.getState().parkedSendsByFingerprint).toEqual({});
    expect(localStorage.getItem(CHAT_KEY)).toBe(visitorEntry);
    expect(everythingStored()).not.toContain('late text of A');
  });

  it('keeps without loading what a visitor saved before another tab recorded the next account', async () => {
    const store = await loadSignedInAs('user_a');
    const { useChatStore } = await import('../web-chat-store');
    const { useUnreadConversationsStore } = await import('../unread-conversations-store');

    // Another tab's session ended, a visitor saved there, then B signed in there.
    otherTabSweeps();
    const visitorEntry = chatEntry({ 'fp-visitor': 'visitor text' });
    writeFromOtherTab(CHAT_KEY, visitorEntry);
    writeFromOtherTab(UNREAD_KEY, '["conversation-of-the-visitor"]');
    writeFromOtherTab(SCOPE_KEY, 'user_b/personal');

    signInAs('user_b', 200);
    void store.getState().resyncSession();
    await eventually(() => expect(pendingLookups).toHaveLength(2));
    pendingLookups[1]?.({ user: account('user_b'), error: null });
    await eventually(() => expect(store.getState().user?.id).toBe('user_b'));
    await settle();

    expect(useChatStore.getState().parkedSendsByFingerprint).toEqual({});
    expect(useUnreadConversationsStore.getState().ids.size).toBe(0);
    expect(localStorage.getItem(CHAT_KEY)).toBe(visitorEntry);
    expect(localStorage.getItem(UNREAD_KEY)).toBe('["conversation-of-the-visitor"]');
  });

  it('loads the newest settings another tab saved for the next account while this tab was switching', async () => {
    const store = await loadSignedInAs('user_a');
    const { useSettingsStore } = await import('../web-settings-store');
    useSettingsStore.getState().setChatTextSize('large');

    otherTabSweeps();
    writeFromOtherTab(SCOPE_KEY, 'user_b/personal');
    writeFromOtherTab(
      SETTINGS_KEY,
      JSON.stringify({ state: { chatTextSize: 'small', appearanceOwner: 'user_b' }, version: 0 }),
    );

    signInAs('user_b', 200);
    void store.getState().resyncSession();
    // The other tab saves B's settings again while this tab is still dropping A.
    const newest = JSON.stringify({
      state: { chatTextSize: 'default', chatFont: 'serif', appearanceOwner: 'user_b' },
      version: 0,
    });
    writeFromOtherTab(SETTINGS_KEY, newest);

    await eventually(() => expect(pendingLookups).toHaveLength(2));
    pendingLookups[1]?.({ user: account('user_b'), error: null });
    await eventually(() => expect(store.getState().user?.id).toBe('user_b'));
    await settle();

    expect(localStorage.getItem(SETTINGS_KEY)).toBe(newest);
    expect(useSettingsStore.getState()).toMatchObject({
      chatTextSize: 'default',
      chatFont: 'serif',
      appearanceOwner: 'user_b',
    });
  });
});

describe('a switch whose next session ends while the previous account is still being dropped', () => {
  const settingsOfB = JSON.stringify({
    state: { chatTextSize: 'small', appearanceOwner: 'user_b', note: 'settings of B' },
    version: 0,
  });
  const chatSettingsOfB = JSON.stringify({
    state: {
      profile: {
        fullName: 'B',
        nickname: 'nick of B',
        workType: '',
        personalPreferences: '',
        email: 'b@example.com',
        plan: 'max',
      },
      language: 'en-US',
    },
    version: 1,
  });
  const memoryOfB = JSON.stringify({
    state: { facts: [{ id: 'f', content: 'fact of B', createdAt: 1 }] },
    version: 0,
  });

  it.each([
    ['while the switch is still running', 'concurrent'],
    ['after the switch is done', 'sequential'],
  ] as const)('leaves nothing of the next account in any store %s', async (_, order) => {
    const store = await loadSignedInAs('user_a');
    const { useChatStore } = await import('../web-chat-store');
    const { useSettingsStore } = await import('../web-settings-store');
    const { useMemoryStore, useChatSettingsStore } = await import('@agiworkforce/unified-chat');

    otherTabSweeps();
    writeFromOtherTab(SCOPE_KEY, 'user_b/personal');
    writeFromOtherTab(CHAT_KEY, chatEntry({ 'fp-b': 'queued text of B' }));
    writeFromOtherTab(SETTINGS_KEY, settingsOfB);
    writeFromOtherTab(CHAT_SETTINGS_KEY, chatSettingsOfB);
    writeFromOtherTab(MEMORY_KEY, memoryOfB);

    signInAs('user_b', 200);
    const switching = store.getState().resyncSession();
    if (order === 'sequential') {
      await eventually(() => expect(pendingLookups).toHaveLength(2));
      await settle();
    }
    signOutCookies();
    await store.getState().resyncSession();
    // B's lookup answers late; the ended session keeps it out.
    pendingLookups[1]?.({ user: account('user_b'), error: null });
    await switching;
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle();

    expect(store.getState().user).toBeNull();
    const stored = everythingStored();
    for (const text of ['queued text of B', 'settings of B', 'nick of B', 'fact of B']) {
      expect(stored).not.toContain(text);
    }
    expect(useChatStore.getState().parkedSendsByFingerprint).toEqual({});
    expect(useSettingsStore.getState().chatTextSize).toBe('default');
    expect(useSettingsStore.getState().appearanceOwner).not.toBe('user_b');
    expect(JSON.stringify(useMemoryStore.getState().facts)).not.toContain('fact of B');
    expect(useChatSettingsStore.getState().profile.nickname).not.toBe('nick of B');
  });
});

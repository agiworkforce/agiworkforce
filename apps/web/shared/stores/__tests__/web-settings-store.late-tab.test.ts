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
vi.mock('@/lib/clerk-session', async (importOriginal) => ({
  ...(await importOriginal<ClerkSessionModule>()),
  subscribeToClerkSessionChange: () => () => undefined,
}));
vi.mock('@/features/notifications/lib/web-push-client', async (importOriginal) => ({
  ...(await importOriginal<WebPushClientModule>()),
  disableWebPush: vi.fn(async () => true),
}));

const SCOPE_KEY = 'agi.cache-scope';
const SETTINGS_KEY = 'agiworkforce-web-settings';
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

async function loadSignedInAs(subject: string) {
  signInAs(subject, 100);
  const { useAuthStore } = await import('../authentication-store');
  await eventually(() => expect(pendingLookups).toHaveLength(1));
  pendingLookups[0]?.({ user: account(subject), error: null });
  await eventually(() => expect(useAuthStore.getState().user?.id).toBe(subject));
  return useAuthStore;
}

function storedSettings(): Record<string, unknown> | null {
  const raw = localStorage.getItem(SETTINGS_KEY);
  return raw ? (JSON.parse(raw) as { state: Record<string, unknown> }).state : null;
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

function savedByAnotherTab(state: Record<string, unknown>): void {
  writeFromOtherTab(SETTINGS_KEY, JSON.stringify({ state, version: 0 }));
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

describe('the settings store in a tab that sees the account change after another tab', () => {
  it('keeps what the next account saved from the other tab and reads it into this tab', async () => {
    const store = await loadSignedInAs('user_a');
    const { useSettingsStore } = await import('../web-settings-store');
    useSettingsStore.setState({
      accentColor: 'green',
      chatTextSize: 'large',
      appearanceOwner: 'user_a',
    });
    expect(storedSettings()).toMatchObject({ accentColor: 'green', appearanceOwner: 'user_a' });

    // Another tab switched to B first, and B's settings are saved there.
    writeFromOtherTab(SCOPE_KEY, 'user_b/personal');
    savedByAnotherTab({ accentColor: 'rose', chatTextSize: 'small', appearanceOwner: 'user_b' });

    signInAs('user_b', 200);
    void store.getState().resyncSession();
    await eventually(() => expect(pendingLookups).toHaveLength(2));
    pendingLookups[1]?.({ user: account('user_b'), error: null });
    await eventually(() => expect(store.getState().user?.id).toBe('user_b'));

    expect(storedSettings()).toEqual({
      accentColor: 'rose',
      chatTextSize: 'small',
      appearanceOwner: 'user_b',
    });
    expect(useSettingsStore.getState()).toMatchObject({
      accentColor: 'rose',
      chatTextSize: 'small',
      appearanceOwner: 'user_b',
    });
  });

  it('keeps what a visitor saved after another tab signed out and drops the account values', async () => {
    const store = await loadSignedInAs('user_a');
    const { useSettingsStore } = await import('../web-settings-store');
    useSettingsStore.setState({ accentColor: 'green', appearanceOwner: 'user_a' });

    // Another tab signed out first, which swept the shared storage, and a visitor picked a size there.
    otherTabSweeps();
    savedByAnotherTab({ chatTextSize: 'large', appearanceOwner: null });
    signOutCookies();
    await store.getState().resyncSession();

    expect(store.getState().user).toBeNull();
    expect(storedSettings()).toEqual({ chatTextSize: 'large', appearanceOwner: null });
    expect(useSettingsStore.getState().accentColor).toBe('default');
    expect(useSettingsStore.getState().appearanceOwner).not.toBe('user_a');
  });
});

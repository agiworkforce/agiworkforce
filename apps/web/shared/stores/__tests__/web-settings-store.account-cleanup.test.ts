import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useSettingsStore } from '@shared/stores/web-settings-store';

type ClerkSessionModule = typeof import('@/lib/clerk-session');

vi.mock('@shared/services/authentication-manager', () => ({
  authService: {
    getCurrentUser: vi.fn(async () => ({ user: null, error: 'signed out' })),
    logout: vi.fn(async () => ({ error: null })),
    isSessionSuperseded: vi.fn(() => false),
  },
}));
vi.mock('@/lib/clerk-session', async (importOriginal) => ({
  ...(await importOriginal<ClerkSessionModule>()),
  subscribeToClerkSessionChange: () => () => undefined,
}));

let cleanupAllStores: typeof import('@shared/stores/authentication-store').cleanupAllStores;
let applyCacheScope: typeof import('@shared/stores/authentication-store').applyCacheScope;

beforeAll(async () => {
  ({ cleanupAllStores, applyCacheScope } = await import('@shared/stores/authentication-store'));
}, 60_000);

beforeEach(() => {
  window.localStorage.clear();
  useSettingsStore.setState(useSettingsStore.getInitialState(), true);
});

describe('the settings store when the account leaves', () => {
  it('forgets the previous account values in memory and marks them as nobody here chose them', async () => {
    const initial = useSettingsStore.getInitialState();
    useSettingsStore.setState({
      accentColor: 'rose',
      chatTextSize: 'large',
      hiddenNavIds: ['projects'],
      disabledShortcutIds: ['new-chat'],
      customCommands: [{ id: 'c', name: 'standup', description: '', template: 'x' }],
      customCommandsOwner: 'user_a',
      appearanceOwner: 'user_a',
    });

    await cleanupAllStores();

    const state = useSettingsStore.getState();
    expect(state).toMatchObject({
      accentColor: initial.accentColor,
      chatTextSize: initial.chatTextSize,
      hiddenNavIds: [],
      disabledShortcutIds: [],
      customCommands: [],
      customCommandsOwner: null,
    });
    expect(state.appearanceOwner).not.toBeNull();
    expect(state.appearanceOwner).not.toBe('user_a');
    expect(window.localStorage.getItem('agiworkforce-web-settings')).toBeNull();
  }, 60_000);

  it('leaves a visitor picks alone on the first sign-in this device records', async () => {
    window.localStorage.removeItem('agi.cache-scope');
    useSettingsStore.setState({ chatTextSize: 'large', appearanceOwner: null });

    await expect(applyCacheScope({ accountId: 'user_b' })).resolves.toBe(false);

    expect(useSettingsStore.getState()).toMatchObject({
      chatTextSize: 'large',
      appearanceOwner: null,
    });
  }, 60_000);
});

import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useSettingsStore } from '@shared/stores/web-settings-store';
import { languageRequests } from './i18n-language-requests';

const session = { isLoaded: true, isSignedIn: true, userId: 'user_a' };
const themeState = { theme: 'system', setTheme: vi.fn() };
const languageRequested = languageRequests();
const i18nInstance = {
  language: 'en',
  changeLanguage: vi.fn(async (code: string) => languageRequested.announce(code)),
  on: languageRequested.on,
  off: languageRequested.off,
};

const ACCOUNTS: Record<string, Record<string, unknown>> = {
  user_a: {
    appearance: { accentColor: 'green', textSize: 'large' },
    language: { locale: 'en' },
    custom_commands: {
      commands: [{ id: 'command-a', name: 'standup-a', description: 'A', template: 'A only' }],
    },
  },
  user_b: {},
};

const requests: Array<{ user: string; method: string; body: unknown }> = [];
const held: { release: (() => void) | null; holdNextRead: boolean } = {
  release: null,
  holdNextRead: false,
};

vi.mock('@/lib/identity/client', () => ({ useSession: () => session }));
vi.mock('@shared/hooks/useAppTheme', () => ({ useAppTheme: () => themeState }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: i18nInstance }) }));
vi.mock('@/app/i18n/index', () => ({
  SUPPORTED_LANGUAGES: [{ code: 'en' }],
  selectableLanguageOrDefault: () => 'en',
  startupLanguageSettled: Promise.resolve(),
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getCsrfToken: vi.fn(async () => 'test-csrf-token'),
  addCsrfHeaders: vi.fn(async (headers: Record<string, string>) => headers),
}));

const { CloudSettingsSync } = await import('@/features/settings/components/CloudSettingsSync');
const { forgetPreferencesAccount } = await import('@/app/settings/_lib/preferences-client');
const { useCloudSettingsSyncStatusStore } =
  await import('@/features/settings/lib/cloud-settings-sync-status');

async function settle() {
  await act(async () => {
    for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
    vi.advanceTimersByTime(500);
    for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  window.localStorage.clear();
  useSettingsStore.setState(useSettingsStore.getInitialState(), true);
  useCloudSettingsSyncStatusStore.getState().setStatus(null, null);
  // The preferences snapshot lives in the module for a minute; a case must not read the last one's.
  forgetPreferencesAccount();
  requests.length = 0;
  held.release = null;
  held.holdNextRead = false;
  session.userId = 'user_a';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      const user = session.userId;
      const method = init?.method ?? 'GET';
      requests.push({ user, method, body: init?.body ? JSON.parse(String(init.body)) : null });
      const body = method === 'GET' ? { settings: ACCOUNTS[user], version: null } : {};
      if (method === 'GET' && held.holdNextRead) {
        held.holdNextRead = false;
        await new Promise<void>((resolve) => {
          held.release = resolve;
        });
      }
      return new Response(JSON.stringify(body), { status: 200 });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the next account read within a minute of the previous one', () => {
  it('reads the next account instead of answering from the previous account cache', async () => {
    const view = render(<CloudSettingsSync />);
    await settle();
    expect(useSettingsStore.getState().customCommands.map((command) => command.id)).toEqual([
      'command-a',
    ]);

    session.userId = 'user_b';
    view.rerender(<CloudSettingsSync />);
    await settle();
    await settle();

    expect(requests.filter((request) => request.method === 'GET').at(-1)?.user).toBe('user_b');
    expect(useSettingsStore.getState().customCommands).toEqual([]);
    expect(useSettingsStore.getState().accentColor).toBe('default');
    expect(requests.filter((request) => request.method !== 'GET')).toEqual([]);
    view.unmount();
  });

  it('reads the next account again when the account cleanup aborts its first read', async () => {
    const view = render(<CloudSettingsSync />);
    await settle();
    expect(requests.filter((request) => request.method === 'GET').map(({ user }) => user)).toEqual([
      'user_a',
    ]);
    expect(useSettingsStore.getState().customCommands.map((command) => command.id)).toEqual([
      'command-a',
    ]);

    held.holdNextRead = true;
    session.userId = 'user_b';
    view.rerender(<CloudSettingsSync />);
    await settle();
    expect(held.release).toBeTypeOf('function');

    await act(async () => {
      forgetPreferencesAccount();
      held.release?.();
    });
    await settle();
    await settle();

    expect(useCloudSettingsSyncStatusStore.getState().error).toBeNull();
    expect(requests.filter((request) => request.method === 'GET').at(-1)?.user).toBe('user_b');
    expect(useSettingsStore.getState().customCommands).toEqual([]);

    act(() => {
      useSettingsStore.getState().setChatTextSize('small');
    });
    await settle();
    expect(requests.filter((request) => request.method === 'PUT')).toEqual([
      {
        user: 'user_b',
        method: 'PUT',
        body: { namespace: 'appearance', patch: { textSize: 'small' } },
      },
    ]);
    view.unmount();
  });
});

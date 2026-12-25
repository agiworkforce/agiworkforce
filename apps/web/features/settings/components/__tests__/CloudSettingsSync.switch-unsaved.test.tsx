import { act, render } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { savePreferenceNamespace } from '@/app/settings/_lib/preferences-client';
import { useCloudSettingsSyncStatusStore } from '@/features/settings/lib/cloud-settings-sync-status';
import { useSettingsStore, type CustomCommand } from '@shared/stores/web-settings-store';
import { languageRequests } from './i18n-language-requests';

type PreferencesClientModule = typeof import('@/app/settings/_lib/preferences-client');
type LanguagesModule = typeof import('@agiworkforce/i18n/languages');
type ClerkSessionModule = typeof import('@/lib/clerk-session');
type ClientCsrfModule = typeof import('@/lib/client/csrf');
type IdentityClientModule = typeof import('@/lib/identity/client');

const session = { isLoaded: true, isSignedIn: true, userId: 'user_a' };
const themeState = {
  theme: 'system',
  setTheme: vi.fn((next: string) => {
    themeState.theme = next;
  }),
};
const languageRequested = languageRequests();
const i18nInstance = {
  language: 'en',
  changeLanguage: vi.fn(async (code: string) => {
    languageRequested.announce(code);
    i18nInstance.language = code;
  }),
  on: languageRequested.on,
  off: languageRequested.off,
};

const saved = vi.hoisted(() => ({
  calls: [] as Array<{ user: string; namespace: string; patch: Record<string, unknown> }>,
  accounts: {} as Record<string, Record<string, Record<string, unknown>>>,
  cookieGone: false,
}));

vi.mock('@/app/settings/_lib/preferences-client', async (importOriginal) => ({
  ...(await importOriginal<PreferencesClientModule>()),
  invalidatePreferencesSnapshot: vi.fn(),
  fetchStoredPreferenceNamespace: vi.fn(async (namespace: string) => {
    if (saved.cookieGone) throw new Error('Not authenticated');
    return saved.accounts[session.userId]?.[namespace] ?? {};
  }),
  savePreferenceNamespace: vi.fn(async (namespace: string, patch: Record<string, unknown>) => {
    saved.calls.push({ user: session.userId, namespace, patch });
    return { version: null };
  }),
}));
vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<IdentityClientModule>()),
  useSession: () => session,
}));
vi.mock('@shared/hooks/useAppTheme', () => ({ useAppTheme: () => themeState }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: i18nInstance }) }));
vi.mock('@/app/i18n/index', async () => {
  const languages = await vi.importActual<LanguagesModule>('@agiworkforce/i18n/languages');
  return {
    SUPPORTED_LANGUAGES: languages.SUPPORTED_LANGUAGES,
    selectableLanguageOrDefault: languages.selectableLanguageOrDefault,
    startupLanguageSettled: Promise.resolve(),
  };
});
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ClientCsrfModule>()),
  getCsrfToken: vi.fn(async () => 'csrf'),
}));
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

const COMMAND_OF_A: CustomCommand = {
  id: 'command-a',
  name: 'standup-a',
  description: 'A only',
  template: 'Write the standup for team A',
};

const APPEARANCE_OF_A = {
  theme: 'dark',
  accentColor: 'green',
  font: 'serif',
  textSize: 'large',
  motion: 'reduced',
  highContrast: true,
  codeBlockWrap: true,
  codeTheme: 'github',
  sendWithEnter: false,
  followUpSuggestions: false,
  showModelName: true,
  followUpBehavior: 'steer',
  dictationEnabled: false,
  voiceSpeed: 'fast',
  hiddenNavIds: ['projects'],
};

let CloudSettingsSync: typeof import('@/features/settings/components/CloudSettingsSync').CloudSettingsSync;
let cleanupAllStores: typeof import('@shared/stores/authentication-store').cleanupAllStores;
let defaults: ReturnType<typeof useSettingsStore.getInitialState>;

beforeAll(async () => {
  ({ CloudSettingsSync } = await import('@/features/settings/components/CloudSettingsSync'));
  ({ cleanupAllStores } = await import('@shared/stores/authentication-store'));
  // The cleanup loads every account store; the first load must not happen under fake timers.
  await cleanupAllStores();
  defaults = useSettingsStore.getInitialState();
}, 60_000);

async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
    await vi.advanceTimersByTimeAsync(1_000);
  });
}

async function signedInAsA() {
  session.userId = 'user_a';
  const view = render(<CloudSettingsSync />);
  await settle();
  expect(useSettingsStore.getState()).toMatchObject({
    accentColor: 'green',
    chatTextSize: 'large',
    customCommands: [COMMAND_OF_A],
  });
  expect(themeState.theme).toBe('dark');
  expect(i18nInstance.language).toBe('es');
  saved.calls.length = 0;
  return view;
}

async function switchTo(view: ReturnType<typeof render>, userId: string): Promise<void> {
  session.userId = userId;
  view.rerender(<CloudSettingsSync />);
  await settle();
}

async function cleanup(): Promise<void> {
  await act(async () => {
    await cleanupAllStores();
  });
  await settle();
}

function writesInto(user: string) {
  return saved.calls.filter((call) => call.user === user);
}

function expectDefaultsExcept(overrides: Partial<typeof defaults>): void {
  const state = useSettingsStore.getState();
  const expected = { ...defaults, ...overrides };
  for (const field of [
    'accentColor',
    'chatFont',
    'chatTextSize',
    'motion',
    'highContrast',
    'codeBlockWrap',
    'codeTheme',
    'sendWithEnter',
    'followUpSuggestionsEnabled',
    'showModelName',
    'followUpBehavior',
    'dictationEnabled',
    'voiceSpeed',
    'hiddenNavIds',
    'customCommands',
  ] as const) {
    expect({ field, value: state[field] }).toEqual({ field, value: expected[field] });
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  useSettingsStore.setState(useSettingsStore.getInitialState(), true);
  useCloudSettingsSyncStatusStore.getState().setStatus(null, null);
  saved.calls.length = 0;
  saved.cookieGone = false;
  saved.accounts = {
    user_a: {
      appearance: { ...APPEARANCE_OF_A },
      language: { locale: 'es' },
      custom_commands: { commands: [COMMAND_OF_A] },
    },
    user_b: {},
  };
  session.isSignedIn = true;
  session.userId = 'user_a';
  themeState.theme = 'system';
  i18nInstance.language = 'en';
});

afterEach(() => {
  vi.useRealTimers();
});

describe('switching to an account that saved nothing', () => {
  it('saves nothing into B and shows the defaults when no cleanup runs', async () => {
    const view = await signedInAsA();

    await switchTo(view, 'user_b');
    await settle();

    expect(writesInto('user_b')).toEqual([]);
    expectDefaultsExcept({});
    expect(themeState.theme).toBe('system');
    expect(i18nInstance.language).toBe('en');
    view.unmount();
  });

  it('saves nothing into B when the cleanup lands before the session moves', async () => {
    const view = await signedInAsA();

    await cleanup();
    saved.calls.length = 0;
    await switchTo(view, 'user_b');
    await settle();

    expect(writesInto('user_b')).toEqual([]);
    expectDefaultsExcept({});
    expect(i18nInstance.language).toBe('en');
    view.unmount();
  });

  it('saves nothing into B when the cleanup lands after B is loaded', async () => {
    const view = await signedInAsA();

    await switchTo(view, 'user_b');
    await cleanup();
    await settle();

    expect(writesInto('user_b')).toEqual([]);
    expectDefaultsExcept({});
    expect(i18nInstance.language).toBe('en');
    view.unmount();
  });

  it('does not carry a change A made just before the switch into B', async () => {
    const view = await signedInAsA();

    act(() => {
      useSettingsStore.getState().setChatTextSize('small');
    });
    session.userId = 'user_b';
    view.rerender(<CloudSettingsSync />);
    await settle();
    await settle();

    expect(writesInto('user_b')).toEqual([]);
    expectDefaultsExcept({});
    view.unmount();
  });

  it('does not send a change A left pending into B when the page is hidden', async () => {
    const view = await signedInAsA();

    act(() => {
      useSettingsStore.getState().setChatTextSize('small');
    });
    session.userId = 'user_b';
    view.rerender(<CloudSettingsSync />);
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    await settle();

    expect(writesInto('user_b')).toEqual([]);
    view.unmount();
  });

  it('does not send a save that failed for A into B when it is retried after the switch', async () => {
    const view = await signedInAsA();
    vi.mocked(savePreferenceNamespace).mockRejectedValueOnce(new Error('offline'));

    act(() => {
      useSettingsStore.getState().setChatTextSize('small');
    });
    await settle();
    const retry = useCloudSettingsSyncStatusStore.getState().retry;
    expect(retry).toBeTypeOf('function');
    saved.calls.length = 0;

    await switchTo(view, 'user_b');
    await act(async () => {
      retry?.();
    });
    await settle();

    expect(writesInto('user_b')).toEqual([]);
    view.unmount();
  });

  it('saves a change the person makes once B is loaded, and only that', async () => {
    const view = await signedInAsA();
    await switchTo(view, 'user_b');

    act(() => {
      useSettingsStore.getState().setAccentColor('violet');
    });
    await settle();

    expect(writesInto('user_b')).toEqual([
      { user: 'user_b', namespace: 'appearance', patch: { accentColor: 'violet' } },
    ]);
    view.unmount();
  });
});

describe('switching to an account that saved some fields', () => {
  beforeEach(() => {
    saved.accounts['user_b'] = { appearance: { accentColor: 'rose', textSize: 'small' } };
  });

  it('shows what B saved, defaults for the rest, and saves nothing', async () => {
    const view = await signedInAsA();

    await switchTo(view, 'user_b');
    await settle();

    expect(writesInto('user_b')).toEqual([]);
    expectDefaultsExcept({ accentColor: 'rose', chatTextSize: 'small' });
    expect(themeState.theme).toBe('system');
    expect(i18nInstance.language).toBe('en');
    view.unmount();
  });

  it('saves nothing into B when the cleanup lands after B is loaded', async () => {
    const view = await signedInAsA();

    await switchTo(view, 'user_b');
    await cleanup();
    await settle();

    expect(writesInto('user_b')).toEqual([]);
    expectDefaultsExcept({ accentColor: 'rose', chatTextSize: 'small' });
    view.unmount();
  });

  it('keeps the language B saved and writes no language', async () => {
    saved.accounts['user_b'] = { language: { locale: 'en' } };
    const view = await signedInAsA();

    await switchTo(view, 'user_b');
    await settle();

    expect(i18nInstance.language).toBe('en');
    expect(writesInto('user_b')).toEqual([]);
    view.unmount();
  });
});

describe('one account, no switch', () => {
  it('still saves a real change after signing in', async () => {
    const view = await signedInAsA();

    act(() => {
      useSettingsStore.getState().setChatTextSize('small');
    });
    await settle();

    expect(writesInto('user_a')).toEqual([
      { user: 'user_a', namespace: 'appearance', patch: { textSize: 'small' } },
    ]);
    view.unmount();
  });
});

describe('signing out of A in this tab', () => {
  async function expectNothingOfAKept(): Promise<void> {
    expectDefaultsExcept({});
    expect(window.localStorage.getItem('agiworkforce-web-settings')).toBeNull();
    expect(saved.calls).toEqual([]);
  }

  it('keeps defaults when the cleanup lands after the tab reads signed out', async () => {
    const view = await signedInAsA();

    saved.cookieGone = true;
    session.isSignedIn = false;
    view.rerender(<CloudSettingsSync />);
    await settle();
    await cleanup();

    await expectNothingOfAKept();
    view.unmount();
  });

  it('keeps defaults when the cleanup lands before the tab reads signed out', async () => {
    const view = await signedInAsA();

    saved.cookieGone = true;
    await cleanup();
    session.isSignedIn = false;
    view.rerender(<CloudSettingsSync />);
    await settle();

    await expectNothingOfAKept();
    view.unmount();
  });

  it('does not save a pick made as a visitor after the sign-out into the next account', async () => {
    const view = await signedInAsA();
    saved.cookieGone = true;
    session.isSignedIn = false;
    view.rerender(<CloudSettingsSync />);
    await cleanup();

    act(() => {
      useSettingsStore.getState().setChatTextSize('small');
    });
    await settle();
    saved.cookieGone = false;
    session.isSignedIn = true;
    await switchTo(view, 'user_b');
    await settle();

    expect(writesInto('user_b')).toEqual([]);
    expectDefaultsExcept({});
    view.unmount();
  });
});

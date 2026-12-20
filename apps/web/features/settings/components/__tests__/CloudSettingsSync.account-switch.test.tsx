import { act, render } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useSettingsStore, type CustomCommand } from '@shared/stores/web-settings-store';
import { languageRequests } from './i18n-language-requests';

type PreferencesClientModule = typeof import('@/app/settings/_lib/preferences-client');
type LanguagesModule = typeof import('@agiworkforce/i18n/languages');
type ClerkSessionModule = typeof import('@/lib/clerk-session');
type ClientCsrfModule = typeof import('@/lib/client/csrf');
type IdentityClientModule = typeof import('@/lib/identity/client');

const session = { isLoaded: true, isSignedIn: true, userId: 'user_a' };
const themeState = { theme: 'system', setTheme: vi.fn() };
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
  calls: [] as Array<{ namespace: string; patch: Record<string, unknown> }>,
  accounts: {} as Record<string, Record<string, Record<string, unknown>>>,
}));

vi.mock('@/app/settings/_lib/preferences-client', async (importOriginal) => ({
  ...(await importOriginal<PreferencesClientModule>()),
  fetchStoredPreferenceNamespace: vi.fn(
    async (namespace: string) => saved.accounts[session.userId]?.[namespace] ?? {},
  ),
  savePreferenceNamespace: vi.fn(async (namespace: string, patch: Record<string, unknown>) => {
    saved.calls.push({ namespace, patch });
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
const COMMAND_OF_B: CustomCommand = {
  id: 'command-b',
  name: 'review-b',
  description: 'B only',
  template: 'Review the pull request for team B',
};

function storedAppearance(accentColor: string, textSize: string, codeBlockWrap: boolean) {
  return {
    theme: 'system',
    accentColor,
    font: 'default',
    textSize,
    motion: 'system',
    highContrast: false,
    codeBlockWrap,
    codeTheme: 'github',
    sendWithEnter: true,
    followUpSuggestions: true,
    showModelName: false,
    followUpBehavior: 'queue',
    dictationEnabled: true,
    voiceSpeed: 'normal',
    hiddenNavIds: [],
  };
}

let CloudSettingsSync: typeof import('@/features/settings/components/CloudSettingsSync').CloudSettingsSync;
let cleanupAllStores: typeof import('@shared/stores/authentication-store').cleanupAllStores;

beforeAll(async () => {
  ({ CloudSettingsSync } = await import('@/features/settings/components/CloudSettingsSync'));
  ({ cleanupAllStores } = await import('@shared/stores/authentication-store'));
  // The cleanup loads every account store; the first load must not happen under fake timers.
  await cleanupAllStores();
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
  saved.calls.length = 0;
  return view;
}

async function switchTo(view: ReturnType<typeof render>, userId: string): Promise<void> {
  session.userId = userId;
  view.rerender(<CloudSettingsSync />);
  await settle();
}

async function expectNothingOfAOrDefaultsSaved(): Promise<void> {
  // A debounced write from the last render lands one settle later.
  await settle();
  // B's commands were just read from B, so there is nothing to write back.
  expect(saved.calls.filter((call) => call.namespace === 'custom_commands')).toEqual([]);
  const ofB = storedAppearance('rose', 'small', true) as Record<string, unknown>;
  for (const { namespace, patch } of saved.calls) {
    if (namespace === 'appearance') {
      for (const [field, value] of Object.entries(patch)) expect(value).toEqual(ofB[field]);
      continue;
    }
    // A reads in English, which is also the default: only B's own language may reach B.
    expect({ namespace, patch }).toEqual({ namespace: 'language', patch: { locale: 'es' } });
  }
  expect(i18nInstance.language).toBe('es');
}

beforeEach(() => {
  vi.useFakeTimers();
  saved.calls.length = 0;
  saved.accounts = {
    user_a: {
      appearance: storedAppearance('green', 'large', false),
      language: { locale: 'en' },
      custom_commands: { commands: [COMMAND_OF_A] },
    },
    user_b: {
      appearance: storedAppearance('rose', 'small', true),
      language: { locale: 'es' },
      custom_commands: { commands: [COMMAND_OF_B] },
    },
  };
  session.isSignedIn = true;
  session.userId = 'user_a';
  i18nInstance.language = 'en';
});

afterEach(() => {
  vi.useRealTimers();
});

describe('cloud settings across an account switch', () => {
  it('saves nothing of A and no defaults into B when the cleanup lands before the session moves', async () => {
    const view = await signedInAsA();

    await act(async () => {
      await cleanupAllStores();
    });
    await settle();
    await switchTo(view, 'user_b');

    await expectNothingOfAOrDefaultsSaved();
    expect(useSettingsStore.getState()).toMatchObject({
      accentColor: 'rose',
      chatTextSize: 'small',
      customCommands: [COMMAND_OF_B],
    });
    view.unmount();
  });

  it('saves nothing of A and no defaults into B when the cleanup lands after B is loaded', async () => {
    const view = await signedInAsA();

    await switchTo(view, 'user_b');
    expect(useSettingsStore.getState()).toMatchObject({
      accentColor: 'rose',
      customCommands: [COMMAND_OF_B],
    });
    await act(async () => {
      await cleanupAllStores();
    });
    await settle();

    await expectNothingOfAOrDefaultsSaved();
    view.unmount();
  });
});

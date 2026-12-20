import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useSettingsStore } from '@shared/stores/web-settings-store';
import { languageRequests } from './i18n-language-requests';

const session = { isLoaded: true, isSignedIn: true, userId: 'user-1' };
const themeState = { theme: 'system', setTheme: vi.fn() };
const language = {
  code: 'en',
  changeLanguage: vi.fn(async (code: string) => {
    language.code = code;
  }),
};
const languageRequested = languageRequests();
const i18nInstance = {
  get language() {
    return language.code;
  },
  changeLanguage: async (code: string) => {
    languageRequested.announce(code);
    return language.changeLanguage(code);
  },
  on: languageRequested.on,
  off: languageRequested.off,
};

const preferences = {
  fetchStoredPreferenceNamespace: vi.fn(
    async (_namespace: string): Promise<Record<string, unknown>> => ({}),
  ),
  savePreferenceNamespace: vi.fn(
    async (_namespace: string, _patch: unknown, _options: unknown) => ({ version: null }),
  ),
};

vi.mock('@/lib/identity/client', () => ({ useSession: () => session }));
vi.mock('@shared/hooks/useAppTheme', () => ({ useAppTheme: () => themeState }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: i18nInstance }) }));
vi.mock('@/app/i18n/index', () => ({
  SUPPORTED_LANGUAGES: [{ code: 'en' }, { code: 'fr' }, { code: 'es' }],
  selectableLanguageOrDefault: (code: string) => (['en', 'es'].includes(code) ? code : 'en'),
  startupLanguageSettled: Promise.resolve(),
}));
vi.mock('@/app/settings/_lib/preferences-client', () => ({
  fetchStoredPreferenceNamespace: (namespace: string) =>
    preferences.fetchStoredPreferenceNamespace(namespace),
  savePreferenceNamespace: (namespace: string, patch: unknown, options: unknown) =>
    preferences.savePreferenceNamespace(namespace, patch, options),
}));
vi.mock('@/lib/client/csrf', () => ({ getCsrfToken: vi.fn(async () => 'test-csrf-token') }));

const { CloudSettingsSync } = await import('@/features/settings/components/CloudSettingsSync');

async function settle() {
  await act(async () => {
    for (let turn = 0; turn < 6; turn += 1) await Promise.resolve();
    vi.advanceTimersByTime(500);
    for (let turn = 0; turn < 6; turn += 1) await Promise.resolve();
  });
}

function languageWrites(): unknown[] {
  return preferences.savePreferenceNamespace.mock.calls
    .filter(([namespace]) => namespace === 'language')
    .map(([, patch]) => patch);
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  useSettingsStore.setState(useSettingsStore.getInitialState(), true);
  session.isSignedIn = true;
  language.code = 'en';
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('an account language that is supported but not offered yet', () => {
  beforeEach(() => {
    preferences.fetchStoredPreferenceNamespace.mockImplementation(async (namespace: string) =>
      namespace === 'language' ? { locale: 'fr' } : {},
    );
  });

  it('is shown as English and is not overwritten with English', async () => {
    language.code = 'es';
    render(<CloudSettingsSync />);
    await settle();
    await settle();

    expect(language.code).toBe('en');
    expect(languageWrites()).toEqual([]);
  });

  it('is not overwritten when English was already shown', async () => {
    render(<CloudSettingsSync />);
    await settle();
    await settle();

    expect(languageWrites()).toEqual([]);
  });

  it('is replaced only by a language the person picks', async () => {
    const view = render(<CloudSettingsSync />);
    await settle();

    await act(async () => {
      await i18nInstance.changeLanguage('es');
    });
    view.rerender(<CloudSettingsSync />);
    await settle();

    expect(languageWrites()).toEqual([{ locale: 'es' }]);
  });
});

describe('a language picked while the account is still being read', () => {
  it('stays shown and is saved to the account', async () => {
    let answerLanguageRead: (stored: Record<string, unknown>) => void = () => undefined;
    preferences.fetchStoredPreferenceNamespace.mockImplementation((namespace: string) =>
      namespace === 'language'
        ? new Promise((resolve) => {
            answerLanguageRead = resolve;
          })
        : Promise.resolve({}),
    );

    const view = render(<CloudSettingsSync />);
    await settle();

    await act(async () => {
      await i18nInstance.changeLanguage('es');
    });
    view.rerender(<CloudSettingsSync />);
    await settle();

    await act(async () => {
      answerLanguageRead({ locale: 'en' });
    });
    await settle();
    await settle();

    expect(language.changeLanguage).not.toHaveBeenCalledWith('en');
    expect(language.code).toBe('es');
    expect(languageWrites()).toEqual([{ locale: 'es' }]);
  });

  it('still takes the account language when nothing was picked during the read', async () => {
    let answerLanguageRead: (stored: Record<string, unknown>) => void = () => undefined;
    preferences.fetchStoredPreferenceNamespace.mockImplementation((namespace: string) =>
      namespace === 'language'
        ? new Promise((resolve) => {
            answerLanguageRead = resolve;
          })
        : Promise.resolve({}),
    );

    render(<CloudSettingsSync />);
    await settle();

    await act(async () => {
      answerLanguageRead({ locale: 'es' });
    });
    await settle();
    await settle();

    expect(language.code).toBe('es');
    expect(languageWrites()).toEqual([]);
  });
});

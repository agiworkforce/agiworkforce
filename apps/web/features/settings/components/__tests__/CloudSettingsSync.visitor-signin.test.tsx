import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useSettingsStore } from '@shared/stores/web-settings-store';
import { languageRequests } from './i18n-language-requests';

const session = { isLoaded: true, isSignedIn: false, userId: 'user-1' };
const themeState = {
  theme: 'system',
  setTheme: vi.fn((next: string) => {
    themeState.theme = next;
  }),
};
const language = { code: 'en' };
const languageRequested = languageRequests();
const i18nInstance = {
  get language() {
    return language.code;
  },
  changeLanguage: vi.fn(async (code: string) => {
    languageRequested.announce(code);
    language.code = code;
  }),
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
  SUPPORTED_LANGUAGES: [{ code: 'en' }, { code: 'es' }],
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

function writes(namespace: string): unknown[] {
  return preferences.savePreferenceNamespace.mock.calls
    .filter(([written]) => written === namespace)
    .map(([, patch]) => patch);
}

async function visitorPicksThenSignsIn() {
  const view = render(<CloudSettingsSync />);
  await settle();
  act(() => {
    useSettingsStore.getState().setChatTextSize('large');
    useSettingsStore.getState().setAccentColor('violet');
  });
  themeState.theme = 'dark';
  await act(async () => {
    await i18nInstance.changeLanguage('es');
  });
  view.rerender(<CloudSettingsSync />);
  await settle();
  expect(preferences.savePreferenceNamespace).not.toHaveBeenCalled();

  session.isSignedIn = true;
  view.rerender(<CloudSettingsSync />);
  await settle();
  await settle();
  return view;
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  useSettingsStore.setState(useSettingsStore.getInitialState(), true);
  session.isSignedIn = false;
  themeState.theme = 'system';
  language.code = 'en';
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('a visitor who picked settings on this device, then signs in', () => {
  it('keeps the picks and saves this device values into an account that saved nothing', async () => {
    const view = await visitorPicksThenSignsIn();

    expect(useSettingsStore.getState()).toMatchObject({
      chatTextSize: 'large',
      accentColor: 'violet',
    });
    expect(themeState.theme).toBe('dark');
    expect(language.code).toBe('es');
    const [appearance] = writes('appearance') as Array<Record<string, unknown>>;
    expect(appearance).toMatchObject({
      theme: 'dark',
      accentColor: 'violet',
      textSize: 'large',
      font: 'default',
      motion: 'system',
    });
    expect(Object.keys(appearance ?? {})).toHaveLength(15);
    expect(writes('language')).toEqual([{ locale: 'es' }]);
    view.unmount();
  });

  it('takes what the account saved and saves this device values only for the rest', async () => {
    preferences.fetchStoredPreferenceNamespace.mockImplementation(async (namespace: string) =>
      namespace === 'appearance' ? { accentColor: 'rose' } : { locale: 'en' },
    );

    const view = await visitorPicksThenSignsIn();

    expect(useSettingsStore.getState()).toMatchObject({
      chatTextSize: 'large',
      accentColor: 'rose',
    });
    expect(language.code).toBe('en');
    const [appearance] = writes('appearance') as Array<Record<string, unknown>>;
    expect(appearance).toMatchObject({ theme: 'dark', textSize: 'large' });
    expect(appearance).not.toHaveProperty('accentColor');
    expect(writes('language')).toEqual([]);
    view.unmount();
  });
});

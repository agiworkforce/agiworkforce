import { act, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LANGUAGE } from '@agiworkforce/i18n/languages';

import { accountPreferences, languageWrites } from './account-language-harness';
import { flushMicrotasks, heldLocaleBackend, releaseLocaleReads } from './held-locale-backend';

vi.mock('@agiworkforce/i18n/lazy', () => ({ lazyLocaleBackend: heldLocaleBackend }));
vi.mock(
  '@/app/settings/_lib/preferences-client',
  async () => (await import('./account-language-harness')).preferencesClient,
);
type IdentityClientModule = typeof import('@/lib/identity/client');

vi.mock('@/lib/identity/client', async (importOriginal) => {
  const { signedInSession } = await import('./account-language-harness');
  return { ...(await importOriginal<IdentityClientModule>()), useSession: () => signedInSession };
});
vi.mock('@shared/hooks/useAppTheme', async () => {
  const { appTheme } = await import('./account-language-harness');
  return { useAppTheme: () => appTheme };
});
type ClientCsrfModule = typeof import('@/lib/client/csrf');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ClientCsrfModule>()),
  getCsrfToken: async () => 'test-csrf-token',
}));

const CACHED = 'es';

let i18n: typeof import('../index').default;
let CloudSettingsSync: typeof import('@/features/settings/components/CloudSettingsSync').CloudSettingsSync;

beforeAll(async () => {
  window.localStorage.setItem('agiworkforce-language', CACHED);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  i18n = (await import('../index')).default;
  ({ CloudSettingsSync } = await import('@/features/settings/components/CloudSettingsSync'));
});

afterAll(() => {
  vi.useRealTimers();
  window.localStorage.removeItem('agiworkforce-language');
  document.cookie = 'agiworkforce-language=; max-age=0; path=/';
});

async function step(action: () => void = () => undefined) {
  await act(async () => {
    action();
    await flushMicrotasks();
  });
}

describe('an account language equal to the first render, read before the startup switch runs', () => {
  it('wins over the language this device cached and is not overwritten by it', async () => {
    accountPreferences.locale = DEFAULT_LANGUAGE;
    expect(i18n.language).toBe(DEFAULT_LANGUAGE);

    render(createElement(CloudSettingsSync));
    await step();
    await step(() => vi.runOnlyPendingTimers());
    for (let round = 0; round < 3; round += 1) await step(releaseLocaleReads);
    await step(() => vi.advanceTimersByTime(1_000));

    expect(i18n.language).toBe(DEFAULT_LANGUAGE);
    expect(document.documentElement.lang).toBe(DEFAULT_LANGUAGE);
    expect(languageWrites()).toEqual([]);
  });
});

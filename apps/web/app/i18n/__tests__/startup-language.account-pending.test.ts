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

const ACCOUNT_LOCALE = 'es';

let i18n: typeof import('../index').default;
let CloudSettingsSync: typeof import('@/features/settings/components/CloudSettingsSync').CloudSettingsSync;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  i18n = (await import('../index')).default;
  ({ CloudSettingsSync } = await import('@/features/settings/components/CloudSettingsSync'));
});

afterAll(() => {
  vi.useRealTimers();
});

async function step(action: () => void = () => undefined) {
  await act(async () => {
    action();
    await flushMicrotasks();
  });
}

describe('the account language read before the startup switch runs', () => {
  it('stays applied and is not overwritten by the language this device had', async () => {
    accountPreferences.locale = ACCOUNT_LOCALE;
    expect(i18n.language).toBe(DEFAULT_LANGUAGE);

    render(createElement(CloudSettingsSync));
    await step();
    await step(() => vi.runOnlyPendingTimers());
    for (let round = 0; round < 3; round += 1) await step(releaseLocaleReads);
    await step(() => vi.advanceTimersByTime(1_000));

    expect(i18n.language).toBe(ACCOUNT_LOCALE);
    expect(document.documentElement.lang).toBe(ACCOUNT_LOCALE);
    expect(languageWrites()).toEqual([]);
  });
});

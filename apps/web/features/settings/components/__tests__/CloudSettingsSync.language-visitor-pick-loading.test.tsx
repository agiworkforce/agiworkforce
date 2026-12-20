import { render } from '@testing-library/react';
import { createElement } from 'react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { heldLocaleBackend, heldLocaleReads } from '@/app/i18n/__tests__/held-locale-backend';
import {
  accounts,
  bundlesLoad,
  languageWritesInto,
  session,
  step,
  switchTo,
} from './language-in-flight-harness';

type IdentityClientModule = typeof import('@/lib/identity/client');
type ClientCsrfModule = typeof import('@/lib/client/csrf');

vi.mock('@agiworkforce/i18n/lazy', () => ({ lazyLocaleBackend: heldLocaleBackend }));
vi.mock('@/app/settings/_lib/preferences-client', async (importOriginal) =>
  (await import('./language-in-flight-harness')).preferencesClient(importOriginal),
);
vi.mock('@/lib/identity/client', async (importOriginal) => {
  const { session } = await import('./language-in-flight-harness');
  return { ...(await importOriginal<IdentityClientModule>()), useSession: () => session };
});
vi.mock('@shared/hooks/useAppTheme', async () => {
  const { appTheme } = await import('./language-in-flight-harness');
  return { useAppTheme: () => appTheme };
});
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ClientCsrfModule>()),
  getCsrfToken: async () => 'test-csrf-token',
}));

let i18n: typeof import('@/app/i18n/index').default;
let CloudSettingsSync: typeof import('@/features/settings/components/CloudSettingsSync').CloudSettingsSync;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  i18n = (await import('@/app/i18n/index')).default;
  ({ CloudSettingsSync } = await import('@/features/settings/components/CloudSettingsSync'));
});

afterAll(() => {
  vi.useRealTimers();
  window.localStorage.removeItem('agiworkforce-language');
  document.cookie = 'agiworkforce-language=; max-age=0; path=/';
});

describe('a language a visitor picked, still loading when the first sign-in on this device is read', () => {
  it('is kept and saved to the account, which saved no language', async () => {
    accounts['user_a'] = {};
    session.isSignedIn = false;
    session.userId = 'user_a';
    const view = render(createElement(CloudSettingsSync));
    await step();
    await step(() => vi.runOnlyPendingTimers());
    await bundlesLoad();

    await step(() => void i18n.changeLanguage('es'));
    expect(heldLocaleReads()).toBeGreaterThan(0);
    session.isSignedIn = true;
    await switchTo(view, 'user_a', CloudSettingsSync);
    await step(() => vi.advanceTimersByTime(1_000));

    await bundlesLoad();
    await step(() => vi.advanceTimersByTime(1_000));

    expect(i18n.language).toBe('es');
    expect(languageWritesInto('user_a').at(-1)).toEqual({ locale: 'es' });
    view.unmount();
  });
});

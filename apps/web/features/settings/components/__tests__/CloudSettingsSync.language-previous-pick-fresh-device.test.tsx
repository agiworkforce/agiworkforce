import { render } from '@testing-library/react';
import { createElement } from 'react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { heldLocaleBackend, heldLocaleReads } from '@/app/i18n/__tests__/held-locale-backend';
import {
  accounts,
  answerHeldReads,
  bundlesLoad,
  holdReadsOf,
  session,
  languageWritesInto,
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

describe('a language the previous account picked before its settings loaded, on a fresh device', () => {
  it('is not saved into the next account, which takes the language shown before it was read', async () => {
    accounts['user_a'] = { language: { locale: 'en' } };
    accounts['user_b'] = {};
    session.userId = 'user_a';
    holdReadsOf('user_a');
    const view = render(createElement(CloudSettingsSync));
    await step();
    await step(() => vi.runOnlyPendingTimers());
    await bundlesLoad();

    await step(() => void i18n.changeLanguage('es'));
    expect(heldLocaleReads()).toBeGreaterThan(0);
    holdReadsOf('user_b');
    await switchTo(view, 'user_b', CloudSettingsSync);
    await bundlesLoad();
    expect(i18n.language).toBe('es');

    await step(answerHeldReads);
    await bundlesLoad();
    await step(() => vi.advanceTimersByTime(1_000));

    expect(languageWritesInto('user_b')).toEqual([{ locale: 'en' }]);
    expect(i18n.language).toBe('en');
    view.unmount();
  });
});

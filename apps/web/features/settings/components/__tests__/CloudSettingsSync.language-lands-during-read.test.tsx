import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { heldLocaleBackend, heldLocaleReads } from '@/app/i18n/__tests__/held-locale-backend';
import {
  accounts,
  answerHeldReads,
  bundlesLoad,
  holdReadsOf,
  languageWritesInto,
  mountSignedInAs,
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

// i18next moves its language only once the lazy bundle has loaded, so a change the previous
// account's read asked for can land while the next account is being read.
describe("the previous account's language landing while the next account is read", () => {
  it("shows the next account's language and saves nothing into it", async () => {
    accounts['user_a'] = { language: { locale: 'es' } };
    accounts['user_b'] = { language: { locale: 'en' } };
    const view = await mountSignedInAs('user_a', CloudSettingsSync);
    expect(heldLocaleReads()).toBeGreaterThan(0);
    expect(i18n.language).toBe('en');

    holdReadsOf('user_b');
    await switchTo(view, 'user_b', CloudSettingsSync);
    await bundlesLoad();
    expect(i18n.language).toBe('es');

    await step(answerHeldReads);
    await bundlesLoad();
    await step(() => vi.advanceTimersByTime(1_000));

    expect(languageWritesInto('user_b')).toEqual([]);
    expect(i18n.language).toBe('en');
    view.unmount();
  });
});

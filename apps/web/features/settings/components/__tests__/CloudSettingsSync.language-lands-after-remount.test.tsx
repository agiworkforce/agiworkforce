import { render } from '@testing-library/react';
import { createElement } from 'react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { heldLocaleBackend, heldLocaleReads } from '@/app/i18n/__tests__/held-locale-backend';
import {
  accounts,
  answerHeldReads,
  bundlesLoad,
  holdReadsOf,
  languageWritesInto,
  session,
  mountSignedInAs,
  step,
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

// Each product route group mounts its own runtime, so the sync can mount again between accounts.
describe("the previous account's language landing after the next account is read by a new mount", () => {
  it("shows the next account's language and saves nothing into it", async () => {
    accounts['user_a'] = { language: { locale: 'es' } };
    accounts['user_b'] = { language: { locale: 'en' } };
    const first = await mountSignedInAs('user_a', CloudSettingsSync);
    expect(heldLocaleReads()).toBeGreaterThan(0);
    first.unmount();

    session.userId = 'user_b';
    holdReadsOf('user_b');
    const second = render(createElement(CloudSettingsSync));
    await step();
    await step(answerHeldReads);
    await step(() => vi.advanceTimersByTime(1_000));

    await bundlesLoad();
    await step(() => vi.advanceTimersByTime(1_000));

    expect(languageWritesInto('user_b')).toEqual([]);
    expect(i18n.language).toBe('en');
    second.unmount();
  });
});

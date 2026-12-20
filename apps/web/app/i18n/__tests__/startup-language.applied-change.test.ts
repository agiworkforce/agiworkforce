import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LANGUAGE } from '@agiworkforce/i18n/languages';

import { flushMicrotasks, heldLocaleBackend, releaseLocaleReads } from './held-locale-backend';

vi.mock('@agiworkforce/i18n/lazy', () => ({ lazyLocaleBackend: heldLocaleBackend }));

const CACHED = 'es';

let i18n: typeof import('../index').default;

beforeAll(async () => {
  window.localStorage.setItem('agiworkforce-language', CACHED);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  i18n = (await import('../index')).default;
});

afterAll(() => {
  vi.useRealTimers();
  window.localStorage.removeItem('agiworkforce-language');
  document.cookie = 'agiworkforce-language=; max-age=0; path=/';
});

describe('a language change applied before the startup switch runs', () => {
  it('is not replaced by the language this device cached before load', async () => {
    await i18n.changeLanguage(DEFAULT_LANGUAGE);
    expect(i18n.language).toBe(DEFAULT_LANGUAGE);

    vi.runOnlyPendingTimers();
    await flushMicrotasks();
    releaseLocaleReads();
    await flushMicrotasks();

    expect(i18n.language).toBe(DEFAULT_LANGUAGE);
    expect(document.documentElement.lang).toBe(DEFAULT_LANGUAGE);
    expect(document.documentElement.dir).toBe('ltr');
    expect(window.localStorage.getItem('agiworkforce-language')).toBe(DEFAULT_LANGUAGE);
  });
});

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SUPPORTED_LANGUAGES } from '@agiworkforce/i18n/languages';

import {
  flushMicrotasks,
  heldLocaleBackend,
  heldLocaleReads,
  releaseLocaleReads,
} from './held-locale-backend';

vi.mock('@agiworkforce/i18n/lazy', () => ({ lazyLocaleBackend: heldLocaleBackend }));

let i18n: typeof import('../index').default;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  i18n = (await import('../index')).default;
});

afterAll(() => {
  vi.useRealTimers();
});

describe('a language change requested before the startup switch runs', () => {
  it('wins over the cached language while its bundle is still loading', async () => {
    const rightToLeft = SUPPORTED_LANGUAGES.find((language) => language.rtl);
    expect(rightToLeft).toBeDefined();
    const requested = rightToLeft!.code;

    const change = i18n.changeLanguage(requested);
    expect(heldLocaleReads()).toBeGreaterThan(0);

    vi.runOnlyPendingTimers();
    await flushMicrotasks();
    releaseLocaleReads();
    await change;
    await flushMicrotasks();

    expect(i18n.language).toBe(requested);
    expect(document.documentElement.lang).toBe(requested);
    expect(document.documentElement.dir).toBe('rtl');
    expect(window.localStorage.getItem('agiworkforce-language')).toBe(requested);
  });
});

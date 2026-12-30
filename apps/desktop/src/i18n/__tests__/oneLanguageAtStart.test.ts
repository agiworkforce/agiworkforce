import { afterEach, describe, expect, it, vi } from 'vitest';
import { resources } from '@agiworkforce/i18n';
import { SUPPORTED_LANGUAGES } from '@agiworkforce/i18n/languages';

const STORED_LANGUAGE = 'agiworkforce-language';

async function startIn(language: string) {
  vi.resetModules();
  localStorage.setItem(STORED_LANGUAGE, language);
  const { default: i18n, languageReady } = await import('..');
  await languageReady;
  return i18n;
}

describe('languages at the start of the app', () => {
  afterEach(() => localStorage.removeItem(STORED_LANGUAGE));

  it('loads English and the language in use, and no other', async () => {
    const i18n = await startIn('de');
    const loaded = SUPPORTED_LANGUAGES.map(({ code }) => code).filter((code) =>
      i18n.hasResourceBundle(code, 'common'),
    );
    expect(loaded.sort()).toEqual(['de', 'en']);
    expect(i18n.getResourceBundle('de', 'settings')).toEqual(resources.de.settings);
  });

  it('loads another language when a person picks it', async () => {
    const i18n = await startIn('en');
    expect(i18n.hasResourceBundle('es', 'common')).toBe(false);
    await i18n.changeLanguage('es');
    expect(i18n.getResourceBundle('es', 'common')).toEqual(resources.es.common);
  });
});

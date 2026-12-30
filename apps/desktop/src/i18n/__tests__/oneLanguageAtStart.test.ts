import { afterEach, describe, expect, it, vi } from 'vitest';
import { resources } from '@agiworkforce/i18n';
import { SUPPORTED_LANGUAGES } from '@agiworkforce/i18n/languages';
import type { i18n as I18n } from 'i18next';

const STORED_LANGUAGE = 'agiworkforce-language';

async function startIn(language?: string) {
  vi.resetModules();
  if (language) localStorage.setItem(STORED_LANGUAGE, language);
  const { default: i18n, languageReady } = await import('..');
  await languageReady;
  return i18n;
}

const loadedIn = (i18n: I18n) =>
  SUPPORTED_LANGUAGES.map(({ code }) => code)
    .filter((code) => i18n.hasResourceBundle(code, 'common'))
    .sort();

describe('languages at the start of the app', () => {
  afterEach(() => {
    localStorage.removeItem(STORED_LANGUAGE);
    vi.restoreAllMocks();
  });

  it('loads English and the language in use, and no other', async () => {
    const i18n = await startIn('de');
    expect(loadedIn(i18n)).toEqual(['de', 'en']);
    expect(i18n.getResourceBundle('de', 'settings')).toEqual(resources.de.settings);
  });

  it('starts in the language of the settings, not in that of the computer', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['pt-BR']);
    const i18n = await startIn();
    expect(i18n.language).toBe('en');
    expect(loadedIn(i18n)).toEqual(['en']);
  });

  it('loads another language when a person picks it', async () => {
    const i18n = await startIn('en');
    expect(i18n.hasResourceBundle('es', 'common')).toBe(false);
    await i18n.changeLanguage('es');
    expect(i18n.getResourceBundle('es', 'common')).toEqual(resources.es.common);
  });
});

'use client';

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import {
  DEFAULT_LANGUAGE,
  NAMESPACES,
  SELECTABLE_LANGUAGES,
  SUPPORTED_LANGUAGES,
  languageFor,
  selectableLanguageOrDefault,
} from '@agiworkforce/i18n/languages';
import { englishResources } from '@agiworkforce/i18n/en';
import { lazyLocaleBackend } from '@agiworkforce/i18n/lazy';

export { SELECTABLE_LANGUAGES, SUPPORTED_LANGUAGES, selectableLanguageOrDefault };
export type SupportedLanguage = string;
export const defaultLanguage = DEFAULT_LANGUAGE;

const LANGUAGE_STORAGE_KEY = 'agiworkforce-language';

function readLanguageCache(): string | null {
  if (typeof document === 'undefined') return null;
  const cookie = document.cookie
    .split(';')
    .map((entry) => entry.trim())
    .find((entry) => entry.startsWith(`${LANGUAGE_STORAGE_KEY}=`));
  if (cookie) {
    const value = decodeURIComponent(cookie.slice(LANGUAGE_STORAGE_KEY.length + 1));
    if (value) return value;
  }
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

// Read before init(): init() with an explicit `lng` makes the detector overwrite the stored choice.
const cachedLanguageAtLoad = readLanguageCache();

i18n
  .use(lazyLocaleBackend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: { [DEFAULT_LANGUAGE]: englishResources },
    partialBundledLanguages: true,
    fallbackLng: DEFAULT_LANGUAGE,
    defaultNS: 'common',
    ns: NAMESPACES,
    interpolation: { escapeValue: false },
    lng: defaultLanguage,
    supportedLngs: SUPPORTED_LANGUAGES.map((l) => l.code),
    detection: {
      order: ['cookie', 'localStorage', 'navigator'],
      caches: ['cookie', 'localStorage'],
      lookupCookie: LANGUAGE_STORAGE_KEY,
      lookupLocalStorage: LANGUAGE_STORAGE_KEY,
      cookieOptions: {
        path: '/',
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 365,
      },
    },
    react: {
      useSuspense: false,
    },
  });

function applyDocumentLanguage(code: string): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = code;
  document.documentElement.dir = languageFor(code)?.rtl ? 'rtl' : 'ltr';
}

function restoreCachedLanguageAfterHydration(): Promise<void> {
  if (typeof window !== 'undefined') {
    i18n.on('languageChanged', applyDocumentLanguage);
    let changeRequestedSinceLoad = false;
    const noteChangeRequest = () => {
      changeRequestedSinceLoad = true;
    };
    i18n.on('languageChanging', noteChangeRequest);
    return new Promise((resolve) => {
      window.setTimeout(() => {
        i18n.off('languageChanging', noteChangeRequest);
        // i18next applies only the latest of overlapping changes, so restoring the cache now
        // would cancel or undo a language someone asked for after this module loaded.
        if (changeRequestedSinceLoad) {
          resolve();
          return;
        }
        void i18n
          .changeLanguage(selectableLanguageOrDefault(cachedLanguageAtLoad))
          .finally(() => resolve());
      }, 0);
    });
  }
  return Promise.resolve();
}

export const startupLanguageSettled = restoreCachedLanguageAfterHydration();

export default i18n;

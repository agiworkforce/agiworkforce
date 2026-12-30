import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { englishResources } from '@agiworkforce/i18n/en';
import {
  DEFAULT_LANGUAGE,
  NAMESPACES,
  SUPPORTED_LANGUAGES,
  languageFor,
} from '@agiworkforce/i18n/languages';
import { lazyLocaleBackend } from '@agiworkforce/i18n/lazy';

export { SUPPORTED_LANGUAGES };

/** Settles once the texts of the language in use are loaded, so that no screen shows English first. */
export const languageReady = i18n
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
    lowerCaseLng: false,
    appendNamespaceToCIMode: false,
    ignoreJSONStructure: false,
    missingKeyHandler: () => {},
    supportedLngs: SUPPORTED_LANGUAGES.map((l) => l.code),
    detection: {
      // The language setting decides, and this is the copy of it that can be read before the settings.
      order: ['localStorage'],
      caches: ['localStorage'],
      lookupLocalStorage: 'agiworkforce-language',
    },
    react: {
      useSuspense: false,
    },
  });

if (typeof document !== 'undefined') {
  const apply = (code: string) => {
    document.documentElement.lang = code;
    document.documentElement.dir = languageFor(code)?.rtl ? 'rtl' : 'ltr';
  };
  i18n.on('languageChanged', apply);
  apply(i18n.language || DEFAULT_LANGUAGE);
}

export default i18n;

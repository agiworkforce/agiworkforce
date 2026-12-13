import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { getLocales } from 'expo-localization';
import { I18nManager } from 'react-native';
import { create } from 'zustand';
import { mmkvStorage } from '@/lib/mmkv';
import { FEATURES } from '@/lib/v1FeatureFlags';
import {
  DEFAULT_LANGUAGE,
  SELECTABLE_LANGUAGES,
  SUPPORTED_LANGUAGES,
  baseInitOptions,
  isSelectableLanguage,
  languageFor,
} from '@agiworkforce/i18n';

export { SELECTABLE_LANGUAGES, SUPPORTED_LANGUAGES };
export const LANGUAGE_STORAGE_KEY = 'agiworkforce-language';
const DIRECTION_RESTART_KEY = 'agiworkforce-direction-restart';
export const DEVICE_LANGUAGE_PREFERENCE = 'device';

export interface LanguageChangeResult {
  language: string;
  directionChanged: boolean;
}

I18nManager.swapLeftAndRightInRTL(true);

export function getDeviceLanguage(): string {
  if (!FEATURES.appLanguage) return DEFAULT_LANGUAGE;
  for (const locale of getLocales()) {
    const base = locale.languageCode ?? locale.languageTag?.split('-')[0];
    if (base && isSelectableLanguage(base)) return base;
  }
  return DEFAULT_LANGUAGE;
}

void i18n.use(initReactI18next).init({
  ...baseInitOptions,
  lng: getDeviceLanguage(),
  supportedLngs: SUPPORTED_LANGUAGES.map((l) => l.code),
  react: { useSuspense: false },
});

export const useLanguagePreferenceStore = create<{ preference: string }>(() => ({
  preference: DEVICE_LANGUAGE_PREFERENCE,
}));

export function readStoredLanguagePreference(): string {
  if (!FEATURES.appLanguage) return DEVICE_LANGUAGE_PREFERENCE;
  try {
    const stored = mmkvStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (
      typeof stored === 'string' &&
      (stored === DEVICE_LANGUAGE_PREFERENCE || isSelectableLanguage(stored))
    ) {
      return stored;
    }
  } catch {
    return DEVICE_LANGUAGE_PREFERENCE;
  }
  return DEVICE_LANGUAGE_PREFERENCE;
}

function resolvePreference(preference: string): string {
  return preference === DEVICE_LANGUAGE_PREFERENCE ? getDeviceLanguage() : preference;
}

export async function restoreStoredLanguage(): Promise<LanguageChangeResult> {
  const preference = readStoredLanguagePreference();
  const language = resolvePreference(preference);
  useLanguagePreferenceStore.setState({ preference });
  if (language !== i18n.language) await i18n.changeLanguage(language);
  return { language, directionChanged: applyLayoutDirection(language) };
}

export async function setLanguage(preference: string): Promise<LanguageChangeResult | null> {
  if (!FEATURES.appLanguage) return null;
  if (preference !== DEVICE_LANGUAGE_PREFERENCE && !isSelectableLanguage(preference)) return null;
  const language = resolvePreference(preference);
  await i18n.changeLanguage(language);
  useLanguagePreferenceStore.setState({ preference });
  const directionChanged = applyLayoutDirection(language);
  try {
    mmkvStorage.setItem(LANGUAGE_STORAGE_KEY, preference);
  } catch (err) {
    console.warn('[i18n] language preference was not saved:', err);
  }
  return { language, directionChanged };
}

export function isRtl(code: string = i18n.language): boolean {
  return Boolean(languageFor(code)?.rtl);
}

/**
 * Whether the app must restart to take the direction `code` calls for. A
 * direction is applied by forcing it and restarting, and the restart is
 * requested once per direction: if the platform still reports the other one
 * afterwards, restarting again would only repeat, and every restart keeps the
 * app on its loading screen. The mark is cleared as soon as the two agree.
 */
export function applyLayoutDirection(code: string): boolean {
  const shouldUseRtl = isRtl(code);
  // Allowing RTL lets the platform mirror the layout for a right-to-left
  // system language even when the app's strings are left-to-right, so it is
  // allowed only when the app language itself is right-to-left.
  I18nManager.allowRTL(shouldUseRtl);
  if (I18nManager.isRTL === shouldUseRtl) {
    forgetDirectionRestart();
    return false;
  }
  I18nManager.forceRTL(shouldUseRtl);
  const target = shouldUseRtl ? 'rtl' : 'ltr';
  if (readDirectionRestart() === target) {
    console.warn(
      `[i18n] The platform still reports the other direction after a restart to ${target}`,
    );
    return false;
  }
  rememberDirectionRestart(target);
  return true;
}

function readDirectionRestart(): string | null {
  try {
    const mark = mmkvStorage.getItem(DIRECTION_RESTART_KEY);
    return typeof mark === 'string' ? mark : null;
  } catch {
    return null;
  }
}

function rememberDirectionRestart(target: string): void {
  try {
    mmkvStorage.setItem(DIRECTION_RESTART_KEY, target);
  } catch (err) {
    console.warn('[i18n] The direction restart was not recorded:', err);
  }
}

function forgetDirectionRestart(): void {
  try {
    if (readDirectionRestart() !== null) mmkvStorage.removeItem(DIRECTION_RESTART_KEY);
  } catch {
    // Nothing to clear when the store cannot be read.
  }
}

export default i18n;

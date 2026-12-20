'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_LANGUAGE } from '@agiworkforce/i18n/languages';

import { useSession } from '@/lib/identity/client';
import { getCsrfToken } from '@/lib/client/csrf';
import {
  selectableLanguageOrDefault,
  startupLanguageSettled,
  SUPPORTED_LANGUAGES,
} from '@/app/i18n/index';
import { useAppTheme } from '@shared/hooks/useAppTheme';
import { useSettingsStore, type CustomCommand } from '@shared/stores/web-settings-store';
import {
  fetchStoredPreferenceNamespace,
  forgetPreferencesAccount,
  savePreferenceNamespace,
} from '@/app/settings/_lib/preferences-client';
import { toUserMessage } from '@/lib/user-error-message';
import { useCloudSettingsSyncStatusStore } from '@/features/settings/lib/cloud-settings-sync-status';
import {
  APPEARANCE_NAMESPACE,
  LANGUAGE_NAMESPACE,
  acknowledgedAppearance,
  acknowledgedOverShown,
  appearanceDelta,
  fromAppearanceNamespace,
  readStoredLocale,
  toAppearanceNamespace,
  type AppearanceNamespace,
  type AppearanceSettings,
  type SyncedTheme,
} from '@/features/settings/lib/appearance-namespace';
import {
  CUSTOM_COMMANDS_NAMESPACE,
  hydratedCustomCommands,
  readAccountCustomCommands,
  sameCustomCommands,
  type CustomCommandsNamespace,
} from '@/features/settings/lib/custom-commands-namespace';

const SAVE_DEBOUNCE_MS = 400;

const SUPPORTED_LOCALES = SUPPORTED_LANGUAGES.map((language) => language.code);

function baseLocale(language: string): string {
  return language.split('-')[0] ?? language;
}

function isSyncedTheme(value: string | undefined): value is SyncedTheme {
  return value === 'light' || value === 'dark' || value === 'system';
}

type SettingsState = ReturnType<typeof useSettingsStore.getState>;
type AppearanceField = keyof AppearanceSettings;
type StoredAppearanceField = Exclude<AppearanceField, 'theme'>;

function appearanceOf(
  settings: Pick<SettingsState, StoredAppearanceField>,
  theme: string | undefined,
): AppearanceSettings {
  return {
    theme: isSyncedTheme(theme) ? theme : 'system',
    accentColor: settings.accentColor,
    chatFont: settings.chatFont ?? 'default',
    chatTextSize: settings.chatTextSize,
    motion: settings.motion,
    highContrast: settings.highContrast,
    codeBlockWrap: settings.codeBlockWrap,
    codeTheme: settings.codeTheme,
    sendWithEnter: settings.sendWithEnter,
    followUpSuggestionsEnabled: settings.followUpSuggestionsEnabled,
    showModelName: settings.showModelName,
    followUpBehavior: settings.followUpBehavior,
    dictationEnabled: settings.dictationEnabled,
    voiceSpeed: settings.voiceSpeed ?? 'normal',
    hiddenNavIds: settings.hiddenNavIds ?? [],
  };
}
type AppearanceRevisions = Partial<Record<AppearanceField, number>>;

interface LanguageRequest {
  serial: number;
  language: string;
  /** The account signed in when the change was asked for, by a read or a pick; null for a visitor. */
  account: string | null;
}

// i18next moves its language only once the bundle has loaded, and applies only the newest
// request, so a change is attributed when it is asked for, not when it lands. The log is the
// module's: each product route group mounts this sync again, possibly while a bundle loads.
const languageRequests: { latest: LanguageRequest | null; signedIn: string | null } = {
  latest: null,
  signedIn: null,
};

function fieldsUnchangedSince(
  account: Partial<AppearanceSettings>,
  atRead: AppearanceRevisions,
  now: AppearanceRevisions,
): Partial<AppearanceSettings> {
  return Object.fromEntries(
    Object.entries(account).filter(
      ([field]) => atRead[field as AppearanceField] === now[field as AppearanceField],
    ),
  ) as Partial<AppearanceSettings>;
}

export function CloudSettingsSync() {
  const { isLoaded, isSignedIn, userId } = useSession();
  const { theme, setTheme } = useAppTheme();
  const { i18n } = useTranslation();
  const setStatus = useCloudSettingsSyncStatusStore((state) => state.setStatus);

  const accentColor = useSettingsStore((state) => state.accentColor);
  const chatFont = useSettingsStore((state) => state.chatFont);
  const chatTextSize = useSettingsStore((state) => state.chatTextSize);
  const motion = useSettingsStore((state) => state.motion);
  const highContrast = useSettingsStore((state) => state.highContrast);
  const codeBlockWrap = useSettingsStore((state) => state.codeBlockWrap);
  const codeTheme = useSettingsStore((state) => state.codeTheme);
  const sendWithEnter = useSettingsStore((state) => state.sendWithEnter);
  const followUpSuggestionsEnabled = useSettingsStore((state) => state.followUpSuggestionsEnabled);
  const showModelName = useSettingsStore((state) => state.showModelName);
  const followUpBehavior = useSettingsStore((state) => state.followUpBehavior);
  const dictationEnabled = useSettingsStore((state) => state.dictationEnabled);
  const voiceSpeed = useSettingsStore((state) => state.voiceSpeed);
  const hiddenNavIds = useSettingsStore((state) => state.hiddenNavIds);
  const customCommands = useSettingsStore((state) => state.customCommands);
  const appearanceOwner = useSettingsStore((state) => state.appearanceOwner);

  const [hydrateKey, setHydrateKey] = useState(0);
  const [hydrations, setHydrations] = useState(0);
  const [acknowledgedWrites, setAcknowledgedWrites] = useState(0);
  const acknowledged = useRef<AppearanceNamespace | null>(null);
  const acknowledgedLocale = useRef<string | null>(null);
  const acknowledgedCommands = useRef<CustomCommand[] | null>(null);
  const writeQueue = useRef<Promise<void>>(Promise.resolve());
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingAppearanceWrite = useRef<{
    account: string;
    patch: Record<string, unknown>;
  } | null>(null);
  const hydratedFor = useRef<string | null>(null);
  const lastAccount = useRef<string | null>(null);
  const sessionAccount = useRef<string | null>(null);
  sessionAccount.current = isSignedIn && userId ? userId : null;

  const i18nRef = useRef(i18n);
  i18nRef.current = i18n;

  const projectedAppearance = toAppearanceNamespace(
    appearanceOf(
      {
        accentColor,
        chatFont,
        chatTextSize,
        motion,
        highContrast,
        codeBlockWrap,
        codeTheme,
        sendWithEnter,
        followUpSuggestionsEnabled,
        showModelName,
        followUpBehavior,
        dictationEnabled,
        voiceSpeed,
        hiddenNavIds,
      },
      theme,
    ),
  );
  const localAppearance = useRef(projectedAppearance);
  localAppearance.current = projectedAppearance;

  const currentLocale = baseLocale(i18n.language);

  const appearanceRevisions = useRef<AppearanceRevisions>({});
  const renderedAppearance = useRef<Record<AppearanceField, unknown> | null>(null);
  useLayoutEffect(() => {
    const current: Record<AppearanceField, unknown> = {
      theme,
      accentColor,
      chatFont,
      chatTextSize,
      motion,
      highContrast,
      codeBlockWrap,
      codeTheme,
      sendWithEnter,
      followUpSuggestionsEnabled,
      showModelName,
      followUpBehavior,
      dictationEnabled,
      voiceSpeed,
      hiddenNavIds,
    };
    const previous = renderedAppearance.current;
    renderedAppearance.current = current;
    if (!previous) return;
    for (const field of Object.keys(current) as AppearanceField[]) {
      if (Object.is(previous[field], current[field])) continue;
      appearanceRevisions.current[field] = (appearanceRevisions.current[field] ?? 0) + 1;
    }
  }, [
    accentColor,
    chatFont,
    chatTextSize,
    codeBlockWrap,
    codeTheme,
    sendWithEnter,
    dictationEnabled,
    followUpBehavior,
    followUpSuggestionsEnabled,
    showModelName,
    hiddenNavIds,
    highContrast,
    motion,
    theme,
    voiceSpeed,
  ]);

  const dropPendingWork = useCallback(() => {
    hydratedFor.current = null;
    acknowledged.current = null;
    acknowledgedLocale.current = null;
    acknowledgedCommands.current = null;
    pendingAppearanceWrite.current = null;
    if (debounce.current) {
      clearTimeout(debounce.current);
      debounce.current = null;
    }
  }, []);

  const write = useCallback<
    (namespace: string, patch: Record<string, unknown>, account: string) => void
  >(
    (namespace, patch, account) => {
      writeQueue.current = writeQueue.current.then(async () => {
        // The save carries no account of its own: it lands in whichever account is signed in.
        if (sessionAccount.current !== account) return;
        try {
          await savePreferenceNamespace(namespace, patch, {
            merge: true,
            keepalive: namespace !== CUSTOM_COMMANDS_NAMESPACE,
          });
          if (hydratedFor.current !== account) return;
          if (namespace === APPEARANCE_NAMESPACE) {
            acknowledged.current = { ...(acknowledged.current ?? {}), ...patch };
          } else if (namespace === CUSTOM_COMMANDS_NAMESPACE) {
            acknowledgedCommands.current = readAccountCustomCommands(patch);
          } else {
            acknowledgedLocale.current = String(patch['locale'] ?? acknowledgedLocale.current);
          }
          setAcknowledgedWrites((count) => count + 1);
          setStatus(null, null);
        } catch (error) {
          if (sessionAccount.current !== account) return;
          setStatus(toUserMessage(error, 'Your settings did not reach your account.'), () =>
            write(namespace, patch, account),
          );
        }
      });
    },
    [setStatus],
  );

  useLayoutEffect(() => {
    languageRequests.signedIn = isSignedIn && userId ? userId : null;
  }, [isSignedIn, userId]);

  useEffect(() => {
    const noteRequest = (language: string) => {
      languageRequests.latest = {
        serial: (languageRequests.latest?.serial ?? 0) + 1,
        language,
        account: languageRequests.signedIn,
      };
    };
    i18n.on('languageChanging', noteRequest);
    return () => i18n.off('languageChanging', noteRequest);
  }, [i18n]);

  const ownerSeen = useRef(appearanceOwner);
  useLayoutEffect(() => {
    const previous = ownerSeen.current;
    ownerSeen.current = appearanceOwner;
    if (previous === appearanceOwner || !isSignedIn || !userId || appearanceOwner === userId) {
      return;
    }
    dropPendingWork();
    setHydrateKey((value) => value + 1);
  }, [appearanceOwner, dropPendingWork, isSignedIn, userId]);

  useEffect(() => {
    if (!isLoaded) return;
    dropPendingWork();
    if (!isSignedIn || !userId) {
      setStatus(null, null);
      return;
    }
    if (lastAccount.current !== null && lastAccount.current !== userId) {
      forgetPreferencesAccount();
      setStatus(null, null);
    }
    lastAccount.current = userId;

    let cancelled = false;
    const revisionsAtRead = { ...appearanceRevisions.current };
    const appearanceAtRead = localAppearance.current;
    const languageBeforeAnswer = startupLanguageSettled.then(() => ({
      locale: baseLocale(i18nRef.current.language),
      requests: languageRequests.latest?.serial ?? 0,
    }));
    void getCsrfToken().catch(() => {});
    void Promise.all([
      fetchStoredPreferenceNamespace<AppearanceNamespace>(APPEARANCE_NAMESPACE),
      fetchStoredPreferenceNamespace<{ locale?: string }>(LANGUAGE_NAMESPACE),
      fetchStoredPreferenceNamespace<CustomCommandsNamespace>(CUSTOM_COMMANDS_NAMESPACE),
    ])
      .then(async ([storedAppearance, storedLanguage, storedCommands]) => {
        if (cancelled) return;
        const owner = useSettingsStore.getState().appearanceOwner;
        const chosenHere = owner === null || owner === userId;
        const account = fromAppearanceNamespace(storedAppearance);
        const accountOverDefaults = chosenHere
          ? null
          : { ...appearanceOf(useSettingsStore.getInitialState(), 'system'), ...account };
        const { theme: storedTheme, ...storeFields } = fieldsUnchangedSince(
          accountOverDefaults ?? account,
          revisionsAtRead,
          appearanceRevisions.current,
        );
        useSettingsStore.setState({ ...storeFields, appearanceOwner: userId });
        if (storedTheme) setTheme(storedTheme);

        const accountCommands = readAccountCustomCommands(storedCommands);
        useSettingsStore.setState({
          customCommands: hydratedCustomCommands({
            account: accountCommands,
            local: useSettingsStore.getState().customCommands,
            localOwner: useSettingsStore.getState().customCommandsOwner,
            userId,
          }),
          customCommandsOwner: userId,
        });
        acknowledgedCommands.current = accountCommands;

        const accountLocale =
          readStoredLocale(storedLanguage, SUPPORTED_LOCALES) ??
          (chosenHere ? null : DEFAULT_LANGUAGE);
        const before = await languageBeforeAnswer;
        if (cancelled) return;
        const shownLocale = baseLocale(i18nRef.current.language);
        const latest = languageRequests.latest;
        const askedByThisAccount =
          latest !== null && (latest.account === null || latest.account === userId);
        const pickedDuringRead = askedByThisAccount && latest.serial > before.requests;
        // A change this account did not ask for, landed or still loading, gives way to the
        // account's language, or to the one shown before the read when it saved none.
        const foreignStillLoading =
          latest !== null && !askedByThisAccount && baseLocale(latest.language) !== shownLocale;
        const target = pickedDuringRead
          ? null
          : accountLocale
            ? selectableLanguageOrDefault(accountLocale)
            : latest !== null && !askedByThisAccount
              ? before.locale
              : null;
        if (target && (target !== shownLocale || foreignStillLoading)) {
          await i18nRef.current.changeLanguage(target);
        }
        if (cancelled) return;
        acknowledgedLocale.current = accountLocale;

        acknowledged.current = accountOverDefaults
          ? acknowledgedOverShown(storedAppearance, toAppearanceNamespace(accountOverDefaults))
          : acknowledgedAppearance(storedAppearance, appearanceAtRead);
        hydratedFor.current = userId;
        setHydrations((count) => count + 1);
        setStatus(null, null);
      })
      .catch((error) => {
        if (cancelled) return;
        if (error instanceof DOMException && error.name === 'AbortError') {
          setHydrateKey((value) => value + 1);
          return;
        }
        // Nothing is written until a read succeeds: pushing this device's values
        // over a namespace we failed to read is the clobber this guards against.
        setStatus(toUserMessage(error, 'Your settings could not be synced.'), () =>
          setHydrateKey((value) => value + 1),
        );
      });

    return () => {
      cancelled = true;
    };
  }, [dropPendingWork, hydrateKey, isLoaded, isSignedIn, setStatus, setTheme, userId]);

  useEffect(() => {
    const account = hydratedFor.current;
    if (!account || account !== userId || !isSignedIn) return;
    const delta = appearanceDelta(acknowledged.current, localAppearance.current);
    if (!delta) {
      pendingAppearanceWrite.current = null;
      return;
    }

    const patch = delta as Record<string, unknown>;
    pendingAppearanceWrite.current = { account, patch };
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => {
      debounce.current = null;
      pendingAppearanceWrite.current = null;
      write(APPEARANCE_NAMESPACE, patch, account);
    }, SAVE_DEBOUNCE_MS);

    return () => {
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [
    acknowledgedWrites,
    accentColor,
    chatFont,
    chatTextSize,
    codeBlockWrap,
    codeTheme,
    sendWithEnter,
    dictationEnabled,
    followUpBehavior,
    followUpSuggestionsEnabled,
    showModelName,
    hiddenNavIds,
    highContrast,
    hydrations,
    isSignedIn,
    motion,
    theme,
    userId,
    voiceSpeed,
    write,
  ]);

  useEffect(() => {
    const account = hydratedFor.current;
    if (!account || account !== userId || !isSignedIn) return;
    if (sameCustomCommands(acknowledgedCommands.current, customCommands)) return;
    write(CUSTOM_COMMANDS_NAMESPACE, { commands: customCommands }, account);
  }, [acknowledgedWrites, customCommands, hydrations, isSignedIn, userId, write]);

  useEffect(() => {
    const account = hydratedFor.current;
    if (!account || account !== userId || !isSignedIn) return;
    if (!SUPPORTED_LOCALES.includes(currentLocale)) return;
    const saved = acknowledgedLocale.current;
    if (saved === currentLocale) return;
    // A saved language not offered yet is shown as its fallback; that is not a change to save.
    if (saved !== null && selectableLanguageOrDefault(saved) === currentLocale) return;
    write(LANGUAGE_NAMESPACE, { locale: currentLocale }, account);
  }, [acknowledgedWrites, currentLocale, hydrations, isSignedIn, userId, write]);

  useEffect(() => {
    const flush = () => {
      const pending = pendingAppearanceWrite.current;
      if (!pending) return;
      pendingAppearanceWrite.current = null;
      if (debounce.current) {
        clearTimeout(debounce.current);
        debounce.current = null;
      }
      if (sessionAccount.current !== pending.account) return;
      void savePreferenceNamespace(APPEARANCE_NAMESPACE, pending.patch, {
        merge: true,
        keepalive: true,
      });
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, []);

  return null;
}

export default CloudSettingsSync;

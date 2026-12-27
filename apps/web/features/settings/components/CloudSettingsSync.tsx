'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from '@agiworkforce/ui/i18n';
import { toast } from 'sonner';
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
  invalidatePreferencesSnapshot,
  savePreferenceNamespace,
} from '@/app/settings/_lib/preferences-client';
import { toUserMessage } from '@/lib/user-error-message';
import { useCloudSettingsSyncStatusStore } from '@/features/settings/lib/cloud-settings-sync-status';
import {
  APPEARANCE_NAMESPACE,
  HIDDEN_NAV_LIST,
  LANGUAGE_NAMESPACE,
  acknowledgedAppearance,
  acknowledgedOverShown,
  appearanceDelta,
  entriesAsStored,
  fromAppearanceNamespace,
  hiddenNavListChanges,
  readStoredLocale,
  storedEntries,
  toAppearanceNamespace,
  withHiddenNavEntries,
  withStoredEntries,
  type AppearanceNamespace,
  type AppearanceSettings,
  type SyncedTheme,
} from '@/features/settings/lib/appearance-namespace';
import {
  CUSTOM_COMMANDS_NAMESPACE,
  customCommandsDelta,
  hydratedCustomCommands,
  readAccountCustomCommands,
  savedCommandIds,
  type CustomCommandsNamespace,
} from '@/features/settings/lib/custom-commands-namespace';
import {
  acknowledgeUnsent,
  forgetUnsent,
  isRefusedSetting,
  markUnsent,
  readUnsent,
  sameSetting,
  settleUnsent,
} from '@/features/settings/lib/unsent-settings';

const SAVE_DEBOUNCE_MS = 400;

const SUPPORTED_LOCALES = SUPPORTED_LANGUAGES.map((language) => language.code);

function baseLocale(language: string): string {
  return language.split('-')[0] ?? language;
}

function isSyncedTheme(value: string | undefined): value is SyncedTheme {
  return value === 'light' || value === 'dark' || value === 'system';
}

const APPEARANCE_MARK = 'appearance.';
const COMMAND_MARK = 'command:';
const LOCALE_MARK = 'language.locale';

const SETTING_NAMES: Readonly<Record<string, string>> = {
  theme: 'Theme',
  accentColor: 'Accent color',
  font: 'Chat font',
  textSize: 'Chat text size',
  motion: 'Motion',
  highContrast: 'Contrast',
  codeBlockWrap: 'Wrap long code lines',
  codeTheme: 'Code theme',
  sendWithEnter: 'Send with Enter',
  followUpSuggestions: 'Suggest follow-ups after web searches',
  showModelName: 'Show model name under responses',
  followUpBehavior: 'Follow-up behavior',
  dictationEnabled: 'Dictation',
  voiceSpeed: 'Read-aloud speed',
  hiddenNav: 'Sidebar items',
  shortcutKeys: 'Shortcut keys',
  shortcutOff: 'Shortcuts turned off',
};

function settingName(field: string): string {
  return SETTING_NAMES[field.split('.', 1)[0] ?? field] ?? field;
}

/** A change of the sidebar list still unsent from before each item had its own entry. */
function splitUnsentNavList(account: string): void {
  const key = APPEARANCE_MARK + HIDDEN_NAV_LIST;
  const mark = readUnsent(account)[key];
  if (!mark) return;
  for (const [entry, value, base] of hiddenNavListChanges(mark.value, mark.base)) {
    markUnsent(account, APPEARANCE_MARK + entry, value, base);
  }
  forgetUnsent(account, key);
}

function withCommand(
  commands: readonly CustomCommand[],
  id: string,
  command: CustomCommand | null,
): CustomCommand[] {
  if (!command) return commands.filter((entry) => entry.id !== id);
  return commands.some((entry) => entry.id === id)
    ? commands.map((entry) => (entry.id === id ? command : entry))
    : [...commands, command];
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
    shortcutBindings: settings.shortcutBindings ?? {},
    disabledShortcutIds: settings.disabledShortcutIds ?? [],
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
  const shortcutBindings = useSettingsStore((state) => state.shortcutBindings);
  const disabledShortcutIds = useSettingsStore((state) => state.disabledShortcutIds);
  const customCommands = useSettingsStore((state) => state.customCommands);
  const appearanceOwner = useSettingsStore((state) => state.appearanceOwner);
  const customCommandsOwner = useSettingsStore((state) => state.customCommandsOwner);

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

  // What this component itself puts on screen from the account is not a choice to send.
  const fromAccount = useRef<Record<string, unknown>>({});
  const commandsFromAccount = useRef<CustomCommand[] | null>(null);
  const languageFromAccount = useRef<string | null>(null);
  const startupSettled = useRef(false);

  const showAccountAppearance = useCallback(
    (fields: Partial<AppearanceSettings>, entries: Record<string, unknown>) => {
      const before = localAppearance.current;
      const { theme: accountTheme, ...plainFields } = fields;
      const storeFields = {
        ...plainFields,
        ...withStoredEntries(useSettingsStore.getState(), entries),
      };
      const after: Record<string, unknown> = toAppearanceNamespace(
        appearanceOf({ ...useSettingsStore.getState(), ...storeFields }, before.theme),
      );
      if (accountTheme) after['theme'] = accountTheme;
      for (const key of Object.keys({ ...before, ...after })) {
        if (!sameSetting((before as Record<string, unknown>)[key], after[key])) {
          fromAccount.current[key] = after[key];
        }
      }
      useSettingsStore.setState(storeFields);
      if (accountTheme) setTheme(accountTheme);
    },
    [setTheme],
  );

  const showAccountLanguage = useCallback((locale: string): Promise<unknown> => {
    languageFromAccount.current = locale;
    const changing = i18nRef.current.changeLanguage(locale);
    languageFromAccount.current = null;
    return changing;
  }, []);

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
        shortcutBindings,
        disabledShortcutIds,
      },
      theme,
    ),
  );
  const localAppearance = useRef(projectedAppearance);
  localAppearance.current = projectedAppearance;

  const currentLocale = baseLocale(i18n.language);

  const shownForMarks = useRef<{
    appearance: Record<string, unknown>;
    theme: string | undefined;
    owner: string | null;
    commands: CustomCommand[];
    commandsOwner: string | null;
  } | null>(null);
  useLayoutEffect(() => {
    const previous = shownForMarks.current;
    const appearance = projectedAppearance as Record<string, unknown>;
    shownForMarks.current = {
      appearance,
      theme,
      owner: appearanceOwner,
      commands: customCommands,
      commandsOwner: customCommandsOwner,
    };
    const account = sessionAccount.current;
    if (!previous || !account) return;
    const ownedHere = (owner: string | null) => owner === null || owner === account;

    if (previous.owner === appearanceOwner && ownedHere(appearanceOwner)) {
      for (const key of Object.keys({ ...previous.appearance, ...appearance })) {
        const value = appearance[key] ?? null;
        if (sameSetting(previous.appearance[key], value)) continue;
        const applied = key in fromAccount.current && sameSetting(fromAccount.current[key], value);
        delete fromAccount.current[key];
        // The theme resolving on this device is not a person choosing one.
        if (applied || (key === 'theme' && !isSyncedTheme(previous.theme))) continue;
        const held = (acknowledged.current as Record<string, unknown> | null)?.[key];
        markUnsent(account, APPEARANCE_MARK + key, value, held ?? previous.appearance[key]);
      }
    }

    if (
      previous.commands !== customCommands &&
      customCommands !== commandsFromAccount.current &&
      previous.commandsOwner === customCommandsOwner &&
      ownedHere(customCommandsOwner)
    ) {
      const ids = new Set([...previous.commands, ...customCommands].map((command) => command.id));
      for (const id of ids) {
        const before = previous.commands.find((command) => command.id === id) ?? null;
        const after = customCommands.find((command) => command.id === id) ?? null;
        if (!sameSetting(before, after)) markUnsent(account, COMMAND_MARK + id, after, before);
      }
    }
  });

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
      shortcutBindings,
      disabledShortcutIds,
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
    shortcutBindings,
    disabledShortcutIds,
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

  /** A value the server refuses would be refused again, so it gives way to the account's. */
  const takeBack = useCallback(
    (namespace: string, patch: Record<string, unknown>, account: string) => {
      if (namespace === APPEARANCE_NAMESPACE) {
        const defaults: Record<string, unknown> = toAppearanceNamespace(
          appearanceOf(useSettingsStore.getInitialState(), 'system'),
        );
        const held = (acknowledged.current ?? {}) as Record<string, unknown>;
        const back = Object.fromEntries(
          Object.keys(patch).map((key) => {
            forgetUnsent(account, APPEARANCE_MARK + key);
            return [key, held[key] ?? defaults[key] ?? null];
          }),
        );
        showAccountAppearance(fromAppearanceNamespace(back), storedEntries(back));
        return;
      }
      if (namespace === CUSTOM_COMMANDS_NAMESPACE) {
        let commands = useSettingsStore.getState().customCommands;
        for (const id of savedCommandIds(patch)) {
          const held = acknowledgedCommands.current?.find((command) => command.id === id);
          commands = withCommand(commands, id, held ?? null);
          forgetUnsent(account, COMMAND_MARK + id);
        }
        commandsFromAccount.current = commands;
        useSettingsStore.setState({ customCommands: commands });
        return;
      }
      forgetUnsent(account, LOCALE_MARK);
      if (acknowledgedLocale.current) {
        void showAccountLanguage(selectableLanguageOrDefault(acknowledgedLocale.current));
      }
    },
    [showAccountAppearance, showAccountLanguage],
  );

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
          if (namespace === APPEARANCE_NAMESPACE) {
            for (const [key, value] of Object.entries(patch)) {
              acknowledgeUnsent(account, APPEARANCE_MARK + key, value);
            }
          } else if (namespace === CUSTOM_COMMANDS_NAMESPACE) {
            const sent = readAccountCustomCommands(patch) ?? [];
            for (const id of savedCommandIds(patch)) {
              const key = COMMAND_MARK + id;
              acknowledgeUnsent(account, key, sent.find((command) => command.id === id) ?? null);
            }
          } else {
            acknowledgeUnsent(account, LOCALE_MARK, patch['locale']);
          }
          if (hydratedFor.current !== account) return;
          if (namespace === APPEARANCE_NAMESPACE) {
            acknowledged.current = { ...(acknowledged.current ?? {}), ...patch };
          } else if (namespace === CUSTOM_COMMANDS_NAMESPACE) {
            acknowledgedCommands.current = readAccountCustomCommands(
              patch,
              acknowledgedCommands.current ?? [],
            );
          } else {
            acknowledgedLocale.current = String(patch['locale'] ?? acknowledgedLocale.current);
          }
          setAcknowledgedWrites((count) => count + 1);
          setStatus(null, null);
        } catch (error) {
          if (sessionAccount.current !== account) return;
          if (isRefusedSetting(error)) {
            takeBack(namespace, patch, account);
            const why = toUserMessage(error, 'Your account did not accept that change.');
            setStatus(`${why} What your account holds is shown again.`, null);
            return;
          }
          // Loading again compares with the account first, then sends what is still marked.
          setStatus(toUserMessage(error, 'Your settings did not reach your account.'), () => {
            if (sessionAccount.current === account) setHydrateKey((value) => value + 1);
          });
        }
      });
    },
    [setStatus, takeBack],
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
      const account = languageRequests.signedIn;
      const chosen = baseLocale(language);
      if (!account || !startupSettled.current || languageFromAccount.current === language) return;
      const held = acknowledgedLocale.current ?? baseLocale(i18nRef.current.language);
      markUnsent(account, LOCALE_MARK, chosen, held);
    };
    i18n.on('languageChanging', noteRequest);
    return () => i18n.off('languageChanging', noteRequest);
  }, [i18n]);

  useEffect(() => {
    void startupLanguageSettled.then(() => {
      startupSettled.current = true;
    });
  }, []);

  useEffect(() => {
    const sendAgain = () => {
      const account = sessionAccount.current;
      if (account && Object.keys(readUnsent(account)).length > 0) {
        setHydrateKey((value) => value + 1);
      }
    };
    window.addEventListener('online', sendAgain);
    return () => window.removeEventListener('online', sendAgain);
  }, []);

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
    splitUnsentNavList(userId);
    const marksAtRead = readUnsent(userId);
    // A change waiting to be sent is compared with what the account holds now, not a cached read.
    if (Object.keys(marksAtRead).length > 0) invalidatePreferencesSnapshot();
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
      .then(async ([accountAppearance, storedLanguage, storedCommands]) => {
        if (cancelled) return;
        const storedAppearance = withHiddenNavEntries(
          accountAppearance,
          useSettingsStore.getState().hiddenNavIds ?? [],
        );
        const owner = useSettingsStore.getState().appearanceOwner;
        const chosenHere = owner === null || owner === userId;
        const notSent: string[] = [];
        const stillToSend = (key: string, theirs: unknown, name: string): boolean => {
          const verdict = settleUnsent(userId, key, theirs, marksAtRead[key]);
          if (verdict === 'conflict') notSent.push(name);
          return verdict === 'send';
        };
        const chosen: Record<string, unknown> = {};
        for (const [key, mark] of Object.entries(readUnsent(userId))) {
          if (!key.startsWith(APPEARANCE_MARK)) continue;
          const field = key.slice(APPEARANCE_MARK.length);
          const theirs = (storedAppearance as Record<string, unknown>)[field];
          if (stillToSend(key, theirs, settingName(field))) chosen[field] = mark.value;
        }
        const chosenFields = fromAppearanceNamespace(chosen);

        const account = fromAppearanceNamespace(storedAppearance);
        const accountOverDefaults = chosenHere
          ? null
          : { ...appearanceOf(useSettingsStore.getInitialState(), 'system'), ...account };
        const othersEntries = chosenHere
          ? {}
          : Object.fromEntries(
              Object.keys(entriesAsStored(useSettingsStore.getState())).map((key) => [key, null]),
            );
        showAccountAppearance(
          fieldsUnchangedSince(
            { ...(accountOverDefaults ?? account), ...chosenFields },
            revisionsAtRead,
            appearanceRevisions.current,
          ),
          { ...othersEntries, ...storedEntries(storedAppearance), ...storedEntries(chosen) },
        );
        useSettingsStore.setState({ appearanceOwner: userId });

        const accountCommands = readAccountCustomCommands(storedCommands);
        let commands = hydratedCustomCommands({
          account: accountCommands,
          local: useSettingsStore.getState().customCommands,
          localOwner: useSettingsStore.getState().customCommandsOwner,
          userId,
        });
        for (const [key, mark] of Object.entries(readUnsent(userId))) {
          if (!key.startsWith(COMMAND_MARK)) continue;
          const id = key.slice(COMMAND_MARK.length);
          const theirs =
            accountCommands === null
              ? undefined
              : (accountCommands.find((command) => command.id === id) ?? null);
          const value = mark.value as CustomCommand | null;
          const name = (value ?? (mark.base as CustomCommand | null))?.name ?? '';
          if (stillToSend(key, theirs, `/${name}`)) commands = withCommand(commands, id, value);
          else if (accountCommands !== null) {
            commands = withCommand(commands, id, theirs ?? null);
          }
        }
        commandsFromAccount.current = commands;
        useSettingsStore.setState({ customCommands: commands, customCommandsOwner: userId });
        acknowledgedCommands.current = accountCommands;

        const storedLocale = readStoredLocale(storedLanguage, SUPPORTED_LOCALES);
        const localeMark = readUnsent(userId)[LOCALE_MARK];
        const sendLocale =
          localeMark !== undefined &&
          stillToSend(LOCALE_MARK, storedLocale ?? undefined, 'Display language');
        const accountLocale = storedLocale ?? (chosenHere ? null : DEFAULT_LANGUAGE);
        const wantedLocale = sendLocale ? String(localeMark.value) : accountLocale;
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
          : wantedLocale
            ? selectableLanguageOrDefault(wantedLocale)
            : latest !== null && !askedByThisAccount
              ? before.locale
              : null;
        if (target && (target !== shownLocale || foreignStillLoading)) {
          await showAccountLanguage(target);
        }
        if (cancelled) return;
        acknowledgedLocale.current = accountLocale;

        acknowledged.current = accountOverDefaults
          ? acknowledgedOverShown(storedAppearance, toAppearanceNamespace(accountOverDefaults))
          : acknowledgedAppearance(storedAppearance, appearanceAtRead);
        hydratedFor.current = userId;
        setHydrations((count) => count + 1);
        setStatus(null, null);
        if (notSent.length > 0) {
          toast.info(
            `Changed more recently on your account, so the change made on this device was not sent: ${[...new Set(notSent)].join(', ')}.`,
          );
        }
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
  }, [
    dropPendingWork,
    hydrateKey,
    isLoaded,
    isSignedIn,
    setStatus,
    showAccountAppearance,
    showAccountLanguage,
    userId,
  ]);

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
    shortcutBindings,
    disabledShortcutIds,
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
    const delta = customCommandsDelta(acknowledgedCommands.current, customCommands);
    if (delta) write(CUSTOM_COMMANDS_NAMESPACE, delta, account);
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

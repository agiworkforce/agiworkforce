'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  QUICK_WRITE_CHORD_CHOICES,
  QUICK_WRITE_ENGINES,
  QUICK_WRITE_OFF,
  clashingQuickWriteModes,
  describeQuickWriteChord,
  type HostPreferences,
  type HostQuickWriteSettings,
  type QuickWriteApp,
  type QuickWriteChord,
  type QuickWriteEngine,
  type QuickWriteMode,
  type QuickWritePreferences,
  type QuickWriteStatus,
} from '@agiworkforce/local-runtime-contract';
import { PRODUCT_NAMES, PROVIDER_DISPLAY } from '@agiworkforce/types';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Spinner,
  Switch,
} from '@agiworkforce/ui';
import { useVoiceInputStore } from '@features/chat/stores/voice-input-store';
import { SettingsSectionLink } from '@/features/settings/components/SettingsSectionLink';
import { settingsRowName } from '@/features/settings/lib/settings-rows';
import { toUserMessage } from '@/lib/user-error-message';
import { useDesktopHost } from '../lib/host';
import { openSystemPermissionSettings } from '../lib/runtime-client';
import {
  DESKTOP_SETTINGS_BUTTON_CLASS,
  DESKTOP_SETTINGS_SELECT_CLASS,
  DesktopSettingsGroup,
  DesktopSettingsHeading,
  DesktopSettingsRow as Row,
} from './DesktopSettingsRow';
import { QuickWriteAnswersDialog } from './QuickWriteAnswersDialog';
import { QuickWriteListDialog } from './QuickWriteListDialog';
import { QuickWriteModelRow } from './QuickWriteModelRow';
import { QuickWriteWords } from './QuickWriteWords';
import { RefuseAppPicker } from './RefuseAppPicker';

const CLOUD = PROVIDER_DISPLAY['agi-cloud'].label;

const HEADING = 'Quick Write';
const HEADING_HINT = 'Dictate and write in the app you are using, with a held key.';
const ENABLE_HINT = 'Hold a key in any app to dictate there, or to have text written for you.';

const ACCESSIBILITY_LABEL = 'macOS does not allow it yet';
const ACCESSIBILITY_HINT = `Allow ${PRODUCT_NAMES.desktop} in System Settings, Privacy & Security, under Accessibility. From macOS 27.3 it also needs System & App Protection Override, for all apps.`;
const OPEN_SYSTEM_SETTINGS = 'Open System Settings';
const OPEN_SYSTEM_SETTINGS_FAILED = 'System Settings could not be opened.';
const LISTENER_LABEL = 'Quick Write is not listening';
const LISTENER_HINT = 'The app could not start listening for your keys.';
const RETRY_LABEL = 'Try again';
const TEST_LABEL = 'Try it now';
/** How often a state that changes outside this page is asked for again. */
const WATCH_MS = 1_500;

const DICTATE_HEADING = 'Dictate';
const WRITE_HEADING = 'Write for me';
const KEY_ROWS: Record<QuickWriteMode, { label: string; hint: string; action: string }> = {
  dictate: {
    label: 'Dictate key',
    hint: 'Hold it, speak and let go. Your words go in at the cursor.',
    action: 'Dictate',
  },
  speak: {
    label: 'Speak key',
    hint: 'Hold it and say what to write, or how to change the text you selected.',
    action: 'Speak',
  },
  type: {
    label: 'Type key',
    hint: 'Hold it for a moment, then type what to write.',
    action: 'Type',
  },
};
const KEY_OFF = 'Off';
/** Wide enough for two key names, which mean nothing when the second is cut off. */
const KEY_SELECT_CLASS = `${DESKTOP_SETTINGS_SELECT_CLASS} max-w-none`;

/** macOS gives this key a job of its own, which holding it also does. */
const GLOBE_NOTE =
  'macOS uses this key too. In System Settings, Keyboard, set the Globe key to Do Nothing.';

const HANDS_FREE_LABEL = 'Tap twice to keep listening';
const HANDS_FREE_HINT =
  'Tap the Dictate key twice and talk without holding it. Tap once more to finish.';
const HANDS_FREE_CLASH =
  'macOS starts its own dictation with two taps of this key. Choose another Dictate key, or change Dictation in System Settings, Keyboard.';
const CLEAN_UP_LABEL = 'Clean up dictation';
const CLEAN_UP_HINT = 'Tidies what you said before it goes in. Counts toward your usage limits.';
const SHOW_WORDS_LABEL = 'Show words as you speak';
const SHOW_WORDS_HINT = 'Your words appear while you hold the key.';
const SHOW_WORDS_UNAVAILABLE = 'This Mac cannot recognize your dictation language.';
const SHOW_WORDS_DOWNLOAD = 'Needs a download. Open More and look under Speech.';

const MORE_LABEL = 'More';
const MORE_HINT = 'Model, reading windows, speech, sound, apps and saved requests.';
const SHOW_LABEL = 'Show';
const HIDE_LABEL = 'Hide';
const MORE_SUBJECT = 'more Quick Write settings';

const WRITING_HEADING = 'Writing';
const WINDOW_LABEL = 'Read the window for context';
const WINDOW_HINT = 'When a request needs it, Quick Write reads the text of the window in front.';
const WINDOW_CHOICES: Record<QuickWritePreferences['windowText'], string> = {
  ask: 'Ask for each app and site',
  never: 'Never',
};

const SPEECH_HEADING = 'Speech';
const ENGINE_LABEL = 'Recognize speech';
const ENGINE_HINT = `Automatic uses this Mac when it can, and ${CLOUD} when it cannot.`;
const ENGINE_NAMES: Record<QuickWriteEngine, string> = {
  auto: 'Automatic',
  device: 'On this Mac only',
  cloud: CLOUD,
};
const ENGINE_DEVICE_UNAVAILABLE = `This Mac cannot recognize your dictation language. Choose another language or ${CLOUD}.`;
const ENGINE_DEVICE_DOWNLOAD = 'Download speech for your dictation language first.';
const DOWNLOAD_LABEL = 'Speech on this Mac';
const DOWNLOAD_HINT = 'macOS can recognize your dictation language after a download.';
const DOWNLOAD_BUTTON = 'Download';
const DOWNLOADING = 'Downloading…';
const DOWNLOAD_FAILED = 'The download did not finish.';
const VOICE_LABEL = 'Language and microphone';
const VOICE_HINT = 'Quick Write uses the ones you chose for dictation.';
const VOICE_OPEN = 'Open Voice';

const GENERAL_HEADING = 'General';
const MUTE_LABEL = 'Mute other audio while you speak';
const MUTE_HINT = 'Nothing is muted during a call.';
const KEEP_LABEL = 'Keep a list of requests';
const KEEP_HINT = 'What you dictate and ask, encrypted, on this computer only.';

const APPS_HEADING = 'Apps Quick Write never types into';
const APPS_HINT = 'What you say in an app you add is copied, not typed.';
const APPS_REMOVE = 'Remove';
const APPS_ADDED = 'Added by you';
const APPS_NONE_LEFT = 'Every installed app is already in the list.';
const APPS_NOT_ADDED = 'That app was not added, because the list is full.';
const BUILT_IN_LABEL = 'Always included';
const BUILT_IN_LOADING = 'Loading…';
const BUILT_IN_FAILED =
  'The built-in list could not be read. Terminals and password managers stay included.';

/**
 * Changes what the shell last saved, not what this page last saw: the shell
 * adds answers of its own while the page is open. Resolves to what it saved.
 */
export type EditHostPreferences = (
  change: (saved: HostPreferences) => Partial<HostPreferences>,
) => Promise<{ preferences: HostPreferences | null; failure: string | null }>;

type Reading = QuickWriteStatus | 'unread' | null;

/** Asked again whenever the window comes back, because the answer changes in System Settings. */
function useQuickWriteStatus(quickWrite: HostQuickWriteSettings | undefined, enabled: boolean) {
  const language = useVoiceInputStore((state) => state.language);
  const [reading, setReading] = useState<Reading>(null);
  const reads = useRef(0);

  const refresh = useCallback(async () => {
    if (!quickWrite) return;
    reads.current += 1;
    const read = reads.current;
    const next = await quickWrite.status(language).catch((): Reading => 'unread');
    if (read === reads.current) setReading(next);
  }, [quickWrite, language]);

  useEffect(() => {
    if (!enabled) return undefined;
    const onFocus = () => void refresh();
    onFocus();
    window.addEventListener('focus', onFocus);
    return () => {
      reads.current += 1;
      window.removeEventListener('focus', onFocus);
      setReading(null);
    };
  }, [enabled, refresh]);

  const changing =
    reading !== null &&
    reading !== 'unread' &&
    (reading.deviceSpeech === 'downloading' || (reading.state === 'listening' && !reading.keySeen));
  useEffect(() => {
    if (!enabled || !changing) return undefined;
    const timer = setInterval(() => void refresh(), WATCH_MS);
    return () => clearInterval(timer);
  }, [changing, enabled, refresh]);

  return { reading, refresh, language };
}

function ListenerTrouble({
  reading,
  onRetry,
  onFailure,
}: {
  reading: Reading;
  onRetry: () => Promise<void>;
  onFailure: (message: string) => void;
}) {
  const [retrying, setRetrying] = useState(false);
  const state = reading === 'unread' ? 'failed' : reading?.state;

  const openAccessibility = async () => {
    const opened = await openSystemPermissionSettings('accessibility').catch(() => false);
    if (!opened) onFailure(OPEN_SYSTEM_SETTINGS_FAILED);
  };
  const retry = async () => {
    setRetrying(true);
    await onRetry();
    setRetrying(false);
  };

  return (
    <div role="status">
      {state === 'no-accessibility' && (
        <Row label={ACCESSIBILITY_LABEL} hint={ACCESSIBILITY_HINT}>
          <button
            type="button"
            className={DESKTOP_SETTINGS_BUTTON_CLASS}
            aria-label={`${OPEN_SYSTEM_SETTINGS} for Accessibility, for Quick Write`}
            onClick={() => void openAccessibility()}
          >
            {OPEN_SYSTEM_SETTINGS}
          </button>
        </Row>
      )}
      {state === 'failed' && (
        <Row label={LISTENER_LABEL} hint={LISTENER_HINT}>
          <button
            type="button"
            className={DESKTOP_SETTINGS_BUTTON_CLASS}
            aria-label={`${RETRY_LABEL}: start listening for your keys`}
            disabled={retrying}
            onClick={() => void retry()}
          >
            {RETRY_LABEL}
          </button>
        </Row>
      )}
    </div>
  );
}

function KeyRow({
  mode,
  chord,
  clash,
  onChange,
}: {
  mode: QuickWriteMode;
  chord: QuickWriteChord;
  clash: string | null;
  onChange: (mode: QuickWriteMode, chord: QuickWriteChord) => void;
}) {
  const { label, hint } = KEY_ROWS[mode];
  const note = chord === 'fn' ? GLOBE_NOTE : undefined;
  return (
    <Row
      label={label}
      hint={hint}
      note={clash === null ? note : <span role="alert">{clash}</span>}
      noteIsFailure={clash !== null}
    >
      <select
        value={chord}
        aria-label={label}
        onChange={(event) => onChange(mode, event.target.value)}
        className={KEY_SELECT_CLASS}
      >
        {[...QUICK_WRITE_CHORD_CHOICES[mode], QUICK_WRITE_OFF].map((choice) => (
          <option key={choice || KEY_OFF} value={choice}>
            {choice === QUICK_WRITE_OFF ? KEY_OFF : describeQuickWriteChord(choice)}
          </option>
        ))}
      </select>
    </Row>
  );
}

interface SpeechDownload {
  busy: boolean;
  failure: string | null;
  start: () => Promise<void>;
}

/** Held above the disclosure, because hiding the row does not stop a download. */
function useSpeechDownload(
  quickWrite: HostQuickWriteSettings | undefined,
  language: string,
  onDone: () => Promise<void>,
): SpeechDownload {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const start = async () => {
    if (!quickWrite || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      await quickWrite.installDeviceSpeech(language);
      await onDone();
    } catch (cause: unknown) {
      setFailure(toUserMessage(cause, DOWNLOAD_FAILED));
    } finally {
      setBusy(false);
    }
  };

  return { busy, failure, start };
}

function SpeechDownloadRow({
  download,
  running,
}: {
  download: SpeechDownload;
  /** Started earlier, perhaps from another visit to this page. */
  running: boolean;
}) {
  const { failure, start } = download;
  const busy = download.busy || running;
  return (
    <Row
      label={DOWNLOAD_LABEL}
      hint={DOWNLOAD_HINT}
      note={failure === null ? undefined : <span role="alert">{failure}</span>}
    >
      <button
        type="button"
        className={`${DESKTOP_SETTINGS_BUTTON_CLASS} inline-flex items-center gap-2`}
        disabled={busy}
        aria-busy={busy}
        onClick={() => void start()}
      >
        {busy && <Spinner size="sm" aria-hidden="true" />}
        {busy ? DOWNLOADING : DOWNLOAD_BUTTON}
      </button>
    </Row>
  );
}

function ExcludedApps({
  quickWrite,
  excluded,
  onAdd,
  onRemove,
}: {
  quickWrite: HostQuickWriteSettings;
  excluded: readonly QuickWriteApp[];
  onAdd: (app: QuickWriteApp) => void;
  onRemove: (app: QuickWriteApp) => void;
}) {
  const [builtIn, setBuiltIn] = useState<QuickWriteApp[] | 'unread' | null>(null);
  const loadApplications = useCallback(() => quickWrite.applications(), [quickWrite]);

  useEffect(() => {
    let cancelled = false;
    quickWrite
      .builtInExclusions()
      .catch(() => 'unread' as const)
      .then((apps) => {
        if (!cancelled) setBuiltIn(apps);
      });
    return () => {
      cancelled = true;
    };
  }, [quickWrite]);

  const always = Array.isArray(builtIn) ? builtIn : null;
  const listed = useMemo(
    () => new Set([...excluded, ...(always ?? [])].map((app) => app.bundleId)),
    [excluded, always],
  );
  const alwaysNames =
    builtIn === 'unread'
      ? BUILT_IN_FAILED
      : always === null
        ? BUILT_IN_LOADING
        : [...new Set(always.map((app) => app.name))].join(', ');

  return (
    <DesktopSettingsGroup
      title={APPS_HEADING}
      hint={APPS_HINT}
      action={
        <RefuseAppPicker
          refused={listed}
          disabled={false}
          load={loadApplications}
          emptyText={APPS_NONE_LEFT}
          onPick={onAdd}
        />
      }
    >
      {excluded.map((app) => (
        <Row key={app.bundleId} label={app.name} hint={APPS_ADDED}>
          <button
            type="button"
            className={DESKTOP_SETTINGS_BUTTON_CLASS}
            aria-label={`${APPS_REMOVE}: ${app.name}`}
            onClick={() => onRemove(app)}
          >
            {APPS_REMOVE}
          </button>
        </Row>
      ))}
      <Row label={BUILT_IN_LABEL} hint={alwaysNames} />
    </DesktopSettingsGroup>
  );
}

export function QuickWriteSettings({
  preferences,
  onEdit,
}: {
  /** What the shell last answered, or undefined until it has. */
  preferences: HostPreferences | undefined;
  onEdit: EditHostPreferences;
}) {
  const quickWrite = useDesktopHost()?.quickWrite;
  const enabled = preferences?.quickWriteEnabled === true;
  const { reading, refresh, language } = useQuickWriteStatus(quickWrite, enabled);
  const download = useSpeechDownload(quickWrite, language, refresh);
  const [failure, setFailure] = useState<string | null>(null);
  const [clash, setClash] = useState<{ mode: QuickWriteMode; message: string } | null>(null);
  const [more, setMore] = useState(false);
  const alert = useRef<HTMLParagraphElement>(null);

  // The group is longer than the pane, so a change made far down it can be
  // refused out of sight.
  useEffect(() => {
    if (failure !== null) alert.current?.scrollIntoView({ block: 'nearest' });
  }, [failure]);

  if (!quickWrite) return null;
  const saved = preferences?.quickWrite;
  if (preferences && !saved) return null;

  const save = async (
    change: (current: QuickWritePreferences) => QuickWritePreferences,
  ): Promise<QuickWritePreferences | null> => {
    setFailure(null);
    setClash(null);
    const result = await onEdit((fresh) =>
      fresh.quickWrite ? { quickWrite: change(fresh.quickWrite) } : {},
    );
    setFailure(result.failure);
    void refresh();
    return result.failure === null ? (result.preferences?.quickWrite ?? null) : null;
  };
  const set = (patch: Partial<QuickWritePreferences>) =>
    void save((current) => ({ ...current, ...patch }));
  const edit = async (change: (current: QuickWritePreferences) => QuickWritePreferences) =>
    (await save(change)) !== null;

  const setEnabled = async (quickWriteEnabled: boolean) => {
    setFailure(null);
    setClash(null);
    const result = await onEdit(() => ({ quickWriteEnabled }));
    setFailure(result.failure);
  };

  const chooseKey = (mode: QuickWriteMode, chord: QuickWriteChord) => {
    if (!saved) return;
    const chords = { ...saved.chords, [mode]: chord };
    if (clashingQuickWriteModes(chords).length > 0) {
      const holder = (Object.keys(chords) as QuickWriteMode[]).find(
        (other) => other !== mode && chords[other] === chord,
      );
      setFailure(null);
      setClash({
        mode,
        message: `${describeQuickWriteChord(chord)} is already the key for ${KEY_ROWS[holder ?? mode].action}.`,
      });
      return;
    }
    void save((current) => ({ ...current, chords: { ...current.chords, [mode]: chord } }));
  };

  const addApp = async (app: QuickWriteApp) => {
    const kept = await save((current) => ({
      ...current,
      excludedApps: [...current.excludedApps, { bundleId: app.bundleId, name: app.name }],
    }));
    if (kept && !kept.excludedApps.some((known) => known.bundleId === app.bundleId)) {
      setFailure(APPS_NOT_ADDED);
    }
  };

  const deviceSpeech = reading === null || reading === 'unread' ? null : reading.deviceSpeech;
  const wordsAvailable = deviceSpeech !== 'unavailable';
  const tapsClash =
    reading !== null &&
    reading !== 'unread' &&
    reading.systemDictationKeys.some((key) => key === saved?.chords.dictate);
  const untried =
    reading !== null &&
    reading !== 'unread' &&
    reading.state === 'listening' &&
    !reading.keySeen &&
    saved?.chords.dictate !== QUICK_WRITE_OFF;
  const keyRow = (mode: QuickWriteMode, preferred: QuickWritePreferences) => (
    <KeyRow
      mode={mode}
      chord={preferred.chords[mode]}
      clash={clash?.mode === mode ? clash.message : null}
      onChange={chooseKey}
    />
  );

  return (
    <section className="flex flex-col gap-6" aria-label={HEADING}>
      <div className="flex flex-col gap-4">
        <DesktopSettingsHeading title={HEADING} hint={HEADING_HINT} />

        {failure !== null && (
          <p ref={alert} className="text-sm text-[var(--settings-destructive-text)]" role="alert">
            {failure}
          </p>
        )}

        <div className="flex flex-col">
          <Row label={settingsRowName('writeAnywhere')} hint={ENABLE_HINT}>
            <Switch
              checked={enabled}
              disabled={!preferences}
              onCheckedChange={(checked) => void setEnabled(checked)}
              aria-label={settingsRowName('writeAnywhere')}
            />
          </Row>
          {enabled && (
            <ListenerTrouble reading={reading} onRetry={refresh} onFailure={setFailure} />
          )}
          {enabled && saved && untried && (
            <Row
              label={TEST_LABEL}
              hint={`Hold ${describeQuickWriteChord(saved.chords.dictate)}. This line goes away when the key works.`}
            />
          )}
        </div>
      </div>

      {enabled && saved && (
        <>
          <DesktopSettingsGroup title={DICTATE_HEADING}>
            {keyRow('dictate', saved)}
            <Row
              label={HANDS_FREE_LABEL}
              hint={HANDS_FREE_HINT}
              note={tapsClash && saved.handsFree ? HANDS_FREE_CLASH : undefined}
            >
              <Switch
                checked={saved.handsFree}
                disabled={saved.chords.dictate === QUICK_WRITE_OFF}
                onCheckedChange={(handsFree) => set({ handsFree })}
                aria-label={HANDS_FREE_LABEL}
              />
            </Row>
            <Row label={CLEAN_UP_LABEL} hint={CLEAN_UP_HINT}>
              <Switch
                checked={saved.cleanUp}
                onCheckedChange={(cleanUp) => set({ cleanUp })}
                aria-label={CLEAN_UP_LABEL}
              />
            </Row>
            <Row
              label={SHOW_WORDS_LABEL}
              hint={SHOW_WORDS_HINT}
              note={
                deviceSpeech === 'unavailable'
                  ? SHOW_WORDS_UNAVAILABLE
                  : deviceSpeech === 'downloadable' && saved.showWords
                    ? SHOW_WORDS_DOWNLOAD
                    : undefined
              }
              noteIsFailure={false}
            >
              <Switch
                checked={wordsAvailable && saved.showWords}
                disabled={!wordsAvailable}
                onCheckedChange={(showWords) => set({ showWords })}
                aria-label={SHOW_WORDS_LABEL}
              />
            </Row>
          </DesktopSettingsGroup>

          <DesktopSettingsGroup title={WRITE_HEADING}>
            {keyRow('speak', saved)}
            {keyRow('type', saved)}
          </DesktopSettingsGroup>

          <QuickWriteWords words={saved.words} onEdit={edit} />

          <Collapsible open={more} onOpenChange={setMore}>
            <Row label={MORE_LABEL} hint={MORE_HINT}>
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className={DESKTOP_SETTINGS_BUTTON_CLASS}
                  aria-label={`${more ? HIDE_LABEL : SHOW_LABEL} ${MORE_SUBJECT}`}
                >
                  {more ? HIDE_LABEL : SHOW_LABEL}
                </button>
              </CollapsibleTrigger>
            </Row>
            <CollapsibleContent>
              <div className="flex flex-col gap-6 pt-6">
                <DesktopSettingsGroup title={WRITING_HEADING}>
                  <QuickWriteModelRow model={saved.model} onChange={(model) => set({ model })} />
                  <Row label={WINDOW_LABEL} hint={WINDOW_HINT}>
                    <span className="flex shrink-0 items-center gap-2">
                      <QuickWriteAnswersDialog
                        preferences={saved}
                        failure={failure}
                        onEdit={edit}
                      />
                      <select
                        value={saved.windowText}
                        aria-label={WINDOW_LABEL}
                        onChange={(event) =>
                          set({
                            windowText: event.target.value as QuickWritePreferences['windowText'],
                          })
                        }
                        className={DESKTOP_SETTINGS_SELECT_CLASS}
                      >
                        {Object.entries(WINDOW_CHOICES).map(([value, name]) => (
                          <option key={value} value={value}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </span>
                  </Row>
                </DesktopSettingsGroup>

                <DesktopSettingsGroup title={SPEECH_HEADING}>
                  <Row
                    label={ENGINE_LABEL}
                    hint={ENGINE_HINT}
                    note={
                      saved.engine !== 'device'
                        ? undefined
                        : deviceSpeech === 'unavailable'
                          ? ENGINE_DEVICE_UNAVAILABLE
                          : deviceSpeech === 'downloadable'
                            ? ENGINE_DEVICE_DOWNLOAD
                            : undefined
                    }
                  >
                    <select
                      value={saved.engine}
                      aria-label={ENGINE_LABEL}
                      onChange={(event) => set({ engine: event.target.value as QuickWriteEngine })}
                      className={DESKTOP_SETTINGS_SELECT_CLASS}
                    >
                      {QUICK_WRITE_ENGINES.map((engine) => (
                        <option key={engine} value={engine}>
                          {ENGINE_NAMES[engine]}
                        </option>
                      ))}
                    </select>
                  </Row>
                  {(deviceSpeech === 'downloadable' || deviceSpeech === 'downloading') && (
                    <SpeechDownloadRow
                      download={download}
                      running={deviceSpeech === 'downloading'}
                    />
                  )}
                  <Row label={VOICE_LABEL} hint={VOICE_HINT}>
                    <SettingsSectionLink
                      section="voice"
                      className={`${DESKTOP_SETTINGS_BUTTON_CLASS} inline-flex items-center`}
                      style={{
                        border: '1px solid var(--settings-border)',
                        padding: '0 var(--space-3)',
                      }}
                    >
                      {VOICE_OPEN}
                    </SettingsSectionLink>
                  </Row>
                </DesktopSettingsGroup>

                <DesktopSettingsGroup title={GENERAL_HEADING}>
                  <Row label={MUTE_LABEL} hint={MUTE_HINT}>
                    <Switch
                      checked={saved.muteOthers}
                      onCheckedChange={(muteOthers) => set({ muteOthers })}
                      aria-label={MUTE_LABEL}
                    />
                  </Row>
                  <Row label={KEEP_LABEL} hint={KEEP_HINT}>
                    <span className="flex shrink-0 items-center gap-3">
                      <QuickWriteListDialog quickWrite={quickWrite} />
                      <Switch
                        checked={saved.keepHistory}
                        onCheckedChange={(keepHistory) => set({ keepHistory })}
                        aria-label={KEEP_LABEL}
                      />
                    </span>
                  </Row>
                </DesktopSettingsGroup>

                <ExcludedApps
                  quickWrite={quickWrite}
                  excluded={saved.excludedApps}
                  onAdd={(app) => void addApp(app)}
                  onRemove={(app) =>
                    void save((current) => ({
                      ...current,
                      excludedApps: current.excludedApps.filter(
                        (known) => known.bundleId !== app.bundleId,
                      ),
                    }))
                  }
                />
              </div>
            </CollapsibleContent>
          </Collapsible>
        </>
      )}
    </section>
  );
}

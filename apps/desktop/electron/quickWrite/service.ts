import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { app, clipboard, dialog, powerMonitor, safeStorage, systemPreferences } from 'electron';
import {
  type QuickWriteApp,
  type QuickWriteContextRule,
  type QuickWriteLayout,
  type QuickWritePreferences,
  type QuickWriteRecord,
  type QuickWriteStatus,
} from '@agiworkforce/local-runtime-contract';
import { recordDesktopEvent } from '../runtime/desktopTelemetryService';
import { builtInExclusions, standingOf } from './apps';
import { createGestures } from './gestures';
import { createQuickWriteHelper, type QuickWriteHelperError } from './helper';
import { createQuickWriteHistory, type HistoryCipher, type QuickWriteHistory } from './history';
import { createQuickWritePanel, type PanelBridge } from './panel';
import { createQuickWriteSession } from './session';

export interface QuickWriteServiceDeps {
  bridge: PanelBridge;
  enabled(): boolean;
  preferences(): QuickWritePreferences;
  savePreferences(next: QuickWritePreferences): void;
  notify(title: string, body: string): void;
  /** True when one of this app's own windows has the keyboard. */
  ownWindowInFront(): boolean;
  dictateInOwnApp(): Promise<boolean>;
  neverRead(host: string): boolean;
}

/** Quick Write as the rest of the shell uses it. macOS only. */
export function createQuickWriteService(deps: QuickWriteServiceDeps) {
  let state: QuickWriteStatus['state'] = 'off';
  let toldAboutLoss = false;
  /** A held key arrived since Quick Write was turned on, so the listener works. */
  let keySeen = false;
  let account: string | null | undefined;

  const cipher: HistoryCipher = {
    available: () => safeStorage.isEncryptionAvailable(),
    encrypt: (text) => safeStorage.encryptString(text),
    decrypt: (data) => safeStorage.decryptString(data),
  };
  /**
   * One list for each account that signs in on this computer, so nobody opens
   * another person's. Null while nobody is known to be signed in.
   */
  let history: QuickWriteHistory | null = null;
  const openHistory = (of: string | null) => {
    history =
      of === null
        ? null
        : createQuickWriteHistory(
            path.join(app.getPath('userData'), 'quick-write', `${of}.list`),
            cipher,
          );
  };

  const panel = createQuickWritePanel({
    bridge: deps.bridge,
    notify: deps.notify,
    onLost: () => {
      const wasOpen = session.isOpen();
      session.closeAll();
      return wasOpen;
    },
  });

  const helper = createQuickWriteHelper({
    keys: (held) => {
      keySeen = true;
      gestures.keys(held);
    },
    otherKey: () => gestures.otherKey(),
    escape: () => session.escape(),
    heard: (text) => session.heard(text),
    refused: () => {
      gestures.reset();
      session.finish();
      state = 'no-accessibility';
    },
    lost: (reason) => {
      gestures.reset();
      // What was said until now can still become text.
      session.finish();
      state = 'failed';
      recordDesktopEvent({ domain: 'voice_shortcut', outcome: 'failed', cause: 'crashed' });
      console.warn('[quick-write] the key listener stopped:', reason.message);
    },
    back: () => {
      state = 'listening';
      session.listenerIsBack();
    },
  });

  const session = createQuickWriteSession({
    helper,
    panel,
    preferences: deps.preferences,
    saveContextRule: (rule) => {
      const saved = deps.preferences();
      const others = saved.contextRules.filter(
        (entry) => entry.kind !== rule.kind || entry.subject !== rule.subject,
      );
      deps.savePreferences({ ...saved, contextRules: [...others, rule] });
    },
    history: () => history,
    copyText: (text) => clipboard.writeText(text),
    notify: deps.notify,
    dictateInOwnApp: deps.dictateInOwnApp,
    neverRead: deps.neverRead,
    ended: () => gestures.ended(),
    lastText: () => history?.list()[0]?.text ?? null,
    now: Date.now,
  });

  const gestures = createGestures({
    begin: (mode, handsFree) => session.begin(mode, deps.ownWindowInFront(), handsFree),
    change: (mode) => session.change(mode),
    finish: () => session.finish(),
    abandon: () => session.abandon(),
  });

  const stop = () => {
    session.closeAll();
    gestures.reset();
    helper.stop();
    panel.destroy();
    state = 'off';
    keySeen = false;
  };

  const apply = async (): Promise<void> => {
    if (!deps.enabled()) {
      stop();
      return;
    }
    if (!systemPreferences.isTrustedAccessibilityClient(false)) {
      stop();
      state = 'no-accessibility';
      return;
    }
    const { chords, handsFree } = deps.preferences();
    gestures.setChords(chords, handsFree);
    try {
      await helper.watch(gestures.watchedKeys());
      state = 'listening';
      toldAboutLoss = false;
      panel.warmUp();
    } catch (error) {
      // Turned off while it was starting: there is nothing to report.
      if (!deps.enabled()) return;
      state =
        (error as QuickWriteHelperError).code === 'permission' ? 'no-accessibility' : 'failed';
      if (toldAboutLoss) return;
      toldAboutLoss = true;
      deps.notify(
        'Quick Write is not listening',
        error instanceof Error ? error.message : 'The key listener could not start.',
      );
    }
  };

  /** The settings page may ask while Quick Write is off; the helper does not stay for it. */
  const briefly = async <T>(work: () => Promise<T>): Promise<T> => {
    try {
      return await work();
    } finally {
      if (!deps.enabled()) helper.stop();
    }
  };

  const later = () => {
    void apply();
  };
  // macOS can switch a listener off across sleep without telling it.
  powerMonitor.on('resume', later);
  powerMonitor.on('unlock-screen', later);
  // Nobody is at the computer to stop a recording that goes on without a held key.
  const whenLocked = () => session.finish();
  powerMonitor.on('lock-screen', whenLocked);
  powerMonitor.on('suspend', whenLocked);
  // The person comes back to the app after allowing Accessibility in System Settings.
  const whenAllowed = () => {
    if (deps.enabled() && state !== 'listening') void apply();
  };
  app.on('browser-window-focus', whenAllowed);

  return {
    apply,
    panel,
    session,

    /** The shortcut that starts and stops, for people who would rather not hold a key. */
    toggle(): boolean {
      if (session.isRecording()) {
        session.finish();
        return true;
      }
      if (state !== 'listening' || deps.ownWindowInFront()) return false;
      session.begin('dictate', false, true);
      return true;
    },

    async pasteLast(): Promise<void> {
      if (!deps.enabled() || (await panel.accountIsCovered())) return;
      await session.pasteLast();
    },

    /** The page holds one person's session, so another person's needs another page. */
    accountIs(next: string | null): void {
      if (next === account) return;
      const first = account === undefined;
      account = next;
      openHistory(next);
      // The page that loaded with the app is this person's, unless it loaded
      // before they signed in.
      if (first && panel.belongsToSomeone()) return;
      session.closeAll();
      panel.reload();
    },

    setLayout(id: number, layout: QuickWriteLayout): void {
      if (session.mayArrange(id)) panel.setLayout(layout);
    },

    async status(language: string): Promise<QuickWriteStatus> {
      if (deps.enabled() && state !== 'listening') await apply();
      const listening = state === 'listening' && (await helper.listening().catch(() => false));
      if (state === 'listening' && !listening) state = 'no-accessibility';
      const deviceSpeech = await briefly(() => helper.deviceSpeech(language)).catch(
        () => 'unavailable' as const,
      );
      const systemDictationKeys = await briefly(() => helper.systemDictationKeys()).catch(() => []);
      return { state, deviceSpeech, keySeen, systemDictationKeys };
    },

    /** Apps a person can add: the ones the built-in list already covers are left out. */
    applications: async (): Promise<QuickWriteApp[]> =>
      (await briefly(() => helper.applications())).filter(
        (found) => standingOf(found.bundleId, []) === 'open',
      ),
    builtInExclusions,
    deviceSpeech: (language: string) =>
      helper.deviceSpeech(language).catch(() => 'unavailable' as const),
    installDeviceSpeech: (language: string) => briefly(() => helper.installSpeech(language)),

    history(): QuickWriteRecord[] {
      return history?.list() ?? [];
    },
    deleteRecord(id: string): void {
      const gone = history?.list().find((record) => record.id === id);
      if (!gone) return;
      history?.remove(id);
      session.forget(gone.text);
    },
    clearHistory(): void {
      history?.clear();
      session.forget();
    },

    async exportHistory(): Promise<{ saved: boolean }> {
      const chosen = await dialog.showSaveDialog({
        title: 'Export Quick Write list',
        defaultPath: path.join(app.getPath('downloads'), 'quick-write.json'),
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (chosen.canceled || !chosen.filePath) return { saved: false };
      writeFileSync(chosen.filePath, `${JSON.stringify(history?.list() ?? [], null, 2)}\n`, {
        mode: 0o600,
      });
      return { saved: true };
    },

    stop(): void {
      powerMonitor.removeListener('resume', later);
      powerMonitor.removeListener('unlock-screen', later);
      powerMonitor.removeListener('lock-screen', whenLocked);
      powerMonitor.removeListener('suspend', whenLocked);
      app.removeListener('browser-window-focus', whenAllowed);
      stop();
    },
  };
}

export type QuickWriteService = ReturnType<typeof createQuickWriteService>;

/**
 * What a change would open up that the person closed before, in words for the
 * shell's own question. Null when it opens nothing.
 */
export function quickWriteLoosening(
  next: QuickWritePreferences,
  current: QuickWritePreferences,
): string | null {
  const kept = new Set(next.excludedApps.map((app) => app.bundleId));
  const opened = current.excludedApps.filter((app) => !kept.has(app.bundleId));
  const readsAgain =
    current.windowText === 'never' &&
    next.windowText !== 'never' &&
    next.contextRules.some((rule) => rule.allow);
  const lines = [
    ...(opened.length > 0
      ? [
          `Quick Write may type into ${opened.map((app) => `${app.name} (${app.bundleId})`).join(', ')} again.`,
        ]
      : []),
    ...(readsAgain
      ? ['It may read windows again, without asking where you chose Always before.']
      : []),
  ];
  return lines.length === 0 ? null : lines.join('\n\n');
}

/**
 * What a page may change. It is a website, so it may forget a saved answer or
 * turn one into a refusal, but only a click on the shell's own question can
 * let Quick Write read a window.
 */
export function pageMayWriteQuickWrite(
  requested: QuickWritePreferences,
  current: QuickWritePreferences,
): QuickWritePreferences {
  const allowed = (rule: QuickWriteContextRule) =>
    !rule.allow ||
    current.contextRules.some(
      (known) => known.kind === rule.kind && known.subject === rule.subject && known.allow,
    );
  // A page cannot rename an app before it asks to take that app off the list.
  const named = new Map(current.excludedApps.map((app) => [app.bundleId, app]));
  return {
    ...requested,
    excludedApps: requested.excludedApps.map((app) => named.get(app.bundleId) ?? app),
    contextRules: requested.contextRules.filter(allowed),
  };
}

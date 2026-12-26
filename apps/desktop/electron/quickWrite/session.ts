import {
  MAX_QUICK_WRITE_WORDS_SENT,
  QUICK_WRITE_RECORDING_LIMIT_MS,
  type QuickWriteContext,
  type QuickWriteContextRule,
  type QuickWriteMode,
  type QuickWriteOutcome,
  type QuickWritePanelRequest,
  type QuickWritePreferences,
  type QuickWriteReason,
  type QuickWriteResult,
  type QuickWriteWindowReading,
} from '@agiworkforce/local-runtime-contract';
import {
  appKind,
  contextRuleFor,
  contextSubject,
  isPrivateWindow,
  siteOf,
  standingOf,
  type FocusReading,
} from './apps';
import type { FrontApp, QuickWriteHelper } from './helper';
import type { QuickWriteHistory } from './history';
import { insertableText } from './insertableText';

const WINDOW_TEXT_LIMIT = 8_000;

interface Selection {
  selection: string;
  selectionCut: boolean;
}

const NO_SELECTION: Selection = { selection: '', selectionCut: false };

export interface QuickWriteSessionDeps {
  helper: Pick<
    QuickWriteHelper,
    | 'front'
    | 'focus'
    | 'copySelection'
    | 'windowText'
    | 'insert'
    | 'ask'
    | 'stopAsking'
    | 'wantEscape'
    | 'stripOption'
    | 'mute'
    | 'unmute'
    | 'startSpeech'
    | 'sendAudio'
    | 'finishSpeech'
    | 'cancelSpeech'
  >;
  panel: {
    /** Answers false when the page cannot be asked, having told the person why. */
    open(mode: QuickWriteMode): boolean;
    ask(request: QuickWritePanelRequest): void;
    /** Gives the keyboard back to the app under the panel, when the panel has it. */
    release(): Promise<void>;
    hide(): void;
  };
  preferences(): QuickWritePreferences;
  saveContextRule(rule: QuickWriteContextRule): void;
  history: Pick<QuickWriteHistory, 'add'>;
  copyText(text: string): void;
  notify(title: string, body: string): void;
  /** Starts or stops the message box's own dictation, for a hold over this app. */
  dictateInOwnApp(): void;
  /** Hosts whose pages are never read, this product's own among them. */
  neverRead(host: string): boolean;
  now(): number;
}

interface Press {
  id: number;
  mode: QuickWriteMode;
  target: FrontApp;
  focus: Promise<FocusReading | null>;
  selection: Promise<Selection>;
  limit: ReturnType<typeof setTimeout> | null;
  recording: boolean;
  /** The recogniser on this computer is listening for this press. */
  listening: boolean;
  settled: boolean;
}

/**
 * One press of Quick Write, from the key going down to the text landing.
 *
 * The page only hands back text. Whether it is typed, into which app and how
 * often is decided here: once per press, into the app that was in front at the
 * press and still is, never into a terminal, a password manager, an app the
 * person excluded or a field macOS is guarding. Text that cannot go in is
 * copied or stays in the panel, so nothing that was said is lost.
 */
export function createQuickWriteSession(deps: QuickWriteSessionDeps) {
  let press: Press | null = null;
  let nextId = 1;
  let ownAppHold = false;
  /** Goes up when a start is overtaken, by a release or by another start. */
  let starts = 0;
  let previous: { pid: number; text: string } | null = null;

  const live = (id: number): Press => {
    if (!press || press.id !== id || press.settled) {
      throw new Error('No Quick Write request is waiting for this.');
    }
    return press;
  };

  const stopRecording = (current: Press) => {
    if (!current.recording) return;
    current.recording = false;
    if (current.limit) clearTimeout(current.limit);
    current.limit = null;
    deps.helper.unmute();
  };

  const finishRecording = (current: Press) => {
    if (press !== current || !current.recording) return;
    stopRecording(current);
    deps.panel.ask({ kind: 'finish', id: current.id });
  };

  const end = () => {
    const ending = press;
    press = null;
    starts += 1;
    if (!ending) return;
    stopRecording(ending);
    if (ending.listening) deps.helper.cancelSpeech();
    deps.helper.wantEscape(false);
    deps.helper.stripOption(false);
    deps.helper.stopAsking();
    deps.panel.hide();
  };

  const readSelection = async (
    target: FrontApp,
    focus: Promise<FocusReading | null>,
    mode: QuickWriteMode,
  ): Promise<Selection> => {
    const reading = await focus;
    if (reading?.selection) {
      return { selection: reading.selection, selectionCut: reading.selectionCut };
    }
    // Only an app that says nothing about its focus is asked to copy, and only
    // when the person asked for writing: a plain dictation needs no selection.
    if (mode === 'dictate' || !reading || reading.secure || reading.terminal) return NO_SELECTION;
    if (reading.editable !== 'unknown') return NO_SELECTION;
    return deps.helper.copySelection(target.pid).catch(() => NO_SELECTION);
  };

  /** Why text may not go into this field, or null when it may. */
  const refusalFor = (current: Press, focus: FocusReading | null): QuickWriteReason | null => {
    const { excludedApps } = deps.preferences();
    if (standingOf(current.target.bundleId, excludedApps) !== 'open') return 'app-excluded';
    if (!focus) return null;
    if (focus.secure) return 'secure-field';
    if (focus.terminal) return 'app-excluded';
    return focus.editable === 'no' ? 'no-field' : null;
  };

  const start = async (mode: QuickWriteMode): Promise<void> => {
    starts += 1;
    const attempt = starts;
    const target = await deps.helper.front().catch(() => null);
    if (attempt !== starts) return;
    if (!target) {
      deps.notify('Quick Write could not start', 'The app in front could not be read.');
      return;
    }
    const saved = deps.preferences();
    if (target.secure || standingOf(target.bundleId, saved.excludedApps) === 'guarded') {
      deps.notify('Quick Write is off here', `${target.app} may be asking for a password.`);
      return;
    }
    if (!deps.panel.open(mode)) return;

    const id = nextId;
    nextId += 1;
    const focus = deps.helper.focus().catch(() => null);
    const current: Press = {
      id,
      mode,
      target,
      focus,
      selection: readSelection(target, focus, mode),
      limit: null,
      recording: mode !== 'type',
      listening: false,
      settled: false,
    };
    press = current;
    deps.helper.wantEscape(true);
    if (mode === 'type') deps.helper.stripOption(true);
    else {
      if (saved.muteOthers) deps.helper.mute();
      current.limit = setTimeout(() => finishRecording(current), QUICK_WRITE_RECORDING_LIMIT_MS);
    }
    deps.panel.ask({
      kind: 'begin',
      id,
      mode,
      appName: target.app,
      cleanUp: saved.cleanUp,
      showWords: saved.showWords,
      words: saved.words.slice(-MAX_QUICK_WRITE_WORDS_SENT),
      engine: saved.engine,
    });
    const [reading, chosen] = await Promise.all([focus, current.selection]);
    if (press !== current) return;
    deps.panel.ask({
      kind: 'about',
      id,
      appKind: appKind(target.bundleId, reading?.address ?? null),
      hasSelection: chosen.selection !== '',
      typesHere: refusalFor(current, reading) === null,
    });
  };

  const keep = (current: Press, result: QuickWriteResult, text: string, address: string | null) => {
    if (!result.byModel || !deps.preferences().keepHistory) return;
    try {
      deps.history.add(
        {
          kind: result.kind,
          appKind: appKind(current.target.bundleId, address),
          asked: result.asked,
          source: result.source,
          text,
        },
        new Date(deps.now()),
      );
    } catch (error) {
      console.warn('[quick-write] the request could not be added to the list:', error);
    }
  };

  const textOf = (result: QuickWriteResult): string => {
    const text = insertableText(result.text);
    if (text === null) throw new Error('There is no text to put in.');
    return text;
  };

  return {
    isOpen(): boolean {
      return press !== null;
    },

    isPress(id: number): boolean {
      return press?.id === id;
    },

    /** Answers false when this hold starts nothing. */
    begin(mode: QuickWriteMode, overOwnApp: boolean): boolean {
      if (press?.settled) end();
      if (press) {
        // The Type key again puts its field away, as the same key opened it.
        if (press.mode === 'type' && mode === 'type') end();
        return false;
      }
      if (overOwnApp) {
        if (mode !== 'dictate') return false;
        ownAppHold = true;
        deps.dictateInOwnApp();
        return true;
      }
      void start(mode);
      return true;
    },

    change(mode: QuickWriteMode): void {
      if (!press?.recording) return;
      press.mode = mode;
      press.selection = readSelection(press.target, press.focus, mode);
      deps.panel.ask({ kind: 'mode', id: press.id, mode });
    },

    /** The key came up, or the shortcut that starts and stops was pressed again. */
    finish(): void {
      if (ownAppHold) {
        ownAppHold = false;
        deps.dictateInOwnApp();
      } else if (press) finishRecording(press);
      else starts += 1;
    },

    abandon(): void {
      if (ownAppHold) {
        ownAppHold = false;
        deps.dictateInOwnApp();
        return;
      }
      if (press) deps.panel.ask({ kind: 'cancel', id: press.id });
      end();
    },

    escape(): void {
      if (!press) return;
      if (press.recording) {
        deps.panel.ask({ kind: 'cancel', id: press.id });
        end();
        return;
      }
      // The page knows whether there are words worth keeping.
      deps.panel.ask({ kind: 'escape', id: press.id });
    },

    async startSpeech(id: number, language: string): Promise<void> {
      const current = live(id);
      current.listening = true;
      await deps.helper.startSpeech(language);
    },

    sendAudio(id: number, samples: Buffer): void {
      if (press?.id === id && press.listening) deps.helper.sendAudio(samples);
    },

    async finishSpeech(id: number): Promise<string> {
      const current = live(id);
      if (!current.listening) throw new Error('Nothing was being recognised.');
      current.listening = false;
      return deps.helper.finishSpeech();
    },

    heard(text: string): void {
      if (press?.listening) deps.panel.ask({ kind: 'heard', id: press.id, text });
    },

    async context(id: number): Promise<QuickWriteContext> {
      const current = live(id);
      const chosen = await current.selection;
      const follows = chosen.selection === '' && previous?.pid === current.target.pid;
      return {
        ...chosen,
        previous: follows && previous ? previous.text : '',
        model: deps.preferences().model,
      };
    },

    async readWindow(id: number): Promise<QuickWriteWindowReading> {
      const refused: QuickWriteWindowReading = { state: 'refused' };
      const current = live(id);
      const saved = deps.preferences();
      const focus = await current.focus;
      if (saved.windowText === 'never' || !focus || focus.secure) return refused;
      if (refusalFor(current, focus) === 'app-excluded' || isPrivateWindow(focus)) return refused;
      const site = siteOf(focus.address);
      if (site !== null && deps.neverRead(site)) return refused;
      const subject = contextSubject(focus);
      const rule = subject && contextRuleFor(saved.contextRules, subject);
      if (rule && !rule.allow) return refused;
      if (!rule) {
        const answer = await deps.helper
          .ask(
            `Read the text in this ${focus.app} window?`,
            "AGI sends it with this request to answer it. It can include other people's messages. Password fields are left out.",
            [
              'Not Now',
              'Read Once',
              ...(subject ? [`Always for ${subject.label}`, `Never for ${subject.label}`] : []),
            ],
          )
          .catch(() => null);
        if (press !== current || current.settled) return refused;
        if (subject && (answer === 2 || answer === 3)) {
          deps.saveContextRule({ ...subject, allow: answer === 2 });
        }
        if (answer !== 1 && answer !== 2) return refused;
      }
      const read = await deps.helper.windowText(WINDOW_TEXT_LIMIT).catch(() => null);
      if (!read || press !== current || read.pid !== current.target.pid) return refused;
      return { state: 'allowed', text: read.text };
    },

    async insert(id: number, result: QuickWriteResult): Promise<QuickWriteOutcome> {
      const current = live(id);
      const text = textOf(result);
      stopRecording(current);
      await deps.panel.release();
      live(id);
      const copied = (reason: QuickWriteReason): QuickWriteOutcome => {
        deps.copyText(text);
        keep(current, result, text, null);
        return { where: 'copied', reason };
      };
      const [before, now] = await Promise.all([
        current.selection,
        deps.helper.focus().catch(() => null),
      ]);
      live(id);
      const kind = appKind(current.target.bundleId, now?.address ?? null);
      // An editor indents, completes and formats what arrives, so several lines
      // of it come out as something else.
      if (kind === 'code' && text.includes('\n')) {
        return { where: 'refused', reason: 'code-lines' };
      }
      const overSelection = result.source !== '' && now !== null && now.editable !== 'unknown';
      if (now?.pid === current.target.pid && overSelection && now.selection !== before.selection) {
        return { where: 'refused', reason: 'selection-changed' };
      }
      current.settled = true;
      if (now && now.pid !== current.target.pid) return copied('focus-moved');
      const refusal = refusalFor(current, now);
      if (refusal !== null) return copied(refusal);
      try {
        await deps.helper.insert(current.target.pid, text);
      } catch (error) {
        const code = (error as { code?: unknown }).code;
        if (code === 'focus-moved') return copied('focus-moved');
        if (code === 'secure') return copied('secure-field');
        return copied(code === 'permission' ? 'accessibility-off' : 'failed');
      }
      previous = { pid: current.target.pid, text };
      keep(current, result, text, now?.address ?? null);
      return { where: 'typed' };
    },

    copy(id: number, result: QuickWriteResult): QuickWriteOutcome {
      const current = live(id);
      const text = textOf(result);
      current.settled = true;
      deps.copyText(text);
      keep(current, result, text, null);
      return { where: 'copied' };
    },

    close(id: number): void {
      if (press?.id === id) end();
    },

    closeAll(): void {
      ownAppHold = false;
      previous = null;
      end();
    },
  };
}

export type QuickWriteSession = ReturnType<typeof createQuickWriteSession>;

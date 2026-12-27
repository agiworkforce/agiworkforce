import {
  MAX_QUICK_WRITE_WORDS_SENT,
  QUICK_WRITE_LIMIT_WARNING_MS,
  QUICK_WRITE_RECORDING_LIMIT_MS,
  type QuickWriteContext,
  type QuickWriteContextRule,
  type QuickWriteLayout,
  type QuickWriteMode,
  type QuickWriteOutcome,
  type QuickWritePanelRequest,
  type QuickWritePhase,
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
import { fitAtCursor, insertableText } from './insertableText';

const WINDOW_TEXT_LIMIT = 8_000;
/** How long a dictation waits for the one spoken before it to land first. */
const ORDER_PATIENCE_MS = 8_000;

interface Selection {
  selection: string;
  selectionCut: boolean;
}

const NO_SELECTION: Selection = { selection: '', selectionCut: false };
const REFUSED: QuickWriteWindowReading = { state: 'refused' };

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
    | 'stripHeld'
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
    setLayout(layout: QuickWriteLayout): void;
    /** Whether typing goes into the panel and not into the app under it. */
    hasKeyboard(): boolean;
    /** Gives the keyboard back to the app under the panel, when the panel has it. */
    release(): Promise<void>;
    hide(): void;
  };
  preferences(): QuickWritePreferences;
  saveContextRule(rule: QuickWriteContextRule): void;
  /** The list of the account that is signed in now. */
  history(): Pick<QuickWriteHistory, 'add'> | null;
  copyText(text: string): void;
  notify(title: string, body: string): void;
  /** Starts or stops the message box's own dictation, for a hold over this app. */
  dictateInOwnApp(): void;
  /** Hosts whose pages are never read, this product's own among them. */
  neverRead(host: string): boolean;
  /** What was dictated or written last, from before this start of the app too. */
  lastText(): string | null;
  /** The press on screen is over, so its key means nothing any more. */
  ended(): void;
  now(): number;
}

interface Press {
  id: number;
  mode: QuickWriteMode;
  target: FrontApp;
  focus: Promise<FocusReading | null>;
  selection: Promise<Selection>;
  timers: ReturnType<typeof setTimeout>[];
  recording: boolean;
  /** Taken at the press: another account can sign in before the text lands. */
  list: Pick<QuickWriteHistory, 'add'> | null;
  sitting: number;
  /** The recogniser on this computer is listening for this press. */
  listening: boolean;
  /** What that recogniser has heard so far. */
  heard: string;
  phase: QuickWritePhase;
  /** Set by the first Escape after recording, which only asks the page. */
  asked: boolean;
  /** The question about reading a window is on screen. */
  questioned: boolean;
  /** One press reads one window once. */
  reading: Promise<QuickWriteWindowReading> | null;
  settled: boolean;
  over: Promise<void>;
  markOver(): void;
}

/**
 * One press of Quick Write, from the key going down to the text landing.
 *
 * The page only hands back text. Whether it is typed, into which app and how
 * often is decided here: once per press, into the app that was in front at the
 * press and still is, never into a terminal, a password manager, an app the
 * person excluded or a field macOS is guarding. Text that cannot go in is
 * copied or stays in the panel, so nothing that was said is lost.
 *
 * The panel shows one press. A dictation that is only being tidied goes on
 * behind the next one, so a person can talk sentence after sentence.
 */
export function createQuickWriteSession(deps: QuickWriteSessionDeps) {
  let press: Press | null = null;
  const behind = new Map<number, Press>();
  let nextId = 1;
  let ownAppHold = false;
  /** Goes up when a start is overtaken, by a release or by another start. */
  let starts = 0;
  let previous: { pid: number; text: string } | null = null;
  let lastWritten: string | null = null;
  /** Goes up when everything is closed, which is also when another person signs in. */
  let sitting = 0;

  const live = (id: number): Press => {
    const found = press?.id === id ? press : behind.get(id);
    if (!found || found.settled) {
      throw new Error('No Quick Write request is waiting for this.');
    }
    return found;
  };
  const gone = (current: Press) =>
    current.settled || (press !== current && !behind.has(current.id));

  const stopRecording = (current: Press) => {
    if (!current.recording) return;
    current.recording = false;
    for (const timer of current.timers.splice(0)) clearTimeout(timer);
    deps.helper.unmute();
  };

  const finishRecording = (current: Press) => {
    if (press !== current || !current.recording) return;
    stopRecording(current);
    deps.panel.ask({ kind: 'finish', id: current.id });
  };

  /** The page is told each time, because it holds the microphone. */
  const letGo = (ending: Press) => {
    stopRecording(ending);
    if (ending.listening) {
      ending.listening = false;
      deps.helper.cancelSpeech();
    }
    deps.panel.ask({ kind: 'cancel', id: ending.id });
    ending.markOver();
  };

  const end = () => {
    const ending = press;
    press = null;
    starts += 1;
    if (!ending) return;
    letGo(ending);
    deps.helper.wantEscape(false);
    deps.helper.stripHeld(false);
    deps.helper.stopAsking();
    deps.panel.hide();
    deps.ended();
  };

  const readSelection = async (
    target: FrontApp,
    focus: Promise<FocusReading | null>,
    mode: QuickWriteMode,
  ): Promise<Selection> => {
    // A plain dictation takes the place of a selection without reading it.
    if (mode === 'dictate') return NO_SELECTION;
    const reading = await focus;
    if (reading?.selection) {
      return { selection: reading.selection, selectionCut: reading.selectionCut };
    }
    // Only an app that says nothing about its focus is asked to copy.
    if (!reading || reading.secure || reading.terminal) return NO_SELECTION;
    if (reading.editable !== 'unknown') return NO_SELECTION;
    return deps.helper.copySelection(target.pid).catch(() => NO_SELECTION);
  };

  /** Why text may not go into this field, or null when it may. */
  const refusalFor = (
    bundleId: string | null,
    focus: FocusReading | null,
  ): QuickWriteReason | null => {
    const { excludedApps } = deps.preferences();
    if (standingOf(bundleId, excludedApps) !== 'open') return 'app-excluded';
    // An app that could not be asked may be showing anything.
    if (!focus) return 'failed';
    if (focus.secure) return 'secure-field';
    if (focus.terminal) return 'app-excluded';
    return focus.editable === 'no' ? 'no-field' : null;
  };

  const start = async (mode: QuickWriteMode, handsFree: boolean): Promise<void> => {
    starts += 1;
    const attempt = starts;
    const target = await deps.helper.front().catch(() => null);
    if (attempt !== starts) return;
    if (!target) {
      deps.notify('Quick Write could not start', 'The app in front could not be read.');
      deps.ended();
      return;
    }
    const saved = deps.preferences();
    if (target.secure || standingOf(target.bundleId, saved.excludedApps) === 'guarded') {
      deps.notify('Quick Write is off here', `${target.app} may be asking for a password.`);
      deps.ended();
      return;
    }
    if (!deps.panel.open(mode)) {
      deps.ended();
      return;
    }

    const id = nextId;
    nextId += 1;
    // Before anything else, because a microphone in use is taken for a call.
    if (mode !== 'type' && saved.muteOthers) deps.helper.mute();
    const focus = deps.helper.focus().catch(() => null);
    let markOver: () => void = () => undefined;
    const over = new Promise<void>((resolve) => {
      markOver = resolve;
    });
    const current: Press = {
      id,
      mode,
      target,
      focus,
      selection: readSelection(target, focus, mode),
      timers: [],
      recording: mode !== 'type',
      list: deps.history(),
      sitting,
      listening: false,
      heard: '',
      phase: 'working',
      asked: false,
      questioned: false,
      reading: null,
      settled: false,
      over,
      markOver,
    };
    press = current;
    deps.helper.wantEscape(true);
    if (mode === 'type') deps.helper.stripHeld(true);
    else {
      current.timers = [
        setTimeout(
          () =>
            deps.panel.ask({ kind: 'limit', id, seconds: QUICK_WRITE_LIMIT_WARNING_MS / 1_000 }),
          QUICK_WRITE_RECORDING_LIMIT_MS - QUICK_WRITE_LIMIT_WARNING_MS,
        ),
        setTimeout(() => finishRecording(current), QUICK_WRITE_RECORDING_LIMIT_MS),
      ];
    }
    deps.panel.ask({
      kind: 'begin',
      id,
      mode,
      handsFree,
      appName: target.app,
      cleanUp: saved.cleanUp,
      showWords: saved.showWords,
      words: saved.words.slice(-MAX_QUICK_WRITE_WORDS_SENT),
      engine: saved.engine,
    });
    const reading = await focus;
    const chosen = await current.selection;
    if (gone(current)) return;
    deps.panel.ask({
      kind: 'about',
      id,
      appKind: appKind(target.bundleId, reading),
      hasSelection: chosen.selection !== '',
      typesHere: refusalFor(target.bundleId, reading) === null,
    });
  };

  const keep = (
    current: Press,
    result: QuickWriteResult,
    text: string,
    focus: FocusReading | null,
  ) => {
    if (current.sitting === sitting) lastWritten = text;
    if (!deps.preferences().keepHistory) return;
    try {
      current.list?.add(
        {
          kind: result.kind,
          appKind: appKind(current.target.bundleId, focus),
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
    const text = insertableText(result.text, result.source !== '');
    if (text === null) throw new Error('There is no text to put in.');
    return text;
  };

  const mayRead = (focus: FocusReading, current: Press): boolean => {
    if (focus.pid !== current.target.pid || isPrivateWindow(focus)) return false;
    const reason = refusalFor(focus.bundleId, focus);
    if (reason === 'app-excluded' || reason === 'secure-field') return false;
    const site = siteOf(focus.address);
    return site === null || !deps.neverRead(site);
  };

  /**
   * Every rule is checked against the window as it is now, and again against
   * the window that was read: a person can change tabs while a question waits.
   */
  const readWindowOnce = async (current: Press): Promise<QuickWriteWindowReading> => {
    const saved = deps.preferences();
    if (saved.windowText === 'never') return REFUSED;
    const judged = await deps.helper.focus().catch(() => null);
    if (!judged || gone(current) || !mayRead(judged, current)) return REFUSED;
    const subject = contextSubject(judged);
    const rule = subject && contextRuleFor(saved.contextRules, subject);
    if (rule && !rule.allow) return REFUSED;
    if (!rule) {
      // The page draws the panel, so the panel is made small while a question
      // that the page must not influence is on screen.
      deps.panel.setLayout('bar');
      current.questioned = true;
      const answer = await deps.helper
        .ask(
          `Read the text in this ${judged.app} window?`,
          "AGI sends it with this request to answer it. It can include other people's messages. Password fields are left out.",
          [
            'Not Now',
            'Read Once',
            ...(subject ? [`Always for ${subject.label}`, `Never for ${subject.label}`] : []),
          ],
        )
        .catch(() => null);
      current.questioned = false;
      if (gone(current)) return REFUSED;
      if (subject && (answer === 2 || answer === 3)) {
        deps.saveContextRule({ ...subject, allow: answer === 2 });
      }
      if (answer !== 1 && answer !== 2) return REFUSED;
    }
    const read = await deps.helper.windowText(WINDOW_TEXT_LIMIT).catch(() => null);
    if (!read?.focus || gone(current) || !mayRead(read.focus, current)) return REFUSED;
    const seen = contextSubject(read.focus);
    if (seen?.kind !== subject?.kind || seen?.subject !== subject?.subject) return REFUSED;
    if (!rule && read.focus.address !== judged.address) return REFUSED;
    return { state: 'allowed', text: read.text };
  };

  /** What was said first lands first. */
  const earlierPresses = async (current: Press): Promise<void> => {
    const earlier = [...behind.values()].filter((other) => other.id < current.id);
    if (earlier.length === 0) return;
    let patience: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      Promise.all(earlier.map((other) => other.over)),
      new Promise((resolve) => {
        patience = setTimeout(resolve, ORDER_PATIENCE_MS);
      }),
    ]);
    clearTimeout(patience);
  };

  return {
    isOpen(): boolean {
      return press !== null;
    },

    isRecording(): boolean {
      return press?.recording === true || ownAppHold;
    },

    /** Whether the page may move or resize the panel for this press now. */
    mayArrange(id: number): boolean {
      return press?.id === id && !press.questioned;
    },

    setPhase(id: number, phase: QuickWritePhase): void {
      if (press?.id === id) press.phase = phase;
    },

    /** Answers false when this hold starts nothing. */
    begin(mode: QuickWriteMode, overOwnApp: boolean, handsFree = false): boolean {
      if (press?.settled || press?.phase === 'resting') end();
      if (press?.phase === 'draft' && mode === 'speak' && !overOwnApp) end();
      if (press) {
        if (press.recording) return false;
        if (press.phase !== 'tidying' || mode === 'type' || overOwnApp) {
          deps.panel.ask({ kind: 'busy', id: press.id });
          return false;
        }
        behind.set(press.id, press);
        press = null;
        deps.helper.wantEscape(false);
        deps.panel.hide();
      }
      if (overOwnApp) {
        if (mode !== 'dictate') return false;
        ownAppHold = true;
        deps.dictateInOwnApp();
        return true;
      }
      void start(mode, handsFree);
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
      end();
    },

    /**
     * Stops a recording. After that the page knows whether there are words worth
     * keeping, and is asked once; the next Escape ends the press whatever it does.
     */
    escape(): void {
      if (!press) return;
      if (press.recording || press.asked) {
        end();
        return;
      }
      press.asked = true;
      deps.panel.ask({ kind: 'escape', id: press.id });
    },

    /** A listener that was started again has forgotten that Escape is wanted. */
    listenerIsBack(): void {
      if (press) deps.helper.wantEscape(true);
    },

    async startSpeech(id: number, language: string): Promise<void> {
      const current = live(id);
      current.listening = true;
      await deps.helper.startSpeech(language);
    },

    sendAudio(id: number, samples: Buffer): void {
      if (press?.id === id && press.listening) deps.helper.sendAudio(samples);
    },

    /** What was already heard is kept when the recogniser fails at the end. */
    async finishSpeech(id: number): Promise<string> {
      const current = live(id);
      if (!current.listening) throw new Error('Nothing was being recognised.');
      current.listening = false;
      try {
        return await deps.helper.finishSpeech();
      } catch (error) {
        if (current.heard.trim() === '') throw error;
        console.warn('[quick-write] the recogniser stopped early:', error);
        return current.heard;
      }
    },

    heard(text: string): void {
      if (!press?.listening) return;
      press.heard = text;
      deps.panel.ask({ kind: 'heard', id: press.id, text });
    },

    async context(id: number): Promise<QuickWriteContext> {
      const current = live(id);
      const { model } = deps.preferences();
      if (current.mode === 'dictate') return { ...NO_SELECTION, previous: '', model };
      const chosen = await current.selection;
      const follows = chosen.selection === '' && previous?.pid === current.target.pid;
      return { ...chosen, previous: follows && previous ? previous.text : '', model };
    },

    readWindow(id: number): Promise<QuickWriteWindowReading> {
      const current = live(id);
      current.reading ??= readWindowOnce(current);
      return current.reading;
    },

    async insert(id: number, result: QuickWriteResult): Promise<QuickWriteOutcome> {
      const current = live(id);
      const text = textOf(result);
      stopRecording(current);
      if (press === current) await deps.panel.release();
      await earlierPresses(current);
      live(id);
      const copied = (reason: QuickWriteReason): QuickWriteOutcome => {
        current.settled = true;
        deps.copyText(text);
        keep(current, result, text, null);
        current.markOver();
        return { where: 'copied', reason };
      };
      const refused = (reason: QuickWriteReason): QuickWriteOutcome => ({
        where: 'refused',
        reason,
      });
      // The next press has the keyboard, so typing would land in the panel.
      if (press !== current && deps.panel.hasKeyboard()) return copied('focus-moved');
      const before = await current.selection;
      const now = await deps.helper.focus().catch(() => null);
      live(id);
      if (now && now.pid !== current.target.pid) return copied('focus-moved');
      const refusal = refusalFor(current.target.bundleId, now);
      if (refusal !== null || !now) return copied(refusal ?? 'failed');
      if (text.includes('\n')) {
        // An editor indents, completes and formats what arrives, so several
        // lines of it come out as something else.
        if (appKind(current.target.bundleId, now) === 'code') return refused('code-lines');
        // Somewhere that says nothing about itself can be a shell on another
        // computer, where every line would run.
        if (now.editable === 'unknown') return refused('unknown-lines');
      }
      const overSelection = result.source !== '';
      if (overSelection && before.selectionCut) return refused('selection-cut');
      if (overSelection && now.editable !== 'unknown' && now.selection !== before.selection) {
        return refused('selection-changed');
      }
      current.settled = true;
      const fitted = overSelection ? text : fitAtCursor(text, now.before, now.after);
      try {
        await deps.helper.insert(current.target.pid, fitted);
      } catch (error) {
        const code = (error as { code?: unknown }).code;
        if (code === 'focus-moved') return copied('focus-moved');
        if (code === 'secure') return copied('secure-field');
        if (code === 'terminal') return copied('app-excluded');
        return copied(code === 'permission' ? 'accessibility-off' : 'failed');
      }
      if (current.sitting === sitting) previous = { pid: current.target.pid, text };
      keep(current, result, text, now);
      current.markOver();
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

    /**
     * Puts the last text in again, for a field that lost it or did not take it.
     * Asked for with a shortcut or a menu, never by the page.
     */
    async pasteLast(): Promise<void> {
      const text = lastWritten ?? deps.lastText();
      if (text === null) {
        deps.notify('Nothing to paste yet', 'Dictate something with Quick Write first.');
        return;
      }
      const now = await deps.helper.focus().catch(() => null);
      if (standingOf(now?.bundleId ?? null, []) === 'guarded') return;
      const several =
        text.includes('\n') &&
        now !== null &&
        (now.editable === 'unknown' || appKind(now.bundleId, now) === 'code');
      if (now && !several && refusalFor(now.bundleId, now) === null) {
        const done = await deps.helper
          .insert(now.pid, fitAtCursor(text, now.before, now.after))
          .then(
            () => true,
            () => false,
          );
        if (done) return;
      }
      deps.copyText(text);
      deps.notify('Copied', 'Your last Quick Write text is ready to paste.');
    },

    /** What the person deleted from the list is not kept anywhere else either. */
    forget(text?: string): void {
      if (text === undefined || text === lastWritten) lastWritten = null;
      if (text === undefined || text === previous?.text) previous = null;
    },

    close(id: number): void {
      if (press?.id === id) {
        end();
        return;
      }
      const found = behind.get(id);
      behind.delete(id);
      found?.markOver();
    },

    closeAll(): void {
      ownAppHold = false;
      previous = null;
      lastWritten = null;
      sitting += 1;
      for (const other of behind.values()) letGo(other);
      behind.clear();
      end();
    },
  };
}

export type QuickWriteSession = ReturnType<typeof createQuickWriteSession>;

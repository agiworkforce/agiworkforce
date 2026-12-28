/**
 * AGI Quick Write: dictation and writing at the cursor of whatever app is in
 * front. The desktop shell owns the keys, the focused field, what may be typed
 * where, and everything saved here. The hosted panel records, asks the server
 * for text and shows it; it never says where text goes.
 */

export const QUICK_WRITE_MODES = ['dictate', 'speak', 'type'] as const;

export type QuickWriteMode = (typeof QUICK_WRITE_MODES)[number];

export const QUICK_WRITE_KEYS = [
  'right-command',
  'right-option',
  'right-control',
  'right-shift',
  'fn',
] as const;

export type QuickWriteKey = (typeof QUICK_WRITE_KEYS)[number];

/** One key, or two joined by `+` in the order of `QUICK_WRITE_KEYS`. Empty is off. */
export type QuickWriteChord = string;

export const QUICK_WRITE_OFF: QuickWriteChord = '';

/**
 * The chords offered for each mode, the default first. Only right-hand
 * modifiers and Fn, because a key held to talk must do nothing by itself in
 * the app it is held over.
 */
export const QUICK_WRITE_CHORD_CHOICES: Record<QuickWriteMode, readonly QuickWriteChord[]> = {
  dictate: ['right-command', 'right-control', 'right-option', 'fn'],
  speak: [
    'right-command+right-option',
    'right-command+right-shift',
    'right-option+right-control',
    'right-command+right-control',
    'right-control+right-shift',
  ],
  type: ['right-option', 'right-control', 'right-shift'],
};

const KEY_NAMES: Record<QuickWriteKey, string> = {
  'right-command': 'Right Command',
  'right-option': 'Right Option',
  'right-control': 'Right Control',
  'right-shift': 'Right Shift',
  fn: 'Fn',
};

export function quickWriteChordKeys(chord: QuickWriteChord): QuickWriteKey[] {
  return QUICK_WRITE_KEYS.filter((key) => chord.split('+').includes(key));
}

export function describeQuickWriteChord(chord: QuickWriteChord): string {
  return quickWriteChordKeys(chord)
    .map((key) => KEY_NAMES[key])
    .join(' + ');
}

export function isQuickWriteChord(mode: QuickWriteMode, value: unknown): value is QuickWriteChord {
  return (
    value === QUICK_WRITE_OFF ||
    (typeof value === 'string' && QUICK_WRITE_CHORD_CHOICES[mode].includes(value))
  );
}

/** A mode whose chord another mode already uses, checked in the order of `QUICK_WRITE_MODES`. */
export function clashingQuickWriteModes(
  chords: Record<QuickWriteMode, QuickWriteChord>,
): QuickWriteMode[] {
  const taken = new Set<QuickWriteChord>();
  return QUICK_WRITE_MODES.filter((mode) => {
    const chord = chords[mode];
    if (chord === QUICK_WRITE_OFF) return false;
    if (taken.has(chord)) return true;
    taken.add(chord);
    return false;
  });
}

export interface QuickWriteApp {
  bundleId: string;
  name: string;
}

/** What the person answered about reading one app's window or one site's pages. */
export interface QuickWriteContextRule {
  kind: 'app' | 'site';
  /** A bundle identifier or a host name. */
  subject: string;
  label: string;
  allow: boolean;
}

export const QUICK_WRITE_ENGINES = ['auto', 'device', 'cloud'] as const;

/**
 * Where speech becomes text. `device` never sends the recording anywhere and
 * says so when it cannot do the language; `auto` uses this computer when it
 * can and AGI's server when it cannot.
 */
export type QuickWriteEngine = (typeof QUICK_WRITE_ENGINES)[number];

export type QuickWriteDeviceSpeech = 'ready' | 'downloadable' | 'downloading' | 'unavailable';

export const MAX_QUICK_WRITE_WORDS = 200;
/** How many of the saved words go with one request, the newest first. */
export const MAX_QUICK_WRITE_WORDS_SENT = 60;
export const MAX_QUICK_WRITE_WORD_LENGTH = 60;
export const MAX_QUICK_WRITE_EXCLUDED_APPS = 200;
export const MAX_QUICK_WRITE_CONTEXT_RULES = 200;

export interface QuickWritePreferences {
  chords: Record<QuickWriteMode, QuickWriteChord>;
  /** Whether two quick taps of the Dictate key keep listening until the next tap. */
  handsFree: boolean;
  cleanUp: boolean;
  showWords: boolean;
  muteOthers: boolean;
  words: string[];
  /** A model from the catalog, or empty for the default. */
  model: string;
  engine: QuickWriteEngine;
  /** Apps the person added; the built-in ones are not listed here. */
  excludedApps: QuickWriteApp[];
  /** Whether the panel may ask to read a window. `never` also ignores saved answers. */
  windowText: 'ask' | 'never';
  contextRules: QuickWriteContextRule[];
  keepHistory: boolean;
}

export const DEFAULT_QUICK_WRITE_PREFERENCES: QuickWritePreferences = {
  chords: {
    dictate: QUICK_WRITE_CHORD_CHOICES.dictate[0] ?? QUICK_WRITE_OFF,
    speak: QUICK_WRITE_CHORD_CHOICES.speak[0] ?? QUICK_WRITE_OFF,
    type: QUICK_WRITE_CHORD_CHOICES.type[0] ?? QUICK_WRITE_OFF,
  },
  handsFree: true,
  cleanUp: true,
  showWords: true,
  muteOthers: false,
  words: [],
  model: '',
  engine: 'auto',
  excludedApps: [],
  windowText: 'ask',
  contextRules: [],
  keepHistory: true,
};

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function line(value: unknown, maximum: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/gu, ' ').trim();
  return text === '' || text.length > maximum ? null : text;
}

export function normalizeQuickWriteWords(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const words: string[] = [];
  for (const entry of raw) {
    const word = line(entry, MAX_QUICK_WRITE_WORD_LENGTH);
    if (word === null || seen.has(word.toLowerCase())) continue;
    seen.add(word.toLowerCase());
    words.push(word);
    if (words.length === MAX_QUICK_WRITE_WORDS) break;
  }
  return words;
}

function normalizeApps(raw: unknown): QuickWriteApp[] {
  if (!Array.isArray(raw)) return [];
  const apps = new Map<string, QuickWriteApp>();
  for (const entry of raw) {
    const bundleId = line(record(entry)['bundleId'], 200);
    const name = line(record(entry)['name'], 120);
    if (bundleId === null || name === null || apps.has(bundleId)) continue;
    apps.set(bundleId, { bundleId, name });
    if (apps.size === MAX_QUICK_WRITE_EXCLUDED_APPS) break;
  }
  return [...apps.values()];
}

function normalizeRules(raw: unknown): QuickWriteContextRule[] {
  if (!Array.isArray(raw)) return [];
  const rules = new Map<string, QuickWriteContextRule>();
  for (const entry of raw) {
    const source = record(entry);
    const kind = source['kind'];
    const subject = line(source['subject'], 253);
    const label = line(source['label'], 253);
    const allow = source['allow'];
    if ((kind !== 'app' && kind !== 'site') || subject === null || label === null) continue;
    if (typeof allow !== 'boolean') continue;
    rules.set(`${kind}:${subject}`, { kind, subject, label, allow });
    if (rules.size === MAX_QUICK_WRITE_CONTEXT_RULES) break;
  }
  return [...rules.values()];
}

/** Reads saved or sent preferences; anything missing or malformed keeps `fallback`'s value. */
export function normalizeQuickWritePreferences(
  raw: unknown,
  fallback: QuickWritePreferences = DEFAULT_QUICK_WRITE_PREFERENCES,
): QuickWritePreferences {
  const source = record(raw);
  const chords = record(source['chords']);
  const flag = (key: 'handsFree' | 'cleanUp' | 'showWords' | 'muteOthers' | 'keepHistory') =>
    typeof source[key] === 'boolean' ? (source[key] as boolean) : fallback[key];
  const chord = (mode: QuickWriteMode) =>
    isQuickWriteChord(mode, chords[mode])
      ? (chords[mode] as QuickWriteChord)
      : fallback.chords[mode];
  const model = source['model'];
  return {
    chords: { dictate: chord('dictate'), speak: chord('speak'), type: chord('type') },
    handsFree: flag('handsFree'),
    cleanUp: flag('cleanUp'),
    showWords: flag('showWords'),
    muteOthers: flag('muteOthers'),
    keepHistory: flag('keepHistory'),
    words: 'words' in source ? normalizeQuickWriteWords(source['words']) : fallback.words,
    model: typeof model === 'string' && model.length <= 300 ? model : fallback.model,
    engine: (QUICK_WRITE_ENGINES as readonly unknown[]).includes(source['engine'])
      ? (source['engine'] as QuickWriteEngine)
      : fallback.engine,
    excludedApps:
      'excludedApps' in source ? normalizeApps(source['excludedApps']) : fallback.excludedApps,
    windowText:
      source['windowText'] === 'ask' || source['windowText'] === 'never'
        ? source['windowText']
        : fallback.windowText,
    contextRules:
      'contextRules' in source ? normalizeRules(source['contextRules']) : fallback.contextRules,
  };
}

export const QUICK_WRITE_APP_KINDS = [
  'mail',
  'chat',
  'document',
  'code',
  'browser',
  'other',
] as const;

/** The kind of app text is going to, which is all the server is told about it. */
export type QuickWriteAppKind = (typeof QUICK_WRITE_APP_KINDS)[number];

/** What the panel is asked to do. `id` names one press; every answer carries it back. */
export type QuickWritePanelRequest =
  | {
      kind: 'begin';
      id: number;
      mode: QuickWriteMode;
      /** Listening goes on after the key came up, until the next tap. */
      handsFree: boolean;
      appName: string;
      cleanUp: boolean;
      showWords: boolean;
      words: string[];
      engine: QuickWriteEngine;
    }
  /** What the focused field turned out to be, a moment after the press. */
  | {
      kind: 'about';
      id: number;
      appKind: QuickWriteAppKind;
      hasSelection: boolean;
      /** Whether text can go into this app, or will only be copied. */
      typesHere: boolean;
    }
  | { kind: 'mode'; id: number; mode: QuickWriteMode }
  | { kind: 'finish'; id: number }
  /** Recording stops by itself after this many more seconds. */
  | { kind: 'limit'; id: number; seconds: number }
  /** Another press came while this one is still at work, and was not taken. */
  | { kind: 'busy'; id: number }
  | { kind: 'escape'; id: number }
  | { kind: 'cancel'; id: number }
  /** Everything recognised on this computer so far, in full each time. */
  | { kind: 'heard'; id: number; text: string };

/** Where the text ended up, and why when it is not where it was meant to go. */
export interface QuickWriteOutcome {
  where: 'typed' | 'copied' | 'refused';
  reason?: QuickWriteReason;
}

export const QUICK_WRITE_REASONS = [
  'no-field',
  'app-excluded',
  'secure-field',
  'focus-moved',
  'selection-changed',
  'selection-cut',
  'code-lines',
  'unknown-lines',
  'accessibility-off',
  'failed',
] as const;

export type QuickWriteReason = (typeof QUICK_WRITE_REASONS)[number];

export const QUICK_WRITE_PHASES = ['working', 'tidying', 'draft', 'resting'] as const;

/**
 * How far the panel is with a press, which decides what another press may do.
 * `working` cannot be overtaken. `tidying` goes on by itself behind the next
 * press. `draft` waits for the person, and gives way only to a new request.
 * `resting` has nothing left to do.
 */
export type QuickWritePhase = (typeof QUICK_WRITE_PHASES)[number];

/** What goes with a writing request, as the shell gathered it. */
export interface QuickWriteContext {
  selection: string;
  selectionCut: boolean;
  /** The text Quick Write last put into this same app, when nothing is selected. */
  previous: string;
  model: string;
}

/** The window's text, when the person allowed it for this app or site. */
export type QuickWriteWindowReading = { state: 'allowed'; text: string } | { state: 'refused' };

export type QuickWriteLayout = 'bar' | 'field' | 'card';

export interface QuickWriteRecord {
  id: string;
  at: string;
  kind: 'dictation' | 'request';
  appKind: QuickWriteAppKind;
  /** What was said or asked. */
  asked: string;
  /** The selected text it was about, when there was any. */
  source: string;
  /** What came back. */
  text: string;
}

/** What the settings page can ask of the shell beyond saving preferences. */
export interface HostQuickWriteSettings {
  applications(): Promise<QuickWriteApp[]>;
  builtInExclusions(): Promise<QuickWriteApp[]>;
  history(): Promise<QuickWriteRecord[]>;
  deleteRecord(id: string): Promise<void>;
  clearHistory(): Promise<void>;
  exportHistory(): Promise<{ saved: boolean }>;
  status(language: string): Promise<QuickWriteStatus>;
  /** Downloads the language macOS recognises speech with. */
  installDeviceSpeech(language: string): Promise<void>;
}

export interface QuickWriteStatus {
  /** `listening` is the only state in which a held key does anything. */
  state: 'off' | 'listening' | 'no-accessibility' | 'failed';
  deviceSpeech: QuickWriteDeviceSpeech;
  /** A held key has arrived since Quick Write was turned on. */
  keySeen: boolean;
  /** Keys that start the system's own dictation when they are pressed twice. */
  systemDictationKeys: QuickWriteKey[];
}

/** The panel's own bridge. Present only in the window the shell opens for it. */
export interface HostQuickWritePanel {
  onRequest(callback: (request: QuickWritePanelRequest) => void): () => void;
  /** The page is ready to be asked. Nothing is sent before this. */
  ready(): void;
  setLayout(id: number, layout: QuickWriteLayout): void;
  setPhase(id: number, phase: QuickWritePhase): void;
  deviceSpeech(language: string): Promise<QuickWriteDeviceSpeech>;
  startSpeech(id: number, language: string): Promise<void>;
  /** 16 kHz mono 16-bit samples for the recogniser on this computer. */
  sendAudio(id: number, samples: ArrayBuffer): void;
  finishSpeech(id: number): Promise<string>;
  context(id: number): Promise<QuickWriteContext>;
  /**
   * Asks the person when no answer is saved. The shell draws the question, so
   * the page cannot answer it.
   */
  readWindow(id: number): Promise<QuickWriteWindowReading>;
  /** Puts text into the app this press began over, once. */
  insert(id: number, result: QuickWriteResult): Promise<QuickWriteOutcome>;
  copy(id: number, result: QuickWriteResult): Promise<QuickWriteOutcome>;
  close(id: number): void;
}

export interface QuickWriteResult {
  kind: QuickWriteRecord['kind'];
  text: string;
  asked: string;
  source: string;
}

export const MAX_QUICK_WRITE_TEXT_LENGTH = 20_000;

/** How long a press may record before it finishes by itself. */
export const QUICK_WRITE_RECORDING_LIMIT_MS = 5 * 60_000;
/** How long before that the panel says so. */
export const QUICK_WRITE_LIMIT_WARNING_MS = 60_000;

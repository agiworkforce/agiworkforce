import type {
  QuickWriteMode,
  QuickWritePhase,
  QuickWriteOutcome,
  QuickWriteReason,
  QuickWriteResult,
} from '@agiworkforce/local-runtime-contract';

export type QuickWriteWork = 'transcribing' | 'cleaning' | 'writing';

export interface QuickWriteDraft {
  kind: QuickWriteResult['kind'];
  text: string;
  /** An answer to a question, as opposed to text meant for the app. */
  isAnswer: boolean;
  asked: string;
  source: string;
  /** Why it is shown here and not already in the app. */
  note: string | null;
  /** False once the app has said it cannot take this text. */
  canInsert: boolean;
  /** Whether asking the model again could give another text. */
  canRetry: boolean;
}

export interface QuickWriteRecording {
  at: 'recording';
  mode: Exclude<QuickWriteMode, 'type'>;
  heard: string;
  handsFree: boolean;
  /** Sound is arriving. Until then nothing said would be kept. */
  live: boolean;
  /** The microphone that has given no sound for a while. */
  silent: string | null;
  /** Set for the last stretch before recording stops by itself. */
  secondsLeft: number | null;
}

export type QuickWriteView =
  | { at: 'idle' }
  | QuickWriteRecording
  | { at: 'field'; appName: string; hasSelection: boolean }
  /** `waited` is set for a moment when another press came and could not be taken. */
  | { at: 'working'; doing: QuickWriteWork; waited?: boolean }
  | { at: 'draft'; draft: QuickWriteDraft; waited?: boolean }
  | { at: 'said'; message: string }
  | { at: 'failed'; message: string; retry: boolean; waited?: boolean };

/** What another press may do while the panel shows this. */
export function phaseOf(view: QuickWriteView): QuickWritePhase {
  if (view.at === 'working') return view.doing === 'cleaning' ? 'tidying' : 'working';
  if (view.at === 'draft') return 'draft';
  // The recording behind Try again exists nowhere else.
  if (view.at === 'failed' && view.retry) return 'working';
  return view.at === 'recording' || view.at === 'field' ? 'working' : 'resting';
}

/** Counts up to `enough` words, in languages that put no spaces between them too. */
export function hasWords(text: string, enough: number): boolean {
  let count = 0;
  for (const part of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text)) {
    if (part.isWordLike) count += 1;
    if (count === enough) return true;
  }
  return false;
}

/** Text this short and simple goes straight in; anything longer is shown first. */
const STRAIGHT_IN_CHARACTERS = 600;
const STRAIGHT_IN_LINES = 6;

export function goesStraightIn(text: string): boolean {
  return text.length <= STRAIGHT_IN_CHARACTERS && text.split('\n').length <= STRAIGHT_IN_LINES;
}

const COPIED: Record<QuickWriteReason, (appName: string) => string> = {
  'no-field': () => 'Copied. There was no text field to write in.',
  'app-excluded': (appName) => `Copied. Quick Write does not type into ${appName}.`,
  'secure-field': () => 'Copied. That is a password field.',
  'focus-moved': () => 'Copied. Another app or page came to the front.',
  'selection-changed': () => 'Copied. The selected text had changed.',
  'selection-cut': () => 'Copied.',
  'code-lines': () => 'Copied.',
  'unknown-lines': () => 'Copied.',
  'accessibility-off': () => 'Copied. Accessibility is off for this app in System Settings.',
  failed: (appName) => `Copied. It could not be typed into ${appName}.`,
};

/** What to say after the text landed. Null when it went where it was meant to. */
export function outcomeMessage(outcome: QuickWriteOutcome, appName: string): string | null {
  if (outcome.where === 'typed') return null;
  return outcome.reason ? COPIED[outcome.reason](appName) : 'Copied.';
}

const HELD_BACK: Partial<Record<QuickWriteReason, string>> = {
  'code-lines': 'Several lines would be reformatted by this editor, so copy them instead.',
  'unknown-lines':
    'This app does not say what the cursor is in, so several lines stay here. Copy them instead.',
  'selection-changed': 'The selected text has changed. Insert puts this at the cursor.',
  'selection-cut':
    'Only the first part of the selection was read, so this cannot take its place. Copy it instead.',
};

/** Reasons that Insert would meet again. */
const FINAL: ReadonlySet<QuickWriteReason> = new Set([
  'code-lines',
  'unknown-lines',
  'selection-cut',
]);

export function canStillInsert(reason: QuickWriteReason | undefined): boolean {
  return reason === undefined || !FINAL.has(reason);
}

export function heldBackNote(reason: QuickWriteReason | undefined): string {
  return (reason && HELD_BACK[reason]) ?? 'This could not be put in for you.';
}

/** Puts a word the person saved back into the spelling they gave it. */
export function spellSavedWords(text: string, words: readonly string[]): string {
  return words.reduce((current, word) => {
    // "US" and "IT" are also "us" and "it"; which one was meant takes a reading
    // of the sentence, and that is the clean-up's work.
    if (/^\p{L}{1,3}$/u.test(word)) return current;
    const pattern = word
      .split(/\s+/u)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'))
      .join('\\s+');
    return current.replace(
      new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, 'giu'),
      () => word,
    );
  }, text);
}

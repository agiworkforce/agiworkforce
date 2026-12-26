import type {
  QuickWriteMode,
  QuickWriteOutcome,
  QuickWriteReason,
} from '@agiworkforce/local-runtime-contract';

export type QuickWriteWork = 'transcribing' | 'cleaning' | 'writing';

export interface QuickWriteDraft {
  text: string;
  /** An answer to a question, as opposed to text meant for the app. */
  isAnswer: boolean;
  asked: string;
  source: string;
  /** Why it is shown here and not already in the app. */
  note: string | null;
  /** False once the app has said it cannot take this text. */
  canInsert: boolean;
}

export type QuickWriteView =
  | { at: 'idle' }
  | { at: 'recording'; mode: Exclude<QuickWriteMode, 'type'>; heard: string }
  | { at: 'field'; appName: string; hasSelection: boolean }
  | { at: 'working'; doing: QuickWriteWork }
  | { at: 'draft'; draft: QuickWriteDraft }
  | { at: 'said'; message: string }
  | { at: 'failed'; message: string; retry: boolean };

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
  'focus-moved': () => 'Copied. Another app came to the front.',
  'selection-changed': () => 'Copied. The selected text had changed.',
  'code-lines': () => 'Copied.',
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
  'selection-changed': 'The selected text has changed. Insert puts this at the cursor.',
};

export function heldBackNote(reason: QuickWriteReason | undefined): string {
  return (reason && HELD_BACK[reason]) ?? 'This could not be put in for you.';
}

/** Puts a word the person saved back into the spelling they gave it. */
export function spellSavedWords(text: string, words: readonly string[]): string {
  return words.reduce((current, word) => {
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

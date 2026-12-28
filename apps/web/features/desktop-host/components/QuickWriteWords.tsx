'use client';

import { useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  MAX_QUICK_WRITE_WORDS,
  MAX_QUICK_WRITE_WORD_LENGTH,
  type QuickWritePreferences,
} from '@agiworkforce/local-runtime-contract';
import { isImeComposingKey } from '@agiworkforce/ui/ime-composition';
import { DESKTOP_SETTINGS_BUTTON_CLASS, DesktopSettingsGroup } from './DesktopSettingsRow';

const HEADING = 'Words to recognize';
const HINT = 'Names and terms, spelled the way you write them.';
const FIELD_LABEL = 'Word or name to recognize';
const PLACEHOLDER = 'Add a word or name';
const ADD_LABEL = 'Add';
const LIST_LABEL = 'Saved words';

function wordProblem(word: string, words: readonly string[]): string | null {
  if (word.length > MAX_QUICK_WRITE_WORD_LENGTH) {
    return `Use up to ${MAX_QUICK_WRITE_WORD_LENGTH} characters.`;
  }
  const saved = words.find((known) => known.toLowerCase() === word.toLowerCase());
  if (saved !== undefined) return `${saved} is already in the list.`;
  if (words.length >= MAX_QUICK_WRITE_WORDS) {
    return `The list is full at ${MAX_QUICK_WRITE_WORDS} words. Remove one to add another.`;
  }
  return null;
}

export function QuickWriteWords({
  words,
  onEdit,
}: {
  words: readonly string[];
  /** Resolves true when the app kept the change. */
  onEdit: (change: (current: QuickWritePreferences) => QuickWritePreferences) => Promise<boolean>;
}) {
  const problemId = useId();
  const field = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const add = async () => {
    const word = draft.replace(/\s+/gu, ' ').trim();
    if (word === '' || saving) return;
    const found = wordProblem(word, words);
    setProblem(found);
    if (found !== null) return;
    setSaving(true);
    const kept = await onEdit((current) => ({ ...current, words: [...current.words, word] }));
    setSaving(false);
    if (kept) setDraft('');
  };

  const remove = (word: string) => {
    setProblem(null);
    field.current?.focus();
    void onEdit((current) => ({
      ...current,
      words: current.words.filter((known) => known !== word),
    }));
  };

  return (
    <DesktopSettingsGroup title={HEADING} hint={HINT}>
      <div className="flex flex-col gap-2 border-b border-[var(--settings-border)] py-[14px]">
        <div className="flex gap-2">
          <input
            ref={field}
            type="text"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setProblem(null);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || isImeComposingKey(event.nativeEvent)) return;
              event.preventDefault();
              void add();
            }}
            placeholder={PLACEHOLDER}
            aria-label={FIELD_LABEL}
            aria-invalid={problem !== null || undefined}
            aria-describedby={problem === null ? undefined : problemId}
            autoComplete="off"
            spellCheck={false}
            className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-sm text-foreground placeholder:text-muted-foreground"
          />
          <button
            type="button"
            className={DESKTOP_SETTINGS_BUTTON_CLASS}
            disabled={draft.trim() === '' || saving}
            onClick={() => void add()}
          >
            {ADD_LABEL}
          </button>
        </div>
        {problem !== null && (
          <p
            id={problemId}
            role="alert"
            className="text-sm text-[var(--settings-destructive-text)]"
          >
            {problem}
          </p>
        )}
        {words.length > 0 && (
          <ul
            aria-label={LIST_LABEL}
            className="flex max-h-48 flex-wrap items-center gap-1.5 overflow-y-auto"
          >
            {words.toReversed().map((word) => (
              <li
                key={word}
                className="flex max-w-full items-center gap-0.5 rounded-sm border border-border bg-muted py-0.5 ps-2 pe-0.5 text-sm text-foreground"
              >
                <span className="break-all">{word}</span>
                <button
                  type="button"
                  aria-label={`Remove ${word}`}
                  onClick={() => remove(word)}
                  className="flex h-6 w-6 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                >
                  <X aria-hidden="true" className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </DesktopSettingsGroup>
  );
}

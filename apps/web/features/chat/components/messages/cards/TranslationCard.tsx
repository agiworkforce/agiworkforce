'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Check, Copy } from '@agiworkforce/icons';
import type { TranslationCardBody, TranslationCardRow } from '@agiworkforce/types';
import { cn } from '@shared/lib/utils';
import { toastCopied } from '../../../lib/copied-toast';

export const TRANSLATION_COPIED_MESSAGE = 'Copied';
export const TRANSLATION_COPY_FAILED_MESSAGE =
  "Couldn't copy that. Select the text and copy it instead.";
const COPY_CONFIRMATION_MS = 2_000;

export function translationCardLabel(body: TranslationCardBody): string {
  return `Translations from ${body.sourceLanguage}`;
}

export function translationCopyLabel(row: TranslationCardRow): string {
  return `Copy ${row.language} translation`;
}

function CopyTranslationButton({ row }: { row: TranslationCardRow }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(row.text);
      toastCopied(TRANSLATION_COPIED_MESSAGE);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), COPY_CONFIRMATION_MS);
    } catch {
      toast.error(TRANSLATION_COPY_FAILED_MESSAGE);
    }
  };

  const Icon = copied ? Check : Copy;
  return (
    <button
      type="button"
      aria-label={translationCopyLabel(row)}
      onClick={() => void copy()}
      className={cn(
        'inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-[color:var(--chat-text-muted)] transition-colors hover:bg-[var(--chat-surface-hover)] hover:text-[color:var(--chat-text-secondary)] motion-reduce:transition-none pointer-coarse:size-11',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]',
      )}
    >
      <Icon className="size-4" aria-hidden="true" />
    </button>
  );
}

export function TranslationCard({ body }: { body: TranslationCardBody }) {
  return (
    <ul
      aria-label={translationCardLabel(body)}
      data-testid="translation-card"
      className="my-2 flex flex-col gap-3 text-base leading-[26px] text-[color:var(--chat-text-primary)]"
    >
      {body.translations.map((row, index) => (
        <li
          key={`${index}-${row.language}`}
          data-testid="translation-row"
          className="flex min-w-0 items-start gap-2"
        >
          <div className="min-w-0 flex-1">
            <p className="whitespace-pre-wrap break-words">
              <span className="font-semibold">{row.language}</span>
              {row.register ? (
                <span className="text-[color:var(--chat-text-secondary)]"> ({row.register})</span>
              ) : null}
              <span className="font-semibold">:</span> {row.text}
            </p>
            {row.pronunciation ? (
              <p className="whitespace-pre-wrap break-words italic text-[color:var(--chat-text-secondary)]">
                {row.pronunciation}
              </p>
            ) : null}
          </div>
          <CopyTranslationButton row={row} />
        </li>
      ))}
    </ul>
  );
}

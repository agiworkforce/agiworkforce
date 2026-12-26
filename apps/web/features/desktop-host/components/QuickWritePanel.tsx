'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowUp, CircleAlert, X } from '@agiworkforce/icons';
import { Spinner } from '@agiworkforce/ui';
import { isImeComposingKey } from '@agiworkforce/unified-chat/ime-composition';
import { waveformBarPercent } from '@features/chat/lib/dictation-machine';
import { usePrefersReducedMotion } from '@features/support/hooks/usePrefersReducedMotion';
import { useQuickWrite } from '../hooks/use-quick-write';
import type { QuickWriteDraft, QuickWriteWork } from '../lib/quick-write-view';

export const QUICK_WRITE_COPY = {
  label: 'Quick Write',
  outsideShell: 'Quick Write opens from the desktop app, over the app you are writing in.',
  dictating: 'Listening',
  speaking: 'Say what to write',
  cancel: 'Cancel',
  close: 'Close',
  placeholder: 'What should AGI write?',
  placeholderSelection: 'What should AGI do with the selected text?',
  send: 'Write',
  insert: 'Insert',
  copy: 'Copy',
  retry: 'Try again',
  answer: 'Answer',
  draft: 'Draft',
  check: 'Check it before you send it. AGI can make mistakes.',
} as const;

const WORK_LABELS: Record<QuickWriteWork, string> = {
  transcribing: 'Writing down what you said',
  cleaning: 'Cleaning up. Esc keeps your words as you said them.',
  writing: 'Writing',
};

const ROUND_CONTROL_CLASS =
  'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--chat-border-strong)] text-[var(--chat-text-secondary)] transition-colors hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)]';
const TEXT_BUTTON_CLASS =
  'h-8 shrink-0 rounded-md border border-border px-3 text-sm text-foreground transition-colors hover:bg-muted';
const MAIN_BUTTON_CLASS =
  'h-8 shrink-0 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90';

function Bars({ levels }: { levels: readonly number[] }) {
  const still = usePrefersReducedMotion();
  if (still) {
    return (
      <span
        className="h-0.5 w-10 shrink-0 rounded-full bg-[var(--chat-accent-primary)]"
        aria-hidden
      />
    );
  }
  return (
    <span
      className="flex h-6 w-14 shrink-0 items-center justify-end gap-0.5 overflow-hidden"
      aria-hidden
    >
      {levels.map((level, index) => (
        <span
          key={index}
          className="w-0.5 shrink-0 rounded-full bg-[var(--chat-accent-primary)]"
          style={{ height: `${waveformBarPercent(level)}%` }}
        />
      ))}
    </span>
  );
}

function CloseButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className={ROUND_CONTROL_CLASS}>
      <X className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

function InstructionField({
  hasSelection,
  onSubmit,
}: {
  hasSelection: boolean;
  onSubmit: (instruction: string) => void;
}) {
  const [text, setText] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const label = hasSelection ? QUICK_WRITE_COPY.placeholderSelection : QUICK_WRITE_COPY.placeholder;

  useEffect(() => {
    field.current?.focus();
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || isImeComposingKey(event)) return;
    event.preventDefault();
    onSubmit(text);
  };

  return (
    <form
      className="flex min-w-0 flex-1 items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(text);
      }}
    >
      <textarea
        ref={field}
        rows={3}
        value={text}
        aria-label={label}
        placeholder={label}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={handleKeyDown}
        className="min-w-0 flex-1 resize-none bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
      />
      <button
        type="submit"
        aria-label={QUICK_WRITE_COPY.send}
        disabled={text.trim() === ''}
        className={`${ROUND_CONTROL_CLASS} disabled:cursor-not-allowed disabled:opacity-50`}
      >
        <ArrowUp className="h-4 w-4" aria-hidden="true" />
      </button>
    </form>
  );
}

function DraftCard({
  draft,
  onInsert,
  onCopy,
  onRetry,
  onClose,
}: {
  draft: QuickWriteDraft;
  onInsert: () => void;
  onCopy: () => void;
  onRetry: () => void;
  onClose: () => void;
}) {
  const heading = draft.isAnswer ? QUICK_WRITE_COPY.answer : QUICK_WRITE_COPY.draft;
  const main = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    main.current?.focus();
  }, []);

  return (
    <section aria-label={heading} className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-sm font-medium text-foreground">{heading}</h1>
        <CloseButton label={QUICK_WRITE_COPY.close} onClick={onClose} />
      </div>
      <p
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words text-sm text-foreground"
      >
        {draft.text}
      </p>
      <p className="text-xs text-muted-foreground">{draft.note ?? QUICK_WRITE_COPY.check}</p>
      <div className="flex items-center justify-end gap-2">
        {draft.asked !== '' && (
          <button type="button" onClick={onRetry} className={TEXT_BUTTON_CLASS}>
            {QUICK_WRITE_COPY.retry}
          </button>
        )}
        <button
          type="button"
          ref={draft.canInsert ? undefined : main}
          onClick={onCopy}
          className={draft.canInsert ? TEXT_BUTTON_CLASS : MAIN_BUTTON_CLASS}
        >
          {QUICK_WRITE_COPY.copy}
        </button>
        {draft.canInsert && (
          <button type="button" ref={main} onClick={onInsert} className={MAIN_BUTTON_CLASS}>
            {QUICK_WRITE_COPY.insert}
          </button>
        )}
      </div>
    </section>
  );
}

/** The panel the desktop shell opens over the app a person is writing in. */
export function QuickWritePanel() {
  const quickWrite = useQuickWrite();
  const { view } = quickWrite;

  return (
    <main
      id="main-content"
      aria-label={QUICK_WRITE_COPY.label}
      className={`flex h-dvh w-full gap-3 overflow-hidden bg-background text-foreground ${
        view.at === 'draft' || view.at === 'field' ? 'p-4' : 'items-center px-4'
      }`}
    >
      {!quickWrite.available && (
        <p className="text-sm text-muted-foreground">{QUICK_WRITE_COPY.outsideShell}</p>
      )}

      {view.at === 'recording' && (
        <>
          <Bars levels={quickWrite.bars} />
          {/* The newest words stay in sight: the line grows from the right. */}
          <p className="flex min-w-0 flex-1 justify-end overflow-hidden whitespace-nowrap text-sm">
            <span
              className={view.heard === '' ? 'mr-auto text-muted-foreground' : 'text-foreground'}
            >
              {view.heard ||
                (view.mode === 'speak' ? QUICK_WRITE_COPY.speaking : QUICK_WRITE_COPY.dictating)}
            </span>
          </p>
          <CloseButton label={QUICK_WRITE_COPY.cancel} onClick={quickWrite.close} />
        </>
      )}

      {view.at === 'field' && (
        <>
          <InstructionField hasSelection={view.hasSelection} onSubmit={quickWrite.submit} />
          <CloseButton label={QUICK_WRITE_COPY.cancel} onClick={quickWrite.close} />
        </>
      )}

      {view.at === 'working' && (
        <>
          <Spinner size="sm" aria-hidden="true" />
          <p role="status" className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
            {WORK_LABELS[view.doing]}
          </p>
          <CloseButton label={QUICK_WRITE_COPY.cancel} onClick={quickWrite.close} />
        </>
      )}

      {view.at === 'draft' && (
        <DraftCard
          draft={view.draft}
          onInsert={() => quickWrite.insert(view.draft)}
          onCopy={() => quickWrite.copy(view.draft)}
          onRetry={quickWrite.retry}
          onClose={quickWrite.close}
        />
      )}

      {view.at === 'said' && (
        <p role="status" className="min-w-0 flex-1 text-sm">
          {view.message}
        </p>
      )}

      {view.at === 'failed' && (
        <>
          <CircleAlert
            className="h-4 w-4 shrink-0 text-[var(--chat-destructive-text)]"
            aria-hidden
          />
          <p role="alert" className="line-clamp-2 min-w-0 flex-1 text-sm">
            {view.message}
          </p>
          {view.retry && (
            <button type="button" onClick={quickWrite.retry} className={TEXT_BUTTON_CLASS}>
              {QUICK_WRITE_COPY.retry}
            </button>
          )}
          <CloseButton label={QUICK_WRITE_COPY.close} onClick={quickWrite.close} />
        </>
      )}
    </main>
  );
}

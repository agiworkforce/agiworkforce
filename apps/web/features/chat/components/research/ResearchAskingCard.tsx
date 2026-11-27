'use client';

import { useCallback, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { CLARIFY_OTHER_MAX_LENGTH, type ClarifyQuestion } from '@agiworkforce/types';
import { cn } from '@shared/lib/utils';
import { clarifyAnswersGuidance, type ClarifyDraftAnswer } from '../../utils/research-plan';
import { useAutoProceed } from './useAutoProceed';

const HEADING = 'A few details before I search';
const OTHER_LABEL = 'Other';
const OTHER_PLACEHOLDER = 'Your answer';
const CONTINUE_LABEL = 'Continue';
const SKIP_LABEL = 'Skip';

export const RESEARCH_CARD_CLASS =
  'rounded-[var(--chat-radius-2xl)] border border-[var(--chat-border-subtle)] bg-[var(--chat-surface-elevated)] px-5 py-4';
export const RESEARCH_FILLED_PILL_CLASS =
  'inline-flex h-9 shrink-0 items-center gap-2 rounded-full bg-[var(--chat-text-primary)] px-3.5 text-sm font-medium text-[var(--chat-bg)] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] disabled:opacity-40 pointer-coarse:min-h-11';
export const RESEARCH_OUTLINE_PILL_CLASS =
  'inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-[var(--chat-border-subtle)] px-3.5 text-sm font-medium text-[var(--chat-text-primary)] transition-colors hover:bg-[var(--chat-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] disabled:opacity-40 pointer-coarse:min-h-11';
const CHOICE_PILL_CLASS =
  'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11';

export interface ResearchAskingCardProps {
  questions: readonly ClarifyQuestion[];
  busy?: boolean;
  autoSkipSeconds: number;
  countdownActive: boolean;
  onAnswer: (guidance: string) => void;
  onSkip: () => void;
}

type Draft = Record<string, ClarifyDraftAnswer & { otherOpen: boolean }>;

function emptyDraft(questions: readonly ClarifyQuestion[]): Draft {
  return Object.fromEntries(
    questions.map((question) => [
      question.id,
      { optionIds: [], otherText: '', otherOpen: question.options.length === 0 },
    ]),
  );
}

export function ResearchAskingCard({
  questions,
  busy = false,
  autoSkipSeconds,
  countdownActive,
  onAnswer,
  onSkip,
}: ResearchAskingCardProps) {
  const cardRef = useRef<HTMLElement>(null);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(questions));
  const countdown = useAutoProceed({
    seconds: autoSkipSeconds,
    active: countdownActive && !busy,
    onElapse: onSkip,
    cardRef,
  });
  const { stop } = countdown;

  const update = useCallback(
    (questionId: string, next: (current: Draft[string]) => Draft[string]) => {
      stop();
      setDraft((current) => {
        const entry = current[questionId] ?? { optionIds: [], otherText: '', otherOpen: false };
        return { ...current, [questionId]: next(entry) };
      });
    },
    [stop],
  );

  const choose = (question: ClarifyQuestion, optionId: string) =>
    update(question.id, (entry) => {
      const selected = entry.optionIds.includes(optionId);
      const optionIds = question.multiSelect
        ? selected
          ? entry.optionIds.filter((id) => id !== optionId)
          : [...entry.optionIds, optionId]
        : selected
          ? []
          : [optionId];
      return { optionIds, otherText: '', otherOpen: false };
    });

  const guidance = clarifyAnswersGuidance(questions, draft);

  return (
    <section
      ref={cardRef}
      className={RESEARCH_CARD_CLASS}
      aria-labelledby="research-asking-heading"
      data-testid="research-asking-card"
    >
      <h3
        id="research-asking-heading"
        className="text-[length:var(--chat-type-body-size)] font-medium leading-[var(--chat-type-body-height)] text-[var(--chat-text-primary)]"
      >
        {HEADING}
      </h3>

      <div className="mt-3 flex flex-col gap-4">
        {questions.map((question) => {
          const entry = draft[question.id] ?? { optionIds: [], otherText: '', otherOpen: false };
          return (
            <fieldset key={question.id} className="flex flex-col gap-2">
              <legend className="mb-2 text-[length:var(--chat-type-body-size)] leading-[var(--chat-type-body-height)] text-[var(--chat-text-primary)]">
                {question.question}
              </legend>
              <div className="flex flex-wrap gap-2">
                {question.options.map((option) => {
                  const selected = entry.optionIds.includes(option.id);
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={selected}
                      disabled={busy}
                      title={option.description || undefined}
                      onClick={() => choose(question, option.id)}
                      className={cn(
                        CHOICE_PILL_CLASS,
                        selected
                          ? 'border-[var(--chat-text-primary)] text-[var(--chat-text-primary)]'
                          : 'border-[var(--chat-border-subtle)] text-[var(--chat-text-secondary)] hover:text-[var(--chat-text-primary)]',
                      )}
                    >
                      {selected ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
                      {option.label}
                    </button>
                  );
                })}
                {question.isOther && question.options.length > 0 ? (
                  <button
                    type="button"
                    aria-pressed={entry.otherOpen}
                    disabled={busy}
                    onClick={() =>
                      update(question.id, (current) => ({
                        optionIds: [],
                        otherText: current.otherText,
                        otherOpen: !current.otherOpen,
                      }))
                    }
                    className={cn(
                      CHOICE_PILL_CLASS,
                      entry.otherOpen
                        ? 'border-[var(--chat-text-primary)] text-[var(--chat-text-primary)]'
                        : 'border-[var(--chat-border-subtle)] text-[var(--chat-text-secondary)] hover:text-[var(--chat-text-primary)]',
                    )}
                  >
                    {OTHER_LABEL}
                  </button>
                ) : null}
              </div>
              {entry.otherOpen ? (
                <input
                  type="text"
                  value={entry.otherText}
                  maxLength={CLARIFY_OTHER_MAX_LENGTH}
                  disabled={busy}
                  placeholder={OTHER_PLACEHOLDER}
                  aria-label={
                    question.options.length === 0
                      ? question.question
                      : `${OTHER_LABEL}: ${question.question}`
                  }
                  onChange={(event) => {
                    const text = event.target.value;
                    update(question.id, () => ({
                      optionIds: [],
                      otherText: text,
                      otherOpen: true,
                    }));
                  }}
                  className="h-10 w-full rounded-xl border border-[var(--chat-border-subtle)] bg-transparent px-3 text-[length:var(--chat-type-body-size)] text-[var(--chat-text-primary)] placeholder:text-[var(--chat-text-placeholder)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]"
                />
              ) : null}
            </fieldset>
          );
        })}
      </div>

      <div className="mt-4 flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onSkip}
          className={RESEARCH_OUTLINE_PILL_CLASS}
          aria-label={SKIP_LABEL}
          data-testid="research-asking-skip"
        >
          {SKIP_LABEL}
          {countdown.remaining !== null ? (
            <span aria-hidden="true" className="tabular-nums text-[var(--chat-text-secondary)]">
              {countdown.remaining}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          disabled={busy || guidance.length === 0}
          onClick={() => onAnswer(guidance)}
          className={RESEARCH_FILLED_PILL_CLASS}
          data-testid="research-asking-continue"
        >
          {CONTINUE_LABEL}
        </button>
      </div>
    </section>
  );
}

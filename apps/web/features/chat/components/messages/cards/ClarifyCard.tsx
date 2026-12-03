'use client';

import { useCallback, useId, useMemo, useState } from 'react';
import { Spinner } from '@agiworkforce/ui';
import { Check } from '@agiworkforce/icons';
import type {
  ClarifyAnswer,
  ClarifyCardBody,
  ClarifyQuestion,
  InteractiveCard,
  InteractiveCardResponsePayload,
} from '@agiworkforce/types';
import { CLARIFY_OTHER_MAX_LENGTH } from '@agiworkforce/types';
import { cn } from '@shared/lib/utils';

export interface ClarifyCardContext {
  canRespond: boolean;
  onRespond?: (cardId: string, payload: InteractiveCardResponsePayload) => void;
  submitting?: boolean;
  submissionError?: string;
  /** Why a reply cannot be sent right now, as the other interactive cards show it. */
  sendBlockedReason?: string;
}

const NOT_ANSWERABLE_HERE = 'Answering is not available in this view.';

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]';
const OPTION_BUTTON = cn(
  'flex min-h-9 w-full flex-col items-start gap-0.5 rounded-xl border px-3 py-2 text-start text-sm transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
  FOCUS_RING,
);
const PRIMARY_BUTTON = cn(
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl bg-[var(--chat-accent-primary)] px-3 text-sm font-medium text-[var(--chat-accent-on-primary)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none pointer-coarse:min-h-11',
  FOCUS_RING,
);
const TEXT_BUTTON = cn(
  'inline-flex min-h-9 items-center rounded-xl px-3 text-sm text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none pointer-coarse:min-h-11',
  FOCUS_RING,
);

interface ClarifyCardProps {
  card: InteractiveCard;
  body: ClarifyCardBody;
  ctx: ClarifyCardContext;
}

type Draft = Record<string, { optionIds: string[]; otherText: string }>;

function emptyDraft(questions: readonly ClarifyQuestion[]): Draft {
  return Object.fromEntries(questions.map((q) => [q.id, { optionIds: [], otherText: '' }]));
}

function describeAnswer(answer: ClarifyAnswer | undefined): string {
  if (!answer) return 'No answer';
  if (answer.kind === 'skipped') return 'Skipped';
  if (answer.kind === 'other') return answer.text;
  return answer.labels.length > 0 ? answer.labels.join(', ') : answer.optionIds.join(', ');
}

export function ClarifyCard({ card, body, ctx }: ClarifyCardProps) {
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(body.questions));
  const idBase = useId();

  const isPending = body.state.status === 'pending';
  const interactive = isPending && ctx.canRespond && typeof ctx.onRespond === 'function';
  const submitting = ctx.submitting === true;

  const answersById = useMemo(() => {
    if (body.state.status !== 'answered') return new Map<string, ClarifyAnswer>();
    return new Map(body.state.answers.map((a) => [a.questionId, a]));
  }, [body.state]);

  const toggleOption = useCallback((question: ClarifyQuestion, optionId: string) => {
    setDraft((prev) => {
      const current = prev[question.id] ?? { optionIds: [], otherText: '' };
      const selected = current.optionIds.includes(optionId);
      const optionIds = question.multiSelect
        ? selected
          ? current.optionIds.filter((id) => id !== optionId)
          : [...current.optionIds, optionId]
        : selected
          ? []
          : [optionId];
      return { ...prev, [question.id]: { optionIds, otherText: '' } };
    });
  }, []);

  const setOtherText = useCallback((questionId: string, text: string) => {
    setDraft((prev) => ({
      ...prev,
      [questionId]: { optionIds: [], otherText: text.slice(0, CLARIFY_OTHER_MAX_LENGTH) },
    }));
  }, []);

  const canSubmit = useMemo(() => {
    if (!interactive) return false;
    return body.questions.some((q) => {
      const entry = draft[q.id];
      return (entry?.optionIds.length ?? 0) > 0 || (entry?.otherText.trim().length ?? 0) > 0;
    });
  }, [body.questions, draft, interactive]);

  const submit = useCallback(() => {
    if (!ctx.onRespond) return;
    ctx.onRespond(card.cardId, {
      kind: 'answers',
      answers: body.questions.map((q) => {
        const entry = draft[q.id] ?? { optionIds: [], otherText: '' };
        if (entry.otherText.trim().length > 0) {
          return { question_id: q.id, text: entry.otherText.trim() };
        }
        if (entry.optionIds.length > 0) {
          return { question_id: q.id, option_ids: entry.optionIds };
        }
        return { question_id: q.id, skipped: true };
      }),
    });
  }, [body.questions, card.cardId, ctx, draft]);

  const blockedId = `${idBase}-blocked`;
  const dismiss = useCallback(() => {
    ctx.onRespond?.(card.cardId, { kind: 'dismiss' });
  }, [card.cardId, ctx]);

  return (
    <section
      aria-label={card.fallback.headline}
      data-testid="interactive-card-clarify"
      data-card-kind={card.kind}
      data-card-state={body.state.status}
      className={cn(
        'my-2 rounded-xl border px-4 py-3',
        'border-[var(--chat-border-strong)] bg-[var(--chat-surface-hover)]',
      )}
    >
      <p className="text-sm font-semibold text-foreground">
        {body.prompt ?? card.fallback.headline}
      </p>

      {body.state.status === 'expired' && (
        <p className="mt-1 text-sm text-muted-foreground">
          These questions are no longer answerable
          {body.state.reason === 'checkpoint_gone'
            ? ': the turn that asked them has ended.'
            : body.state.reason === 'turn_failed'
              ? ': that turn failed.'
              : ': they were superseded by a newer message.'}
        </p>
      )}

      {body.state.status === 'dismissed' && (
        <p className="mt-1 text-sm text-muted-foreground">
          You answered in your own words instead.
        </p>
      )}

      <div className="mt-3 flex flex-col gap-4">
        {body.questions.map((question) => {
          const entry = draft[question.id] ?? { optionIds: [], otherText: '' };
          const settled = answersById.get(question.id);

          return (
            <div
              key={question.id}
              role="group"
              aria-labelledby={`${idBase}-${question.id}`}
              className="flex flex-col gap-1.5"
            >
              <div className="flex items-baseline gap-2" id={`${idBase}-${question.id}`}>
                <span className="rounded-compact bg-[var(--chat-surface-base)] px-1.5 py-0.5 text-caption font-medium text-muted-foreground">
                  {question.header}
                </span>
                <span className="text-sm text-foreground">{question.question}</span>
              </div>

              {body.state.status === 'answered' ? (
                <p className="text-sm text-muted-foreground">{describeAnswer(settled)}</p>
              ) : (
                <>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {question.options.map((option) => {
                      const selected = entry.optionIds.includes(option.id);
                      return (
                        <button
                          key={option.id}
                          type="button"
                          disabled={!interactive}
                          aria-pressed={selected}
                          aria-labelledby={`${idBase}-${question.id}-${option.id}`}
                          aria-describedby={
                            [
                              option.description
                                ? `${idBase}-${question.id}-${option.id}-hint`
                                : '',
                              isPending && !interactive ? blockedId : '',
                            ]
                              .filter(Boolean)
                              .join(' ') || undefined
                          }
                          onClick={() => toggleOption(question, option.id)}
                          className={cn(
                            OPTION_BUTTON,
                            selected
                              ? 'border-[var(--chat-accent-primary)] bg-[var(--chat-accent-primary)]/10 text-foreground'
                              : 'border-[var(--chat-border)] text-foreground hover:bg-[var(--chat-surface-base)]',
                            !interactive && 'cursor-default opacity-70',
                          )}
                        >
                          <span
                            id={`${idBase}-${question.id}-${option.id}`}
                            className="inline-flex items-center gap-1.5 font-medium"
                          >
                            {selected && <Check className="h-4 w-4" aria-hidden="true" />}
                            {option.label}
                          </span>
                          {option.description ? (
                            <span
                              id={`${idBase}-${question.id}-${option.id}-hint`}
                              className="text-sm text-muted-foreground"
                            >
                              {option.description}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>

                  {question.isOther && (
                    <input
                      type="text"
                      value={entry.otherText}
                      disabled={!interactive}
                      maxLength={CLARIFY_OTHER_MAX_LENGTH}
                      onChange={(e) => setOtherText(question.id, e.target.value)}
                      placeholder="Something else…"
                      aria-label={`Other answer for ${question.header}`}
                      className={cn(
                        'mt-1 min-h-9 w-full rounded-xl border border-[var(--chat-border)] bg-transparent px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground disabled:opacity-70 pointer-coarse:min-h-11',
                        FOCUS_RING,
                      )}
                    />
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>

      {isPending && !interactive ? (
        <p id={blockedId} className="mt-3 text-sm text-muted-foreground" role="status">
          {ctx.sendBlockedReason ?? NOT_ANSWERABLE_HERE}
        </p>
      ) : null}

      {interactive && (
        <div className="mt-3 flex items-center gap-2" aria-busy={submitting}>
          <button
            type="button"
            disabled={!canSubmit || submitting}
            onClick={submit}
            className={PRIMARY_BUTTON}
          >
            {submitting ? <Spinner className="h-3 w-3" /> : null}
            {submitting ? 'Sending' : 'Send answers'}
          </button>
          <button type="button" disabled={submitting} onClick={dismiss} className={TEXT_BUTTON}>
            I'll just type it
          </button>
        </div>
      )}

      {interactive && ctx.submissionError && (
        <p className="mt-2 text-sm text-[var(--chat-destructive-text)]" role="alert">
          {ctx.submissionError}
        </p>
      )}
    </section>
  );
}

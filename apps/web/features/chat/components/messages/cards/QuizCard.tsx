'use client';

import { useState, type Dispatch, type SetStateAction } from 'react';
import { Check, X } from 'lucide-react';
import type { QuizCardBody, QuizQuestion } from '@agiworkforce/types';
import { cn } from '@shared/lib/utils';

type Mode = QuizCardBody['initialMode'];

const BUTTON =
  'min-h-9 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11';

function correctText(question: QuizQuestion): string {
  return question.options.find((option) => option.id === question.correctOptionId)?.text ?? '';
}

interface QuizProgress {
  index: number;
  setIndex: Dispatch<SetStateAction<number>>;
  answers: Record<string, string>;
  setAnswers: Dispatch<SetStateAction<Record<string, string>>>;
  hintShown: boolean;
  setHintShown: Dispatch<SetStateAction<boolean>>;
}

function useQuizProgress(): QuizProgress {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [hintShown, setHintShown] = useState(false);
  return { index, setIndex, answers, setAnswers, hintShown, setHintShown };
}

function QuizMode({ body, progress }: { body: QuizCardBody; progress: QuizProgress }) {
  const { index, setIndex, answers, setAnswers, hintShown, setHintShown } = progress;
  const total = body.questions.length;
  const finished = index >= total;
  const score = body.questions.filter((q) => answers[q.id] === q.correctOptionId).length;

  if (finished) {
    return (
      <div data-testid="quiz-score" className="px-4 py-6 text-center">
        <p className="text-2xl font-semibold tabular-nums text-[color:var(--chat-text-primary)]">
          {score} / {total}
        </p>
        <p className="mt-1 text-sm text-[color:var(--chat-text-secondary)]">
          {score === total
            ? 'Every answer right.'
            : score >= total / 2
              ? 'Good work. Review the ones you missed.'
              : 'Worth another pass. The explanations show what each question was after.'}
        </p>
        <button
          type="button"
          className={cn(
            BUTTON,
            'mt-4 bg-[var(--chat-text-primary)] text-[color:var(--chat-surface-elevated)]',
          )}
          onClick={() => {
            setAnswers({});
            setIndex(0);
            setHintShown(false);
          }}
        >
          Try again
        </button>
      </div>
    );
  }

  const question = body.questions[index]!;
  const chosen = answers[question.id];
  const answered = chosen !== undefined;
  const right = chosen === question.correctOptionId;

  return (
    <div className="px-4 pb-4 pt-3">
      <p
        className="text-xs font-medium text-[color:var(--chat-text-muted)]"
        data-testid="quiz-progress"
      >
        Question {index + 1} of {total}
      </p>
      <p className="mt-1 text-[15px] font-medium text-[color:var(--chat-text-primary)]">
        {question.prompt}
      </p>
      <div role="radiogroup" aria-label={question.prompt} className="mt-3 grid gap-2">
        {question.options.map((option) => {
          const isCorrect = option.id === question.correctOptionId;
          const isChosen = option.id === chosen;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={isChosen}
              aria-disabled={answered}
              data-testid={`quiz-option-${option.id}`}
              onClick={() => {
                if (answered) return;
                setAnswers((prev) => ({ ...prev, [question.id]: option.id }));
              }}
              className={cn(
                'flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]',
                !answered && 'border-[var(--chat-border)] hover:bg-[var(--chat-border)]',
                answered && 'cursor-default',
                answered && isCorrect && 'border-border text-[color:var(--chat-success-text)]',
                answered &&
                  isChosen &&
                  !isCorrect &&
                  'border-border text-[color:var(--chat-destructive-text)]',
                answered && !isCorrect && !isChosen && 'border-[var(--chat-border)] opacity-60',
              )}
            >
              <span className="min-w-0 flex-1">{option.text}</span>
              {answered && (isCorrect || isChosen) ? (
                <span className="flex shrink-0 items-center gap-1 text-xs font-medium">
                  {isCorrect ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <X className="h-4 w-4" aria-hidden="true" />
                  )}
                  {isCorrect ? 'Correct' : 'Your answer'}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {!answered && question.hint ? (
        hintShown ? (
          <p className="mt-3 text-sm text-[color:var(--chat-text-secondary)]">
            Hint: {question.hint}
          </p>
        ) : (
          <button
            type="button"
            className={cn(
              BUTTON,
              'mt-2 px-0 text-[color:var(--chat-text-secondary)] hover:underline',
            )}
            onClick={() => setHintShown(true)}
          >
            Show a hint
          </button>
        )
      ) : null}
      {answered ? (
        <div
          data-testid="quiz-feedback"
          role="status"
          className="mt-3 rounded-xl bg-[var(--chat-surface-hover)] p-3 text-sm"
        >
          <p
            className={cn(
              'font-semibold',
              right
                ? 'text-[color:var(--chat-success-text)]'
                : 'text-[color:var(--chat-destructive-text)]',
            )}
          >
            {right ? 'Correct.' : `Not quite. The answer is ${correctText(question)}.`}
          </p>
          <p className="mt-1 text-[color:var(--chat-text-secondary)]">{question.explanation}</p>
        </div>
      ) : null}
      <div className="mt-3 flex items-center justify-between">
        {index > 0 ? (
          <button
            type="button"
            data-testid="quiz-previous"
            className={cn(BUTTON, 'hover:bg-[var(--chat-border)]')}
            onClick={() => {
              setIndex((i) => i - 1);
              setHintShown(false);
            }}
          >
            Previous
          </button>
        ) : (
          <span aria-hidden="true" />
        )}
        <button
          type="button"
          disabled={!answered}
          data-testid="quiz-next"
          className={cn(
            BUTTON,
            'bg-[var(--chat-text-primary)] text-[color:var(--chat-surface-elevated)] disabled:opacity-40',
          )}
          onClick={() => {
            setIndex((i) => i + 1);
            setHintShown(false);
          }}
        >
          {index + 1 === total ? 'See score' : 'Next'}
        </button>
      </div>
    </div>
  );
}

interface FlashcardProgress {
  index: number;
  setIndex: Dispatch<SetStateAction<number>>;
  flipped: boolean;
  setFlipped: Dispatch<SetStateAction<boolean>>;
}

function useFlashcardProgress(): FlashcardProgress {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  return { index, setIndex, flipped, setFlipped };
}

function FlashcardMode({ body, progress }: { body: QuizCardBody; progress: FlashcardProgress }) {
  const { index, setIndex, flipped, setFlipped } = progress;
  const total = body.questions.length;
  const question = body.questions[index]!;
  const go = (next: number) => {
    setIndex((next + total) % total);
    setFlipped(false);
  };
  return (
    <div className="px-4 pb-4 pt-3">
      <p className="text-xs font-medium text-[color:var(--chat-text-muted)]">
        Card {index + 1} of {total}
      </p>
      <button
        type="button"
        data-testid="flashcard"
        onClick={() => setFlipped((f) => !f)}
        className="mt-2 flex min-h-40 w-full flex-col items-center justify-center rounded-xl border border-[var(--chat-border)] p-4 text-center transition-colors hover:bg-[var(--chat-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]"
      >
        {flipped ? (
          <>
            <span className="text-base font-semibold text-[color:var(--chat-text-primary)]">
              {correctText(question)}
            </span>
            <span className="mt-2 text-sm text-[color:var(--chat-text-secondary)]">
              {question.explanation}
            </span>
            <span className="mt-3 text-xs text-[color:var(--chat-text-muted)]">
              Select to turn back
            </span>
          </>
        ) : (
          <>
            <span className="text-base font-medium text-[color:var(--chat-text-primary)]">
              {question.prompt}
            </span>
            <span className="mt-3 text-xs text-[color:var(--chat-text-muted)]">
              Select to turn over
            </span>
          </>
        )}
      </button>
      <p role="status" className="sr-only">
        {flipped ? `Answer: ${correctText(question)}. ${question.explanation}` : ''}
      </p>
      <div className="mt-3 flex justify-between">
        <button
          type="button"
          className={cn(BUTTON, 'hover:bg-[var(--chat-border)]')}
          onClick={() => go(index - 1)}
        >
          Previous
        </button>
        <button
          type="button"
          className={cn(BUTTON, 'hover:bg-[var(--chat-border)]')}
          onClick={() => go(index + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

export function QuizCard({ body }: { body: QuizCardBody }) {
  const [mode, setMode] = useState<Mode>(body.initialMode);
  const quizProgress = useQuizProgress();
  const flashcardProgress = useFlashcardProgress();
  return (
    <section
      aria-label={body.title}
      data-testid="interactive-card-quiz"
      className="my-3 overflow-hidden rounded-2xl border border-[var(--chat-border-strong)] bg-[var(--chat-surface-elevated)]"
    >
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--chat-border)] px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[color:var(--chat-text-primary)]">
            {body.title}
          </p>
          {body.description ? (
            <p className="mt-0.5 text-xs text-[color:var(--chat-text-muted)]">{body.description}</p>
          ) : null}
        </div>
        <div role="tablist" aria-label="View" className="flex gap-1">
          {(['quiz', 'flashcards'] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={mode === option}
              data-testid={`quiz-mode-${option}`}
              onClick={() => setMode(option)}
              className={cn(
                'min-h-8 rounded-md px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11',
                mode === option
                  ? 'bg-[var(--chat-text-primary)] text-[color:var(--chat-surface-elevated)]'
                  : 'text-[color:var(--chat-text-secondary)] hover:bg-[var(--chat-border)]',
              )}
            >
              {option === 'quiz' ? 'Quiz' : 'Flashcards'}
            </button>
          ))}
        </div>
      </header>
      {mode === 'quiz' ? (
        <QuizMode body={body} progress={quizProgress} />
      ) : (
        <FlashcardMode body={body} progress={flashcardProgress} />
      )}
    </section>
  );
}

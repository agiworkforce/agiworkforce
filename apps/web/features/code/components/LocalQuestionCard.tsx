'use client';

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { Button } from '@agiworkforce/ui';
import { Check, ChevronDown, ChevronUp, Square } from '@agiworkforce/icons';
import {
  DEVELOPER_USER_INPUT_LIMITS,
  type DeveloperUserInputAnswers,
  type DeveloperUserInputQuestion,
} from '@agiworkforce/local-runtime-contract';
import type { ShortcutChord } from '@agiworkforce/unified-chat';
import { CODE_LIMITS } from '../code-surface';
import { LOCAL_CODE_COPY, type LocalQuestion, type LocalQuestionAnswer } from '../local-code';
import {
  isPendingUserInputOptionSelected,
  resolvePendingUserInputAnswer,
  setPendingUserInputCustomAnswer,
  togglePendingUserInputOptionSelection,
  type PendingUserInputDraftAnswer,
} from '../pending-user-input';
import {
  isForeignKey,
  isTypingTarget,
  keyCaps,
  readerIsIdle,
  usePromptKeyGuard,
} from '../prompt-keys';
import { ArrivalAnnouncement } from './ArrivalAnnouncement';
import styles from './LocalQuestionCard.module.css';

const GLYPH_SIZE = 16;
const MARK_GLYPH_SIZE = 12;
const NUMBER_KEY = /^[1-9]$/u;
const NEXT_SHORTCUT: ShortcutChord = { key: 'Enter' };
const TEXT_ONLY_QUESTION_ID = 'answer';
const MAX_REMEMBERED_DRAFTS = 20;

export interface LocalQuestionCardProps {
  question: LocalQuestion;
  waiting: number;
  onAnswer: (question: LocalQuestion, answer: LocalQuestionAnswer | null) => Promise<void>;
  /** Ends the turn. Without it the card offers no Stop. */
  onStop?: () => void;
  stopping?: boolean;
  /** Told when the reader folds the question, so the page can show the message box again. */
  onFoldedChange?: (folded: boolean) => void;
  /** Called when the card closes while it holds the focus, which then has nowhere to be. */
  onReturnFocus?: () => void;
}

interface QuestionDraft {
  answers: Readonly<Record<string, PendingUserInputDraftAnswer>>;
  skipped: readonly string[];
  index: number;
  folded: boolean;
}

const EMPTY_DRAFT: QuestionDraft = { answers: {}, skipped: [], index: 0, folded: false };

/** Kept outside the card, so opening another session and coming back loses nothing. */
const remembered = new Map<string, QuestionDraft>();

function remember(key: string, draft: QuestionDraft): void {
  remembered.delete(key);
  remembered.set(key, draft);
  const oldest = remembered.keys().next().value;
  if (remembered.size > MAX_REMEMBERED_DRAFTS && oldest !== undefined) remembered.delete(oldest);
}

function questionsOf(asked: LocalQuestion): readonly DeveloperUserInputQuestion[] {
  return asked.questions?.length
    ? asked.questions
    : [{ id: TEXT_ONLY_QUESTION_ID, question: asked.question, options: [], multiSelect: false }];
}

/** Every answer given, or null when each question was skipped. */
function answersToSend(
  asked: LocalQuestion,
  questions: readonly DeveloperUserInputQuestion[],
  draft: QuestionDraft,
): LocalQuestionAnswer | null {
  const answers: DeveloperUserInputAnswers = {};
  for (const question of questions) {
    if (draft.skipped.includes(question.id)) continue;
    const answer = resolvePendingUserInputAnswer(question, draft.answers[question.id]);
    if (answer === null) continue;
    answers[question.id] = typeof answer === 'string' ? [answer] : [...answer];
  }
  if (Object.keys(answers).length === 0) return null;
  return asked.questions?.length ? answers : (answers[TEXT_ONLY_QUESTION_ID]?.[0] ?? null);
}

/**
 * What the agent asked mid-turn, one question at a time. Choosing an option
 * only fills in the answer: nothing is sent until the last step, and the turn
 * waits until then.
 */
export function LocalQuestionCard({
  question: asked,
  waiting,
  onAnswer,
  onStop,
  stopping = false,
  onFoldedChange,
  onReturnFocus,
}: LocalQuestionCardProps) {
  const draftKey = `${asked.turnId}:${asked.requestId}`;
  const [draft, setDraft] = useState<QuestionDraft>(() => remembered.get(draftKey) ?? EMPTY_DRAFT);
  const [sending, setSending] = useState(false);
  const panelRef = useRef<HTMLFormElement>(null);
  const bodyId = useId();
  const questionId = useId();

  const questions = questionsOf(asked);
  const index = Math.min(draft.index, questions.length - 1);
  const active = questions[index] ?? questions[0]!;
  const answerDraft = draft.answers[active.id];
  const customAnswer = answerDraft?.customAnswer ?? '';
  const isLast = index === questions.length - 1;
  const several = questions.length > 1;
  const canAdvance = resolvePendingUserInputAnswer(active, answerDraft) !== null;
  const keysAreLive = usePromptKeyGuard(`${draftKey}:${active.id}`);
  const announced = useRef(active.question);
  const sent = useRef(false);

  const change = (next: QuestionDraft) => {
    sent.current = false;
    remember(draftKey, next);
    setDraft(next);
  };

  const setAnswer = (answer: PendingUserInputDraftAnswer) =>
    change({
      ...draft,
      answers: { ...draft.answers, [active.id]: answer },
      skipped: draft.skipped.filter((id) => id !== active.id),
    });

  const toggle = (label: string) => {
    if (!sending) setAnswer(togglePendingUserInputOptionSelection(active, answerDraft, label));
  };

  const send = async (finished: QuestionDraft) => {
    sent.current = true;
    setSending(true);
    try {
      await onAnswer(asked, answersToSend(asked, questions, finished));
    } finally {
      setSending(false);
    }
  };

  const advance = (next: QuestionDraft) => {
    if (sending) return;
    if (!isLast) {
      change({ ...next, index: index + 1 });
      return;
    }
    change(next);
    void send(next);
  };

  const goNext = () => {
    if (canAdvance) {
      advance({ ...draft, skipped: draft.skipped.filter((id) => id !== active.id) });
    }
  };

  const skip = () =>
    advance({
      ...draft,
      skipped: [...draft.skipped.filter((id) => id !== active.id), active.id],
    });

  const fold = (folded: boolean) => {
    change({ ...draft, folded });
    onFoldedChange?.(folded);
  };

  const optionInputs = () =>
    Array.from(panelRef.current?.querySelectorAll<HTMLInputElement>('[data-option]') ?? []);

  const focusAnswer = () => {
    const inputs = optionInputs();
    const target =
      inputs.find((input) => input.checked) ??
      inputs[0] ??
      panelRef.current?.querySelector<HTMLTextAreaElement>('textarea');
    target?.focus({ preventScroll: true });
  };

  const moveBetweenOptions = (event: KeyboardEvent | ReactKeyboardEvent, step: 1 | -1) => {
    const inputs = optionInputs();
    if (inputs.length === 0) return;
    event.preventDefault();
    const from = inputs.findIndex((input) => input === document.activeElement);
    const to =
      from === -1
        ? step === 1
          ? 0
          : inputs.length - 1
        : (from + step + inputs.length) % inputs.length;
    inputs[to]?.focus();
    const label = active.options[to]?.label;
    if (!active.multiSelect && label !== undefined) toggle(label);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (draft.folded || sending || isForeignKey(event)) return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const target = event.target;
    const inPanel = target instanceof Node && panelRef.current?.contains(target) === true;
    if (event.key === 'Enter') {
      const onButton = target instanceof Element && target.closest('button, a, summary') !== null;
      if (onButton || (!inPanel && target !== document.body)) return;
      event.preventDefault();
      const wroteAnswer = isTypingTarget(target) && customAnswer.trim() !== '';
      if (wroteAnswer || keysAreLive()) goNext();
      return;
    }
    if (isTypingTarget(target)) return;
    if (NUMBER_KEY.test(event.key)) {
      const option = active.options[Number(event.key) - 1];
      if (!option) return;
      event.preventDefault();
      optionInputs()[Number(event.key) - 1]?.focus({ preventScroll: true });
      toggle(option.label);
      return;
    }
    if (inPanel && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      moveBetweenOptions(event, event.key === 'ArrowDown' ? 1 : -1);
    }
  };
  const latestKeyDown = useRef(onKeyDown);
  latestKeyDown.current = onKeyDown;

  useEffect(() => {
    const listen = (event: KeyboardEvent) => latestKeyDown.current(event);
    document.addEventListener('keydown', listen);
    return () => document.removeEventListener('keydown', listen);
  }, []);

  const startsFolded = useRef(draft.folded);
  const foldedChanged = useRef(onFoldedChange);
  foldedChanged.current = onFoldedChange;
  useEffect(() => {
    if (startsFolded.current) foldedChanged.current?.(true);
    else if (readerIsIdle()) panelRef.current?.focus({ preventScroll: true });
  }, []);

  const shownQuestion = useRef(active.id);
  useEffect(() => {
    if (shownQuestion.current === active.id) return;
    shownQuestion.current = active.id;
    if (panelRef.current?.contains(document.activeElement) || readerIsIdle()) focusAnswer();
  });

  const returnFocus = useRef(onReturnFocus);
  returnFocus.current = onReturnFocus;
  useLayoutEffect(() => {
    const panel = panelRef.current;
    return () => {
      if (sent.current) remembered.delete(draftKey);
      if (!panel?.contains(document.activeElement)) return;
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) returnFocus.current?.();
      });
    };
  }, [draftKey]);

  const heading = active.header ?? LOCAL_CODE_COPY.questionHeading;
  const sendLabel = several ? LOCAL_CODE_COPY.sendAnswers : LOCAL_CODE_COPY.sendAnswer;
  const answerLimit = asked.questions?.length
    ? DEVELOPER_USER_INPUT_LIMITS.answerChars
    : CODE_LIMITS.task;

  return (
    <div className={styles['prompt']}>
      <ArrivalAnnouncement text={LOCAL_CODE_COPY.questionArrived(announced.current)} />
      <form
        ref={panelRef}
        className={styles['panel']}
        tabIndex={-1}
        aria-label={LOCAL_CODE_COPY.questionHeading}
        aria-busy={sending || undefined}
        data-testid="local-question"
        onSubmit={(event) => {
          event.preventDefault();
          goNext();
        }}
      >
        <div className={styles['header']}>
          <span className={styles['heading']}>{draft.folded ? active.question : heading}</span>
          {several && (
            <span className={styles['position']}>
              {LOCAL_CODE_COPY.questionPosition(index + 1, questions.length)}
            </span>
          )}
          <button
            type="button"
            className={styles['fold']}
            aria-expanded={!draft.folded}
            aria-controls={bodyId}
            aria-label={
              draft.folded ? LOCAL_CODE_COPY.questionUnfold : LOCAL_CODE_COPY.questionFold
            }
            onClick={() => fold(!draft.folded)}
          >
            {draft.folded ? (
              <ChevronUp size={GLYPH_SIZE} aria-hidden="true" />
            ) : (
              <ChevronDown size={GLYPH_SIZE} aria-hidden="true" />
            )}
          </button>
        </div>

        <div id={bodyId} hidden={draft.folded}>
          <div className={styles['ask']}>
            <p id={questionId} className={styles['question']}>
              {active.question}
            </p>
            {active.options.length > 0 && (
              <>
                {active.multiSelect && (
                  <p className={styles['many']}>{LOCAL_CODE_COPY.questionMany}</p>
                )}
                <div
                  role={active.multiSelect ? 'group' : 'radiogroup'}
                  aria-labelledby={questionId}
                  className={styles['options']}
                >
                  {active.options.map((option, position) => {
                    const selected = isPendingUserInputOptionSelected(
                      active,
                      answerDraft,
                      option.label,
                    );
                    const optionId = `${questionId}-${position}`;
                    return (
                      <div key={option.label} className={styles['optionRow']}>
                        <label className={styles['option']} data-selected={selected || undefined}>
                          <input
                            type={active.multiSelect ? 'checkbox' : 'radio'}
                            name={questionId}
                            className="sr-only"
                            data-option=""
                            checked={selected}
                            disabled={sending}
                            aria-labelledby={optionId}
                            aria-describedby={
                              option.description ? `${optionId}-description` : undefined
                            }
                            onChange={() => toggle(option.label)}
                          />
                          <span
                            className={styles['mark']}
                            data-many={active.multiSelect || undefined}
                            aria-hidden="true"
                          >
                            {active.multiSelect && selected && (
                              <Check size={MARK_GLYPH_SIZE} strokeWidth={3} />
                            )}
                          </span>
                          <span className={styles['optionText']}>
                            <span id={optionId} className={styles['optionLabel']}>
                              {option.label}
                            </span>
                            {option.description && (
                              <span
                                id={`${optionId}-description`}
                                className={styles['optionDescription']}
                              >
                                {option.description}
                              </span>
                            )}
                          </span>
                          {position < 9 && (
                            <kbd className={styles['key']} aria-hidden="true">
                              {position + 1}
                            </kbd>
                          )}
                        </label>
                        {option.preview && selected && (
                          <pre className={styles['preview']} tabIndex={0} aria-label={option.label}>
                            {option.preview}
                          </pre>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <textarea
            className={styles['own']}
            aria-label={LOCAL_CODE_COPY.answerLabel}
            placeholder={
              active.options.length > 0
                ? LOCAL_CODE_COPY.answerInstead
                : LOCAL_CODE_COPY.answerPlaceholder
            }
            rows={1}
            maxLength={answerLimit}
            value={customAnswer}
            disabled={sending}
            onChange={(event) =>
              setAnswer(setPendingUserInputCustomAnswer(active, answerDraft, event.target.value))
            }
          />

          <div className={styles['actions']}>
            {onStop && (
              <Button
                type="button"
                variant="ghost"
                className={styles['quiet']}
                disabled={stopping}
                onClick={onStop}
              >
                <Square size={MARK_GLYPH_SIZE} fill="currentColor" aria-hidden="true" />
                {stopping ? LOCAL_CODE_COPY.questionStopping : LOCAL_CODE_COPY.questionStop}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              className={styles['quiet']}
              disabled={sending}
              onClick={skip}
            >
              {LOCAL_CODE_COPY.skipQuestion}
            </Button>
            <span className={styles['spring']} />
            {several && (
              <Button
                type="button"
                variant="outline"
                className={styles['step']}
                disabled={sending || index === 0}
                onClick={() => change({ ...draft, index: index - 1 })}
              >
                {LOCAL_CODE_COPY.questionPrevious}
              </Button>
            )}
            <Button
              type="submit"
              className={`${styles['step']} ${styles['next']}`}
              disabled={sending || !canAdvance}
            >
              {isLast ? sendLabel : LOCAL_CODE_COPY.questionNext}
              <kbd className={styles['key']} aria-hidden="true">
                {keyCaps(NEXT_SHORTCUT, false)}
              </kbd>
            </Button>
          </div>
        </div>
      </form>
      {waiting > 0 && <p className={styles['waiting']}>{LOCAL_CODE_COPY.questionMore(waiting)}</p>}
    </div>
  );
}

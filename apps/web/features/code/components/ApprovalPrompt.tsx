'use client';

import { useEffect, useId, useRef } from 'react';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  useApplePlatform,
} from '@agiworkforce/ui';
import { MoreHorizontal } from '@agiworkforce/icons';
import type { ShortcutChord } from '@agiworkforce/unified-chat';
import { LOCAL_CODE_COPY } from '../local-code';
import { isForeignKey, isTypingTarget, keyCaps, usePromptKeyGuard } from '../prompt-keys';
import { ArrivalAnnouncement } from './ArrivalAnnouncement';
import styles from './ApprovalPrompt.module.css';

const ALLOW_SHORTCUT: ShortcutChord = { key: 'Enter', meta: true };
const DENY_SHORTCUT: ShortcutChord = { key: 'Escape' };
const MENU_GLYPH_SIZE = 16;

export interface ApprovalPromptAnswer {
  label: string;
  disabled: boolean;
  onChoose: () => void;
}

export interface ApprovalPromptProps {
  /** The request in plain words, as a question. */
  title: string;
  /** What the asker says about it, when that is more than the title. */
  summary?: string | null;
  /** The command or the change, exactly as it would run. */
  code: string;
  /** Lines about the command that are not the command. */
  details?: readonly string[];
  /** Why it asks and what is known, one sentence each. */
  facts: readonly string[];
  deny: ApprovalPromptAnswer;
  allow: ApprovalPromptAnswer;
  /** The less common answers, each with one sentence on what it does. */
  more?: readonly (ApprovalPromptAnswer & { id: string; hint: string; refuses: boolean })[];
  status?: string | null;
  error?: string | null;
  waiting: number;
  testId: string;
}

function KeyHint({ shortcut }: { shortcut: ShortcutChord }) {
  const isMac = useApplePlatform();
  if (isMac === null) return null;
  return (
    <kbd className={styles['key']} aria-hidden="true">
      {keyCaps(shortcut, isMac)}
    </kbd>
  );
}

/**
 * One request that waits for a yes or a no. Two answers are buttons with keys;
 * the rest sit in a menu that says what each one does. The keys answer only
 * when nothing else on the page is taking them: never while the reader types,
 * never through an open menu or dialog, and never in the first moment after the
 * request appears.
 */
export function ApprovalPrompt({
  title,
  summary = null,
  code,
  details = [],
  facts,
  deny,
  allow,
  more = [],
  status = null,
  error = null,
  waiting,
  testId,
}: ApprovalPromptProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const factsId = useId();
  const keysAreLive = usePromptKeyGuard(testId);
  const answers = useRef({ deny, allow, waiting, keysAreLive });
  answers.current = { deny, allow, waiting, keysAreLive };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const allows = event.key === 'Enter' && (event.metaKey || event.ctrlKey);
      const denies = event.key === 'Escape' && !event.metaKey && !event.ctrlKey;
      if ((!allows && !denies) || event.shiftKey || event.altKey) return;
      if (isForeignKey(event) || isTypingTarget(event.target)) return;
      const current = answers.current;
      const inCard = event.target instanceof Node && cardRef.current?.contains(event.target);
      if (!inCard && current.waiting > 0) return;
      event.preventDefault();
      if (!current.keysAreLive()) return;
      const answer = allows ? current.allow : current.deny;
      if (!answer.disabled) answer.onChoose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className={styles['prompt']}>
      <ArrivalAnnouncement text={LOCAL_CODE_COPY.approvalArrived(title)} />
      <div
        ref={cardRef}
        className={styles['card']}
        role="group"
        aria-labelledby={titleId}
        aria-describedby={factsId}
        data-testid={testId}
      >
        <p id={titleId} className={styles['title']}>
          {title}
        </p>
        {summary && <p className={styles['summary']}>{summary}</p>}
        {code !== '' && (
          <pre className={styles['code']} tabIndex={0} aria-label={title}>
            {code}
          </pre>
        )}
        {details.length > 0 && (
          <ul className={styles['details']}>
            {details.map((line, index) => (
              <li key={`${index}:${line}`}>{line}</li>
            ))}
          </ul>
        )}
        <p id={factsId} className={styles['facts']}>
          {facts.join(' ')}
        </p>
        <div className={styles['actions']}>
          <Button
            type="button"
            variant="outline"
            className={styles['action']}
            disabled={deny.disabled}
            aria-keyshortcuts="Escape"
            onClick={deny.onChoose}
          >
            {deny.label}
            <KeyHint shortcut={DENY_SHORTCUT} />
          </Button>
          <Button
            type="button"
            className={`${styles['action']} ${styles['allow']}`}
            disabled={allow.disabled}
            aria-keyshortcuts="Meta+Enter Control+Enter"
            onClick={allow.onChoose}
          >
            {allow.label}
            <KeyHint shortcut={ALLOW_SHORTCUT} />
          </Button>
          {more.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className={`${styles['action']} ${styles['more']}`}
                  aria-label={LOCAL_CODE_COPY.approvalMoreAnswers}
                >
                  <MoreHorizontal size={MENU_GLYPH_SIZE} aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className={styles['menu']}>
                {more.map((answer, index) => (
                  <div key={answer.id} role="none">
                    {answer.refuses && index > 0 && !more[index - 1]?.refuses && (
                      <DropdownMenuSeparator />
                    )}
                    <DropdownMenuItem
                      className={styles['choice']}
                      disabled={answer.disabled}
                      onSelect={answer.onChoose}
                    >
                      <span className={styles['choiceLabel']}>{answer.label}</span>
                      <span className={styles['choiceHint']}>{answer.hint}</span>
                    </DropdownMenuItem>
                  </div>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        {status && (
          <p className={styles['facts']} role="status">
            {status}
          </p>
        )}
        {error && (
          <p className={styles['error']} role="alert">
            {error}
          </p>
        )}
      </div>
      {waiting > 0 && <p className={styles['waiting']}>{LOCAL_CODE_COPY.approvalMore(waiting)}</p>}
    </div>
  );
}

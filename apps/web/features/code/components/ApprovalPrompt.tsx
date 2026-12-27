'use client';

import { useEffect, useId, useRef } from 'react';
import {
  APPROVAL_BOX_CLASS,
  ApprovalAnswers,
  useApplePlatform,
  type ApprovalFurtherAnswer,
} from '@agiworkforce/ui';
import type { ShortcutChord } from '@agiworkforce/unified-chat';
import { LOCAL_CODE_COPY } from '../local-code';
import { isForeignKey, isTypingTarget, keyCaps, usePromptKeyGuard } from '../prompt-keys';
import { ArrivalAnnouncement } from './ArrivalAnnouncement';
import { cn } from '@shared/lib/utils';

const ALLOW_SHORTCUT: ShortcutChord = { key: 'Enter', meta: true };
const DENY_SHORTCUT: ShortcutChord = { key: 'Escape' };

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
  more?: readonly ApprovalFurtherAnswer[];
  /** Brings the message box back under the question. Absent once it is there. */
  onWrite?: (() => void) | undefined;
  status?: string | null;
  error?: string | null;
  waiting: number;
  testId: string;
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
  onWrite,
  status = null,
  error = null,
  waiting,
  testId,
}: ApprovalPromptProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const factsId = useId();
  const keysAreLive = usePromptKeyGuard(testId);
  const isMac = useApplePlatform();
  const keys = (shortcut: ShortcutChord, aria: string) =>
    isMac === null ? undefined : { shown: keyCaps(shortcut, isMac), aria };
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
    <div className="flex flex-col gap-2">
      <ArrivalAnnouncement text={LOCAL_CODE_COPY.approvalArrived(title)} />
      <div
        ref={cardRef}
        className={cn(APPROVAL_BOX_CLASS, 'flex max-h-[60dvh] flex-col overflow-y-auto p-0')}
        role="group"
        aria-labelledby={titleId}
        aria-describedby={factsId}
        data-testid={testId}
      >
        <p
          id={titleId}
          className="shrink-0 px-4 pb-2 pt-3.5 text-[15px] font-semibold leading-6 wrap-anywhere"
        >
          {title}
        </p>
        <div className="flex min-h-12 flex-auto flex-col gap-2 overflow-y-auto px-4">
          {summary && <p className="wrap-anywhere">{summary}</p>}
          {code !== '' && (
            <pre
              className="shrink-0 whitespace-pre-wrap font-mono text-[13px] leading-5 wrap-anywhere focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              tabIndex={0}
              aria-label={title}
            >
              {code}
            </pre>
          )}
          {details.length > 0 && (
            <ul className="whitespace-pre-wrap text-[13px] leading-5 text-muted-foreground wrap-anywhere">
              {details.map((line, index) => (
                <li key={`${index}:${line}`}>{line}</li>
              ))}
            </ul>
          )}
          <p id={factsId} className="text-[13px] leading-5 text-muted-foreground wrap-anywhere">
            {facts.join(' ')}
          </p>
        </div>
        <div className="sticky bottom-0 shrink-0 bg-card px-4 pb-4 pt-3">
          {status && (
            <p className="mb-3 text-muted-foreground" role="status">
              {status}
            </p>
          )}
          {error && (
            <p className="mb-3 text-danger-text" role="alert">
              {error}
            </p>
          )}
          <ApprovalAnswers
            deny={{ ...deny, keys: keys(DENY_SHORTCUT, 'Escape') }}
            allow={{ ...allow, keys: keys(ALLOW_SHORTCUT, 'Meta+Enter Control+Enter') }}
            more={[
              ...more,
              ...(onWrite
                ? [
                    {
                      id: 'write',
                      label: LOCAL_CODE_COPY.approvalWrite,
                      hint: LOCAL_CODE_COPY.approvalWriteHint,
                      movesFocus: true,
                      onChoose: onWrite,
                    },
                  ]
                : []),
            ]}
          />
        </div>
      </div>
      {waiting > 0 && (
        <p className="px-4 text-[13px] leading-5 text-muted-foreground">
          {LOCAL_CODE_COPY.approvalMore(waiting)}
        </p>
      )}
    </div>
  );
}

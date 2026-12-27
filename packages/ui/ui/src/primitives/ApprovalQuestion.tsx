'use client';

import * as React from 'react';
import { MoreHorizontal } from 'lucide-react';
import { cn } from '../cn';
import { useUiTranslation } from '../i18n';
import { Button } from './Button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './DropdownMenu';
import { Spinner } from './Spinner';

export const APPROVAL_MORE_ANSWERS_LABEL = 'More answers';

export interface ApprovalAnswer {
  label: string;
  onChoose: () => void;
  disabled?: boolean | undefined;
  /** For a list of requests, where "Allow" alone would not say what is allowed. */
  ariaLabel?: string | undefined;
  /** The key that gives this answer, for a tooltip and for a screen reader. */
  keys?: { shown: string; aria: string } | undefined;
}

export interface ApprovalFurtherAnswer extends ApprovalAnswer {
  id: string;
  hint?: string | undefined;
  /** Choosing it puts the keyboard somewhere else, so the menu does not take it back. */
  movesFocus?: boolean | undefined;
}

export interface ApprovalAnswersProps extends React.HTMLAttributes<HTMLDivElement> {
  allow: ApprovalAnswer;
  deny: ApprovalAnswer;
  /** The less common ways to allow it, one press away. */
  more?: readonly ApprovalFurtherAnswer[] | undefined;
  pending?: boolean | undefined;
}

/** Two answers in sight, Deny and Allow; every other answer sits behind one button. */
function ApprovalAnswers({
  allow,
  deny,
  more = [],
  pending = false,
  className,
  ...props
}: ApprovalAnswersProps) {
  const { t } = useUiTranslation('chat');
  const focusLeaves = React.useRef(false);
  return (
    <div
      role={props['aria-label'] ? 'group' : undefined}
      className={cn('flex flex-wrap items-center justify-end gap-2', className)}
      {...props}
    >
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="h-8 pointer-coarse:h-11"
        disabled={pending || deny.disabled}
        aria-label={deny.ariaLabel}
        aria-keyshortcuts={deny.keys?.aria}
        title={deny.keys?.shown}
        onClick={deny.onChoose}
      >
        {deny.label}
      </Button>
      <Button
        type="button"
        size="sm"
        className="h-8 bg-[var(--chat-accent-primary)] pointer-coarse:h-11 text-[var(--chat-accent-on-primary)] hover:bg-[var(--chat-accent-primary)] hover:brightness-110"
        disabled={pending || allow.disabled}
        aria-label={allow.ariaLabel}
        aria-keyshortcuts={allow.keys?.aria}
        title={allow.keys?.shown}
        onClick={allow.onChoose}
      >
        {pending ? <Spinner size="sm" className="h-3.5 w-3.5" aria-hidden /> : null}
        {allow.label}
      </Button>
      {more.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="h-8 w-8 px-0 pointer-coarse:h-11 pointer-coarse:w-11"
              aria-label={t('approval.more', APPROVAL_MORE_ANSWERS_LABEL)}
              disabled={pending || more.every((answer) => answer.disabled)}
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-72 max-w-[calc(100vw-2rem)]"
            onCloseAutoFocus={(event) => {
              if (focusLeaves.current) event.preventDefault();
              focusLeaves.current = false;
            }}
          >
            {more.map((answer) => (
              <DropdownMenuItem
                key={answer.id}
                className="flex-col items-start gap-0.5"
                disabled={answer.disabled}
                aria-label={answer.ariaLabel ?? answer.label}
                onSelect={() => {
                  focusLeaves.current = answer.movesFocus === true;
                  answer.onChoose();
                }}
              >
                <span className="font-medium text-foreground">{answer.label}</span>
                {answer.hint ? (
                  <span className="text-xs text-muted-foreground">{answer.hint}</span>
                ) : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}
ApprovalAnswers.displayName = 'ApprovalAnswers';

/** The box every permission question of the product is drawn in. */
export const APPROVAL_BOX_CLASS =
  'rounded-[var(--corner-bubble)] border border-border bg-card p-4 text-sm text-foreground';

export { ApprovalAnswers };

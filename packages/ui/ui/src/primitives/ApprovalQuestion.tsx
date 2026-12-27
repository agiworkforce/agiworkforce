'use client';

import * as React from 'react';
import { MoreHorizontal } from 'lucide-react';
import { cn } from '../cn';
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
}

export interface ApprovalFurtherAnswer extends ApprovalAnswer {
  id: string;
  hint?: string | undefined;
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
  return (
    <div
      role={props['aria-label'] ? 'group' : undefined}
      className={cn('flex flex-wrap items-center justify-end gap-2', className)}
      {...props}
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="bg-transparent"
        disabled={pending || deny.disabled}
        aria-label={deny.ariaLabel}
        onClick={deny.onChoose}
      >
        {deny.label}
      </Button>
      <Button
        type="button"
        size="sm"
        className="bg-[var(--chat-accent-primary)] text-[var(--chat-accent-on-primary)] hover:bg-[var(--chat-accent-primary)] hover:brightness-110"
        disabled={pending || allow.disabled}
        aria-label={allow.ariaLabel}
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
              variant="outline"
              size="sm"
              className="w-9 bg-transparent px-0"
              aria-label={APPROVAL_MORE_ANSWERS_LABEL}
              disabled={pending || more.every((answer) => answer.disabled)}
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72 max-w-[calc(100vw-2rem)]">
            {more.map((answer) => (
              <DropdownMenuItem
                key={answer.id}
                className="flex-col items-start gap-0.5"
                disabled={answer.disabled}
                aria-label={answer.ariaLabel ?? answer.label}
                onSelect={answer.onChoose}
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
  'rounded-xl border border-border bg-card p-4 text-sm text-foreground';

export { ApprovalAnswers };

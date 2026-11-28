import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../lib/utils';

export interface ComposerNoticeBarProps extends HTMLAttributes<HTMLDivElement> {
  tone?: 'neutral' | 'warning';
  attached?: boolean;
  children: ReactNode;
}

export function ComposerNoticeBar({
  tone = 'neutral',
  attached = false,
  className,
  children,
  ...rest
}: ComposerNoticeBarProps) {
  return (
    <div
      data-attached={attached ? 'true' : undefined}
      className={cn(
        'flex items-center justify-between gap-3 px-3 py-1.5 text-xs',
        attached ? 'rounded-t-[inherit] border-b' : 'mb-2 rounded-xl border',
        tone === 'warning'
          ? 'border-warning-fill/40 bg-warning-fill/10 text-warning-text'
          : 'border-[var(--chat-border)] bg-[var(--chat-surface-hover)] text-[var(--chat-text-secondary)]',
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

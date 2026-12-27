import type { ComponentProps } from 'react';
import type { Icon } from '@agiworkforce/icons';
import { cn } from '@shared/lib/utils';

export interface HeaderIconButtonProps extends Omit<ComponentProps<'button'>, 'children'> {
  icon: Icon;
  label: string;
  open?: boolean;
  /** Says in the accessible name what the mark on the icon means. */
  news?: string | null;
}

/** An icon of the chat's first row: 32 px from centre to centre, with no number on it. */
export function HeaderIconButton({
  icon: Glyph,
  label,
  open,
  news = null,
  className,
  ...button
}: HeaderIconButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={open}
      title={label}
      {...button}
      aria-label={news ? `${label}. ${news}` : label}
      className={cn(
        'relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--chat-text-muted)] transition-colors hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] motion-reduce:transition-none',
        open && 'bg-[var(--chat-surface-hover)] text-[var(--chat-text-primary)]',
        className,
      )}
    >
      <Glyph className="h-4 w-4" aria-hidden="true" />
      {news ? (
        <span
          data-testid="header-news"
          className="absolute start-[calc(50%+5px)] top-[calc(50%-11px)] h-1.5 w-1.5 rounded-full bg-[var(--chat-text-primary)]"
          aria-hidden="true"
        />
      ) : null}
    </button>
  );
}

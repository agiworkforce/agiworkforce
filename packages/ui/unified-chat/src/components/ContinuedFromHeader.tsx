import type { ReactNode } from 'react';
import { translateUi } from '@agiworkforce/ui';
import { cn } from '../lib/utils';
import { continuedFromLabel } from '../lib/context-window-full';

export interface ContinuedFromLinkProps {
  href: string;
  className: string;
  children: ReactNode;
}

export interface ContinuedFromHeaderProps {
  /**
   * As the conversation read resolved it. Null or absent means this chat
   * continues nothing, and nothing is rendered; an object with both fields null
   * means it does and the original is gone.
   */
  continuedFrom: { conversationId: string | null; title: string | null } | null | undefined;
  /** The summary this chat started from, shown under a disclosure so nothing hidden steers the model. */
  summary?: string | null;
  /** Where the original opens; the host owns its routes. */
  hrefFor: (conversationId: string) => string;
  /** The host's client-side link; a plain anchor otherwise. */
  renderLink?: (props: ContinuedFromLinkProps) => ReactNode;
  className?: string;
}

const LINK_CLASS =
  'rounded-sm font-medium text-[var(--chat-text-primary)] underline underline-offset-2 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]';

function PlainLink({ href, className, children }: ContinuedFromLinkProps) {
  return (
    <a href={href} className={className}>
      {children}
    </a>
  );
}

/**
 * The top of a chat that continues a full one: "Continued from <title>" linking
 * back, or "Continued from an earlier chat" when the original was deleted, and
 * the summary the new chat carries, readable under Summary. A chat that
 * continues nothing (the read's `continued_from` is null) gets no header: the
 * "earlier chat" wording is for an original that was deleted, which arrives as
 * an object with both fields null.
 */
export function ContinuedFromHeader({
  continuedFrom,
  summary,
  hrefFor,
  renderLink = PlainLink,
  className,
}: ContinuedFromHeaderProps) {
  if (!continuedFrom) return null;
  const label = continuedFromLabel(continuedFrom);
  const originalId = continuedFrom.conversationId;
  const summaryText = summary?.trim();

  return (
    <div
      data-testid="continued-from-header"
      className={cn(
        'mb-6 flex flex-col items-center gap-2 text-sm text-[var(--chat-text-secondary)]',
        className,
      )}
    >
      <div className="flex w-full items-center gap-3">
        <span aria-hidden="true" className="h-px flex-1 bg-[var(--chat-border)]" />
        <p className="min-w-0 max-w-full text-center [overflow-wrap:anywhere]">
          {label.before}
          {label.linkText && originalId ? (
            <>
              {renderLink({
                href: hrefFor(originalId),
                className: LINK_CLASS,
                children: label.linkText,
              })}
              {label.after}
            </>
          ) : null}
        </p>
        <span aria-hidden="true" className="h-px flex-1 bg-[var(--chat-border)]" />
      </div>
      {summaryText ? (
        <details className="w-full max-w-full">
          <summary className="mx-auto w-fit cursor-pointer rounded-sm px-1 font-medium text-[var(--chat-text-secondary)] hover:text-[var(--chat-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]">
            {translateUi('chat', 'continuedFrom.summary', 'Summary')}
          </summary>
          <p className="mt-2 whitespace-pre-wrap rounded-[var(--chat-radius-lg)] bg-[var(--chat-surface-base)] px-4 py-3 text-start text-[var(--chat-text-primary)] [overflow-wrap:anywhere]">
            {summaryText}
          </p>
        </details>
      ) : null}
    </div>
  );
}

import { translateUiPlural } from '@agiworkforce/ui';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import type React from 'react';
import * as Popover from '@radix-ui/react-popover';
import { cn } from '../../lib/utils';
import { isSourceFaviconDomain } from '@agiworkforce/types';
import { sourceFaviconPathFor } from '../../lib/message-sources';
import { FaviconImage } from '../FaviconImage';
import {
  citationPublishedLabel,
  citationPublisherDomain,
  citationRetrievedLabel,
  citationShortName,
  citationSnippet,
} from './citationPublisher';
import { safeExternalHref } from './citationMarkers';

export interface MarkdownCitation {
  url: string;
  title?: string;
  favicon?: string;
  siteName?: string;
  snippet?: string;
  publishedDate?: string;
  retrievedAt?: string;
  /** The number the model cited this source by, when the turn stored one. */
  citationIndex?: number;
}

export interface CitationItem {
  index: number;
  citation: MarkdownCitation;
}

const NO_CITATIONS: readonly MarkdownCitation[] = [];

export const CitationsContext = createContext<readonly MarkdownCitation[]>(NO_CITATIONS);

export function useMarkdownCitations(): readonly MarkdownCitation[] {
  return useContext(CitationsContext);
}

function citationHost(citation: MarkdownCitation): string {
  return citationPublisherDomain(citation) ?? citation.url;
}

function citationFaviconSrc(citation: MarkdownCitation): string | undefined {
  if (citation.favicon) return citation.favicon;
  // The publisher's domain, not the URL's host. A grounded result's URL host is
  // the routing vendor, so drawing from it gave every source in an answer the
  // same favicon.
  const domain = citationPublisherDomain(citation);
  return domain && isSourceFaviconDomain(domain) ? sourceFaviconPathFor(domain) : undefined;
}

function citationSiteName(citation: MarkdownCitation): string {
  return citation.siteName || citationHost(citation);
}

function CitationFavicon({
  citation,
  imgClassName,
  fallbackClassName,
}: {
  citation: MarkdownCitation;
  imgClassName: string;
  fallbackClassName: string;
}) {
  return (
    <FaviconImage
      src={citationFaviconSrc(citation)}
      size={14}
      className={imgClassName}
      fallbackClassName={fallbackClassName}
    />
  );
}

function SourceRow({ index, citation }: CitationItem) {
  const host = citationHost(citation);
  const label = citation.title || citationSiteName(citation);
  const snippet = citationSnippet(citation);
  const published = citationPublishedLabel(citation);
  const retrieved = citationRetrievedLabel(citation);
  const href = safeExternalHref(citation.url);
  const body = (
    <>
      <CitationFavicon
        citation={citation}
        imgClassName="mt-0.5 h-3.5 w-3.5 shrink-0 rounded-detail object-contain"
        fallbackClassName="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--chat-text-muted)]"
      />
      <span className="min-w-0">
        <span className="block truncate font-medium">
          <span className="sr-only">{`Source ${index}: `}</span>
          {label}
        </span>
        <span className="flex min-w-0 items-center gap-1 text-[var(--chat-text-secondary)]">
          <span className="truncate">{host}</span>
          {published && (
            <>
              <span aria-hidden="true">&middot;</span>
              <span className="shrink-0 whitespace-nowrap">{published}</span>
            </>
          )}
        </span>
        {retrieved && (
          <span className="block text-[var(--chat-text-secondary)]" data-citation-retrieved="">
            {retrieved}
          </span>
        )}
        {snippet && (
          <span className="mt-1 block text-[var(--chat-text-secondary)]" data-citation-snippet="">
            {snippet}
          </span>
        )}
      </span>
    </>
  );
  if (!href) {
    return (
      <div
        data-citation-source-unlinked=""
        className="flex items-start gap-1.5 rounded-md px-2 py-1.5 text-[var(--chat-text-primary)]"
      >
        {body}
      </div>
    );
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-citation-source-row=""
      className={cn(
        'flex items-start gap-1.5 rounded-md px-2 py-1.5 no-underline',
        'text-[var(--chat-text-primary)] transition-colors duration-instant motion-reduce:transition-none',
        'hover:bg-[var(--chat-surface-hover)] focus-visible:bg-[var(--chat-surface-hover)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]',
      )}
    >
      {body}
    </a>
  );
}

const HOVER_OPEN_DELAY_MS = 150;
const HOVER_CLOSE_DELAY_MS = 200;
const TOUCH_POINTER = 'touch';

type OpenReason = 'hover' | 'focus' | 'press';

const CHIP_CLASS = cn(
  'relative mx-0.5 inline-flex h-4 max-w-[8.5rem] items-center gap-1 align-middle',
  'rounded-full bg-[var(--chat-surface-hover)] px-1.5',
  'text-caption leading-none font-medium text-[var(--chat-text-secondary)] no-underline',
  "before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']",
  'transition-colors duration-instant hover:text-[var(--chat-text-primary)] motion-reduce:transition-none',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]',
);

export function CitationChip({ items }: { items: readonly CitationItem[] }) {
  const [open, setOpen] = useState(false);
  const reason = useRef<OpenReason | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const anchorRef = useRef<HTMLElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const returningFocus = useRef(false);
  const contentId = useId();

  const clearTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const show = useCallback(
    (why: OpenReason) => {
      clearTimer();
      if (!open || why === 'press') reason.current = why;
      if (open && why === 'press') {
        contentRef.current?.querySelector<HTMLElement>('[data-citation-source-row]')?.focus();
      }
      setOpen(true);
    },
    [clearTimer, open],
  );

  const hide = useCallback(() => {
    clearTimer();
    reason.current = null;
    setOpen(false);
  }, [clearTimer]);

  const scheduleHide = useCallback(() => {
    if (reason.current !== 'hover') return;
    clearTimer();
    timer.current = setTimeout(hide, HOVER_CLOSE_DELAY_MS);
  }, [clearTimer, hide]);

  const first = items[0];
  if (!first) return null;

  const grouped = items.length > 1;
  const firstHref = safeExternalHref(first.citation.url);
  const extraCount = items.length - 1;
  const siteName = citationSiteName(first.citation);
  const shortName = citationShortName(first.citation) || String(first.index);
  const ariaLabel = translateUiPlural(
    'chat',
    'counts.citationSources',
    items.length,
    { one: 'Source {{indices}}: {{sites}}', other: 'Sources {{indices}}: {{sites}}' },
    {
      indices: items.map((item) => item.index).join(', '),
      sites: grouped
        ? items.map((item) => citationSiteName(item.citation)).join(', ')
        : first.citation.title || siteName,
    },
  );

  const triggerEvents = {
    onPointerEnter: (event: React.PointerEvent) => {
      if (event.pointerType === TOUCH_POINTER || open) {
        clearTimer();
        return;
      }
      clearTimer();
      timer.current = setTimeout(() => show('hover'), HOVER_OPEN_DELAY_MS);
    },
    onPointerLeave: (event: React.PointerEvent) => {
      if (event.pointerType === TOUCH_POINTER) return;
      if (!open) clearTimer();
      scheduleHide();
    },
    onFocus: () => {
      if (!open && !returningFocus.current) show('focus');
    },
    onBlur: (event: React.FocusEvent) => {
      const next = event.relatedTarget;
      if (next instanceof Node && contentRef.current?.contains(next)) return;
      if (reason.current !== 'press') hide();
    },
  };

  const chipBody = (
    <>
      <CitationFavicon
        citation={first.citation}
        imgClassName="h-3 w-3 shrink-0 rounded-full object-contain"
        fallbackClassName="h-3 w-3 shrink-0 text-[var(--chat-text-muted)]"
      />
      <span className="truncate">{shortName}</span>
      {extraCount > 0 && (
        <span className="shrink-0 text-[var(--chat-text-muted)]">{`+${extraCount}`}</span>
      )}
    </>
  );

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) show('press');
        else hide();
      }}
    >
      <Popover.Anchor asChild>
        {grouped || !firstHref ? (
          <button
            ref={(node) => {
              anchorRef.current = node;
            }}
            type="button"
            aria-label={ariaLabel}
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-controls={open ? contentId : undefined}
            data-citation-chip=""
            className={CHIP_CLASS}
            onClick={() => show('press')}
            {...triggerEvents}
          >
            {chipBody}
          </button>
        ) : (
          <a
            ref={(node) => {
              anchorRef.current = node;
            }}
            href={firstHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={ariaLabel}
            aria-describedby={open ? contentId : undefined}
            data-citation-chip=""
            className={CHIP_CLASS}
            {...triggerEvents}
          >
            {chipBody}
          </a>
        )}
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          ref={contentRef}
          id={contentId}
          side="top"
          sideOffset={6}
          aria-label={ariaLabel}
          onOpenAutoFocus={(event) => {
            if (reason.current !== 'press') event.preventDefault();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const active = document.activeElement;
            if (!active || active === document.body || contentRef.current?.contains(active)) {
              returningFocus.current = true;
              anchorRef.current?.focus();
              returningFocus.current = false;
            }
          }}
          onPointerEnter={clearTimer}
          onPointerLeave={(event) => {
            if (event.pointerType !== TOUCH_POINTER) scheduleHide();
          }}
          className={cn(
            'z-[var(--z-dropdown)] flex max-w-[320px] flex-col gap-0.5 rounded-lg border p-1 text-caption',
            'bg-[var(--chat-surface-overlay)] text-[var(--chat-text-primary)]',
            'border-[var(--chat-border)] shadow-[var(--chat-shadow-lg)]',
          )}
        >
          {items.map((item) => (
            <SourceRow key={item.index} index={item.index} citation={item.citation} />
          ))}
          <Popover.Arrow className="fill-[var(--chat-surface-overlay)]" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

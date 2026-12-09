import { forwardRef, useCallback, useEffect, useId, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { translateUi, useMenuKeyboard } from '@agiworkforce/ui';
import { cn } from '../lib/utils';

/** The closed list a person picks from when reporting an ad. */
export const SPONSORED_REPORT_REASONS = [
  'misleading',
  'offensive',
  'irrelevant',
  'sensitive_topic',
  'repetitive',
  'other',
] as const;
export type SponsoredReportReason = (typeof SPONSORED_REPORT_REASONS)[number];

/**
 * `default` is the ad. `hidden` is the one-line notice with Undo. `report` is the list of reasons
 * and `reported` the thanks line after one is picked. `why` explains the match.
 */
export type SponsoredCardView = 'default' | 'hidden' | 'report' | 'reported' | 'why';

export interface SponsoredCardAd {
  advertiser: string;
  title: string;
  body: string;
  ctaLabel: string;
  /** A path on this origin. Anything else, and the card renders nothing. */
  href: string;
  /** A path on this origin; anything else is not drawn. */
  imageUrl?: string;
}

export interface SponsoredCardProps {
  ad: SponsoredCardAd;
  view?: SponsoredCardView;
  /** The matched topic, shown by the `why` view. An ad topic key; an unknown key is shown as is. */
  topic?: string;
  /** Runs when the call to action is followed. The link itself navigates; nothing is prevented. */
  onCta?: () => void;
  onHide: () => void;
  onUndoHide: () => void;
  /** Opens the reasons list (the `report` view). */
  onOpenReport: () => void;
  onReport: (reason: SponsoredReportReason) => void;
  /** Opens the `why` view. */
  onOpenWhy: () => void;
  /** Leaves the `report` or `why` view without acting. */
  onCloseView: () => void;
  /** Starts a new chat about this ad. The card sends nothing and attaches no ad state. */
  onAsk: () => void;
  onOpenControls: () => void;
  className?: string;
}

const SAME_ORIGIN_PATH = /^\/(?![/\\])[^\s\\\p{Cc}]*$/u;

const REASON_DEFAULTS: Record<SponsoredReportReason, string> = {
  misleading: "It's misleading",
  offensive: "It's offensive",
  irrelevant: "It's not relevant to me",
  sensitive_topic: "It's about a sensitive topic",
  repetitive: 'I see it too often',
  other: 'Something else',
};

const TOPIC_DEFAULTS: Record<string, string> = {
  software: 'Software',
  developer_tools: 'Developer tools',
  productivity: 'Productivity',
  writing: 'Writing',
  learning: 'Learning',
  travel: 'Travel',
  food_and_drink: 'Food and drink',
  home: 'Home',
  electronics: 'Electronics',
  entertainment: 'Entertainment',
};

const ASK_DRAFT_DEFAULT = 'Tell me more about "{{title}}" from {{advertiser}}.';

/** The composer text for "Ask about this ad": the person's own message, sent only when they send it. */
export function sponsoredAskDraft(ad: Pick<SponsoredCardAd, 'title' | 'advertiser'>): string {
  return translateUi('ads', 'askDraft', ASK_DRAFT_DEFAULT, {
    title: ad.title,
    advertiser: ad.advertiser,
  });
}

const TEXT_CLASS =
  'text-[length:var(--chat-type-body-size)] leading-[var(--chat-type-body-height)]';
const FOCUS_CLASS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]';
const BUTTON_CLASS = cn(
  'inline-flex min-h-9 shrink-0 items-center justify-center rounded-full px-4 font-medium transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
  FOCUS_CLASS,
);
const PRIMARY_CLASS =
  'bg-[var(--chat-accent-primary)] text-[var(--chat-accent-on-primary)] hover:opacity-90';
const QUIET_CLASS = 'text-[var(--chat-text-primary)] hover:bg-[var(--chat-surface-hover)]';
const ROW_CLASS = cn(
  'flex min-h-10 w-full items-center rounded-[var(--chat-radius-md)] px-3 text-start text-[var(--chat-text-primary)] transition-colors hover:bg-[var(--chat-surface-hover)] motion-reduce:transition-none pointer-coarse:min-h-11',
  FOCUS_CLASS,
  TEXT_CLASS,
);

/**
 * One clearly labelled sponsored card, drawn from plain props. It holds no fetch, store, router or
 * flag logic and assumes no surface, plan or route: the caller decides whether and when it exists,
 * records the events and owns the view. "Sponsored" is always beside the advertiser, so the card
 * never reads as part of the answer above it. Only the open state of its menu is local.
 */
export const SponsoredCard = forwardRef<HTMLElement, SponsoredCardProps>(function SponsoredCard(
  {
    ad,
    view = 'default',
    topic,
    onCta,
    onHide,
    onUndoHide,
    onOpenReport,
    onReport,
    onOpenWhy,
    onCloseView,
    onAsk,
    onOpenControls,
    className,
  },
  ref,
) {
  const noticeId = useId();
  const reportTitleId = useId();
  const whyTitleId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuPanelRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const undoRef = useRef<HTMLButtonElement | null>(null);
  const firstReasonRef = useRef<HTMLButtonElement | null>(null);
  const thanksRef = useRef<HTMLParagraphElement | null>(null);
  const whyRef = useRef<HTMLDivElement | null>(null);
  const previousView = useRef<SponsoredCardView>(view);

  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useMenuKeyboard({
    open: menuOpen,
    onClose: closeMenu,
    panelRef: menuPanelRef,
    triggerRef,
  });

  useEffect(() => {
    if (!menuOpen) return;
    const closeOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, [menuOpen]);

  // The control that held focus unmounts when the view changes, so focus goes to the next thing
  // the person needs: Undo, the first reason, the thanks, the explanation, or back to the menu.
  useEffect(() => {
    if (previousView.current === view) return;
    previousView.current = view;
    const target =
      view === 'hidden'
        ? undoRef
        : view === 'report'
          ? firstReasonRef
          : view === 'reported'
            ? thanksRef
            : view === 'why'
              ? whyRef
              : triggerRef;
    target.current?.focus();
  }, [view]);

  if (!SAME_ORIGIN_PATH.test(ad.href)) return null;

  const label = translateUi('ads', 'label', 'Sponsored');
  const regionLabel =
    view === 'hidden'
      ? label
      : translateUi('ads', 'regionLabel', 'Sponsored by {{advertiser}}', {
          advertiser: ad.advertiser,
        });
  const imageUrl = ad.imageUrl && SAME_ORIGIN_PATH.test(ad.imageUrl) ? ad.imageUrl : undefined;
  const pick = (action: () => void) => () => {
    setMenuOpen(false);
    action();
  };
  const inReadingView = view === 'report' || view === 'why';
  const topicLabel = topic
    ? translateUi('ads', `topics.${topic}`, TOPIC_DEFAULTS[topic] ?? topic)
    : null;

  return (
    <section
      ref={ref}
      aria-label={regionLabel}
      data-testid="sponsored-card"
      data-view={view}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && inReadingView && !menuOpen) {
          event.stopPropagation();
          onCloseView();
        }
      }}
      className={cn(
        'rounded-[var(--chat-radius-xl)] border border-[var(--chat-border)] bg-[var(--chat-surface-base)] text-[var(--chat-text-secondary)]',
        TEXT_CLASS,
        className,
      )}
    >
      {view === 'hidden' ? (
        <div className="flex min-h-10 items-center gap-2 px-4 py-1">
          <p id={noticeId} role="status" className="min-w-0 grow">
            {translateUi('ads', 'hidden.notice', 'Ad hidden.')}
          </p>
          <button
            ref={undoRef}
            type="button"
            onClick={onUndoHide}
            aria-describedby={noticeId}
            className={cn(BUTTON_CLASS, QUIET_CLASS, 'px-3')}
          >
            {translateUi('ads', 'hidden.undo', 'Undo')}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3 p-4">
          <div className="flex items-center gap-2">
            <p className="flex min-w-0 grow items-baseline gap-2">
              <span className="shrink-0 font-medium text-[var(--chat-text-primary)]">{label}</span>
              <span aria-hidden="true">·</span>
              <span className="min-w-0 truncate">{ad.advertiser}</span>
            </p>
            {view === 'default' ? (
              <div ref={menuRef} className="relative shrink-0">
                <button
                  ref={triggerRef}
                  type="button"
                  aria-label={translateUi('ads', 'menu.label', 'Ad options')}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((open) => !open)}
                  className={cn(
                    'inline-flex size-9 items-center justify-center rounded-full text-[var(--chat-text-secondary)] transition-colors hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)] motion-reduce:transition-none pointer-coarse:size-11',
                    FOCUS_CLASS,
                  )}
                >
                  <MoreHorizontal size={18} strokeWidth={1.75} aria-hidden="true" />
                </button>
                {menuOpen ? (
                  <div
                    ref={menuPanelRef}
                    role="menu"
                    aria-label={translateUi('ads', 'menu.label', 'Ad options')}
                    className="absolute end-0 top-full z-[var(--z-dropdown)] mt-1 min-w-56 rounded-[var(--chat-radius-lg)] border border-[var(--chat-border)] bg-[var(--chat-surface-elevated)] p-1 shadow-[var(--chat-shadow-lg)]"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={pick(onHide)}
                      className={ROW_CLASS}
                    >
                      {translateUi('ads', 'menu.hide', 'Hide ad')}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={pick(onOpenReport)}
                      className={ROW_CLASS}
                    >
                      {translateUi('ads', 'menu.report', 'Report ad')}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={pick(onOpenWhy)}
                      className={ROW_CLASS}
                    >
                      {translateUi('ads', 'menu.why', 'Why this ad')}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={pick(onAsk)}
                      className={ROW_CLASS}
                    >
                      {translateUi('ads', 'menu.ask', 'Ask about this ad')}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={pick(onOpenControls)}
                      className={ROW_CLASS}
                    >
                      {translateUi('ads', 'menu.controls', 'Ads controls')}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          {view === 'default' ? (
            <>
              <div className="flex items-start gap-3">
                <div className="flex min-w-0 grow flex-col gap-1">
                  <p className="font-medium text-[var(--chat-text-primary)]">{ad.title}</p>
                  <p>{ad.body}</p>
                </div>
                {imageUrl ? (
                  <img
                    src={imageUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="size-16 shrink-0 rounded-[var(--chat-radius-md)] object-cover"
                  />
                ) : null}
              </div>
              <div>
                <a
                  href={ad.href}
                  onClick={onCta}
                  className={cn(BUTTON_CLASS, PRIMARY_CLASS, 'no-underline')}
                >
                  {ad.ctaLabel}
                </a>
              </div>
            </>
          ) : null}

          {view === 'report' ? (
            <div role="group" aria-labelledby={reportTitleId} className="flex flex-col gap-2">
              <p id={reportTitleId} className="font-medium text-[var(--chat-text-primary)]">
                {translateUi('ads', 'report.title', 'Why are you reporting this ad?')}
              </p>
              <ul className="flex flex-col">
                {SPONSORED_REPORT_REASONS.map((reason, index) => (
                  <li key={reason}>
                    <button
                      ref={index === 0 ? firstReasonRef : undefined}
                      type="button"
                      onClick={() => onReport(reason)}
                      className={ROW_CLASS}
                    >
                      {translateUi('ads', `report.reasons.${reason}`, REASON_DEFAULTS[reason])}
                    </button>
                  </li>
                ))}
              </ul>
              <div>
                <button
                  type="button"
                  onClick={onCloseView}
                  className={cn(BUTTON_CLASS, QUIET_CLASS, 'px-3')}
                >
                  {translateUi('ads', 'cancel', 'Cancel')}
                </button>
              </div>
            </div>
          ) : null}

          {view === 'reported' ? (
            <p
              ref={thanksRef}
              role="status"
              tabIndex={-1}
              className="text-[var(--chat-text-primary)] outline-none"
            >
              {translateUi('ads', 'report.thanks', "Thanks, we'll review this ad.")}
            </p>
          ) : null}

          {view === 'why' ? (
            <div
              ref={whyRef}
              role="group"
              aria-labelledby={whyTitleId}
              tabIndex={-1}
              className="flex flex-col gap-2 outline-none"
            >
              <p id={whyTitleId} className="font-medium text-[var(--chat-text-primary)]">
                {translateUi('ads', 'why.title', 'Why this ad')}
              </p>
              {topicLabel ? (
                <p>
                  {translateUi('ads', 'why.matched', 'Matched topic: {{topic}}', {
                    topic: topicLabel,
                  })}
                </p>
              ) : null}
              <p>
                {translateUi('ads', 'why.neverChangesAnswers', 'Ads never change your answers.')}
              </p>
              <div>
                <button
                  type="button"
                  onClick={onCloseView}
                  className={cn(BUTTON_CLASS, QUIET_CLASS, 'px-3')}
                >
                  {translateUi('ads', 'close', 'Close')}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
});

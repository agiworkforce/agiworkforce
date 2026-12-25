'use client';

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X, type LucideIcon } from 'lucide-react';
import { noticesTakeTheirOwnBand, useProductNoticeHost } from './ProductNoticeHost';

export type ProductNoticeTone = 'danger' | 'warning' | 'info';

const ICON_TONE: Readonly<Record<ProductNoticeTone, string>> = {
  danger: 'text-danger-text',
  warning: 'text-warning-text',
  info: 'text-info-text',
};

const FLOATING = 'absolute inset-x-0 top-14';
const IN_THE_COLUMN = 'relative py-2 empty:hidden';
const AT_THE_TOP_OF_THE_PAGE =
  'relative pb-2 pt-[max(0.5rem,var(--agi-window-title-strip,0px))] empty:hidden';

export function ProductNoticeStack({ children }: { children: ReactNode }) {
  const host = useProductNoticeHost();
  const stackRef = useRef<HTMLDivElement>(null);
  const ownBand = noticesTakeTheirOwnBand(host);

  useLayoutEffect(() => {
    const stack = stackRef.current;
    const shell = ownBand ? null : host?.parentElement;
    if (!stack) return;
    const updateInset = () => {
      const bottom = stack.childElementCount ? stack.getBoundingClientRect().bottom : 0;
      if (shell) {
        const header = shell.querySelector('[data-app-header], [data-quick-ask-header]');
        const inset = bottom
          ? Math.max(0, bottom - (header?.getBoundingClientRect().bottom ?? 0))
          : 0;
        shell.style.setProperty('--agi-product-notice-inset', `${Math.ceil(inset)}px`);
      }
      document.documentElement.style.setProperty(
        '--agi-product-notice-bottom',
        `${Math.ceil(bottom)}px`,
      );
    };
    updateInset();
    const observer = new ResizeObserver(updateInset);
    observer.observe(stack);
    window.addEventListener('resize', updateInset);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateInset);
      shell?.style.removeProperty('--agi-product-notice-inset');
      document.documentElement.style.removeProperty('--agi-product-notice-bottom');
    };
  }, [host, ownBand]);

  const place = !host ? AT_THE_TOP_OF_THE_PAGE : ownBand ? IN_THE_COLUMN : FLOATING;
  const stack = (
    <div
      ref={stackRef}
      data-product-notice-stack=""
      className={`pointer-events-none z-[var(--z-banner)] flex max-h-[max(0px,calc(40dvh-3.5rem))] flex-col items-center gap-2 overflow-y-auto overscroll-contain px-4 [scrollbar-width:thin] ${place}`}
    >
      {children}
    </div>
  );
  return host ? createPortal(stack, host) : stack;
}

interface ProductNoticeCardProps {
  icon: LucideIcon;
  tone: ProductNoticeTone;
  message: string;
  action?: ReactNode;
  onDismiss?: () => void;
}

export function ProductNoticeCard({
  icon: Icon,
  tone,
  message,
  action,
  onDismiss,
}: ProductNoticeCardProps) {
  const messageRef = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);

  useLayoutEffect(() => {
    const text = messageRef.current;
    if (!text || expanded) return;
    const measure = () => setClamped(text.scrollHeight > text.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(text);
    return () => observer.disconnect();
  }, [message, expanded]);

  return (
    <div
      role={tone === 'info' ? 'status' : 'alert'}
      className="pointer-events-auto flex w-full max-w-3xl shrink-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-popover px-4 py-2 text-sm text-foreground shadow-sm"
    >
      <div className="flex min-w-0 grow basis-80 items-start gap-3 py-1">
        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${ICON_TONE[tone]}`} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p
            ref={messageRef}
            data-product-notice-message=""
            className={expanded ? 'wrap-anywhere' : 'line-clamp-2 wrap-anywhere'}
          >
            {message}
          </p>
          {clamped || expanded ? (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((open) => !open)}
              className="min-h-6 rounded-sm font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline pointer-coarse:min-h-11"
            >
              {expanded ? 'Show less' : 'Show more'}
            </button>
          ) : null}
        </div>
      </div>
      {action || onDismiss ? (
        <div className="ms-auto flex shrink-0 items-center gap-2">
          {action}
          {onDismiss ? (
            <button
              type="button"
              aria-label="Dismiss this notice"
              onClick={onDismiss}
              className="flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

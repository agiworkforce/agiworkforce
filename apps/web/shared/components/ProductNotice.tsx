'use client';

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { LucideIcon } from 'lucide-react';
import { NoticeCard } from '@agiworkforce/ui';
import {
  HOST_ON_ITS_WAY,
  noticesStandAtTheBox,
  noticesTakeTheirOwnBand,
  useProductNoticeHost,
} from './ProductNoticeHost';

export type ProductNoticeTone = 'danger' | 'warning' | 'info';

const FLOATING = 'absolute inset-x-0 top-14';
const BAND =
  'max-h-[max(0px,calc(40dvh-3.5rem))] items-center gap-2 overflow-y-auto overscroll-contain px-4 [scrollbar-width:thin]';
const ABOVE_THE_BOX = 'relative pb-2 empty:hidden [&>*~*]:hidden';
const IN_THE_COLUMN = 'relative py-2 empty:hidden';
const AT_THE_TOP_OF_THE_PAGE =
  'relative pb-2 pt-[max(0.5rem,var(--agi-window-title-strip,0px))] empty:hidden';

export function ProductNoticeStack({ children }: { children: ReactNode }) {
  const place = useProductNoticeHost();
  const onItsWay = place === HOST_ON_ITS_WAY;
  const host = onItsWay ? null : place;
  const stackRef = useRef<HTMLDivElement>(null);
  const ownBand = noticesTakeTheirOwnBand(host);
  const atTheBox = noticesStandAtTheBox(host);

  useLayoutEffect(() => {
    const stack = stackRef.current;
    const shell = ownBand ? null : host?.parentElement;
    if (!stack) return;
    const updateInset = () => {
      const bottom =
        !atTheBox && stack.childElementCount ? stack.getBoundingClientRect().bottom : 0;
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
  }, [atTheBox, host, ownBand]);

  const band = !host ? AT_THE_TOP_OF_THE_PAGE : ownBand ? IN_THE_COLUMN : FLOATING;
  const stack = (
    <div
      ref={stackRef}
      data-product-notice-stack=""
      hidden={onItsWay}
      className={
        onItsWay
          ? undefined
          : `pointer-events-none flex flex-col ${
              atTheBox ? ABOVE_THE_BOX : `z-[var(--z-banner)] ${BAND} ${band}`
            }`
      }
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
    <NoticeCard
      role={tone === 'info' ? 'status' : 'alert'}
      className="max-w-3xl shrink-0"
      icon={Icon}
      title={
        <p
          ref={messageRef}
          data-product-notice-message=""
          className={expanded ? 'wrap-anywhere' : 'line-clamp-2 wrap-anywhere'}
        >
          {message}
        </p>
      }
      actionSlot={action}
      onDismiss={onDismiss}
      dismissLabel="Dismiss this notice"
    >
      {clamped || expanded ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
          className="min-h-6 rounded-sm text-[13px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      ) : null}
    </NoticeCard>
  );
}

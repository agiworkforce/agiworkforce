'use client';

/**
 * A composer popover that cannot be clipped away.
 *
 * The composer sits at the bottom of a column of `overflow-hidden` flex
 * containers (the chat shell clips its own scroll regions), so an in-place
 * `absolute bottom-full` popover taller than the space above the composer is
 * cut off, and the clipped rows stop receiving pointer events.
 *
 * `position: fixed` alone does not fix it either: an ancestor with a
 * `backdrop-filter` becomes the containing block for fixed descendants, so the
 * clip would return on the narrow viewports where space is tightest.
 *
 * So: render through a portal on `document.body`, position from the trigger's
 * own rect, flip below when there is more room there, and clamp the height to
 * the viewport with internal scrolling. A menu can then be arbitrarily tall and
 * every row stays reachable.
 *
 * The caller keeps ownership of open/close state and of its own outside-click
 * handling; because the content is portaled OUT of the trigger's subtree, a
 * caller whose "click outside" test is `triggerWrapper.contains(target)` must
 * also consult {@link AnchoredComposerMenuProps.contentRef}, or every click
 * inside the menu reads as an outside click.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@shared/lib/utils';

const ANCHOR_OFFSET_PX = 8;
const VIEWPORT_PADDING_PX = 8;
const MIN_USABLE_SPACE_PX = 160;
const FOCUSABLE_ITEM_SELECTOR =
  'button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const NAV_KEYS = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
/** Marks a form inside a menu: its keys belong to its fields until it is saved or cancelled. */
export const MENU_FORM_ATTRIBUTE = 'data-composer-menu-form';

function isRendered(el: HTMLElement): boolean {
  return typeof el.checkVisibility === 'function' ? el.checkVisibility() : true;
}

function focusableItems(node: HTMLElement | null): HTMLElement[] {
  if (!node) return [];
  return Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE_ITEM_SELECTOR)).filter(isRendered);
}

export interface AnchoredComposerMenuProps {
  anchorRef: React.RefObject<HTMLElement | null>;
  open: boolean;
  align?: 'start' | 'end';
  contentRef?: React.RefObject<HTMLDivElement | null>;
  className?: string;
  /** Announced name for the popup. Without it the panel is an unlabelled region. */
  label: string;
  /**
   * Moves focus to the first focusable row on open, and lets Arrow/Home/End
   * move real focus between rows. Right for a menu opened by a click; wrong
   * for one opened by typing (mentions, slash commands), where taking focus
   * off the input sends the rest of the user's keystrokes nowhere, that
   * caller keeps focus in its own field and moves a virtual highlight from
   * the same keydown it already reads.
   */
  autoFocusFirstItem?: boolean;
  /** Escape and Tab-out close the popup through this. */
  onRequestClose?: () => void;
  matchAnchorWidth?: boolean;
  children: React.ReactNode;
}

interface Position {
  left: number;
  bottom?: number;
  top?: number;
  maxHeight: number;
  width?: number;
}

export function AnchoredComposerMenu({
  anchorRef,
  open,
  align = 'start',
  contentRef,
  className,
  label,
  autoFocusFirstItem = true,
  onRequestClose,
  matchAnchorWidth = false,
  children,
}: AnchoredComposerMenuProps) {
  const internalRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const [moreBelow, setMoreBelow] = useState(false);
  const updateMoreBelow = useCallback(() => {
    const node = internalRef.current;
    setMoreBelow(Boolean(node && node.scrollHeight - node.scrollTop - node.clientHeight > 1));
  }, []);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const setContentNode = useCallback(
    (node: HTMLDivElement | null) => {
      internalRef.current = node;
      if (contentRef) contentRef.current = node;
    },
    [contentRef],
  );

  const reposition = useCallback(() => {
    const anchor = anchorRef.current;
    const content = internalRef.current;
    if (!anchor || !content) return;

    const anchorRect = anchor.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    const spaceAbove = anchorRect.top - ANCHOR_OFFSET_PX - VIEWPORT_PADDING_PX;
    const spaceBelow = viewportHeight - anchorRect.bottom - ANCHOR_OFFSET_PX - VIEWPORT_PADDING_PX;

    const naturalHeight = content.scrollHeight;

    const placeAbove =
      naturalHeight <= spaceAbove || spaceAbove >= spaceBelow || spaceAbove >= MIN_USABLE_SPACE_PX;

    const width = matchAnchorWidth ? anchorRect.width : content.offsetWidth;
    let left = align === 'end' ? anchorRect.right - width : anchorRect.left;
    left = Math.min(
      Math.max(left, VIEWPORT_PADDING_PX),
      Math.max(VIEWPORT_PADDING_PX, viewportWidth - width - VIEWPORT_PADDING_PX),
    );

    const sized = matchAnchorWidth ? { width } : {};
    setPosition(
      placeAbove
        ? {
            left,
            bottom: viewportHeight - anchorRect.top + ANCHOR_OFFSET_PX,
            maxHeight: Math.max(MIN_USABLE_SPACE_PX, spaceAbove),
            ...sized,
          }
        : {
            left,
            top: anchorRect.bottom + ANCHOR_OFFSET_PX,
            maxHeight: Math.max(MIN_USABLE_SPACE_PX, spaceBelow),
            ...sized,
          },
    );
  }, [align, anchorRef, matchAnchorWidth]);

  useLayoutEffect(() => {
    if (!open || !mounted) {
      setPosition(null);
      return;
    }
    reposition();
  }, [open, mounted, reposition]);

  useEffect(() => {
    if (!open || !mounted) return undefined;
    const onChange = () => reposition();
    window.addEventListener('resize', onChange);
    window.addEventListener('scroll', onChange, true);

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onChange) : undefined;
    if (observer && internalRef.current) observer.observe(internalRef.current);

    return () => {
      window.removeEventListener('resize', onChange);
      window.removeEventListener('scroll', onChange, true);
      observer?.disconnect();
    };
  }, [open, mounted, reposition]);

  // Synchronous, not a deferred effect: a key pressed right after open must
  // find an item holding focus, or the wrap-around math runs against index -1.
  const focusedOnOpenRef = useRef(false);
  useLayoutEffect(() => {
    if (!open) {
      focusedOnOpenRef.current = false;
      return;
    }
    // `position` gates this: until it is computed the panel still carries
    // `visibility: hidden`, and `checkVisibility()` reports every row
    // unfocusable, so the first pass found nothing and focus stayed on the
    // trigger in a real browser while jsdom (no checkVisibility) passed.
    if (!mounted || !autoFocusFirstItem || !position || focusedOnOpenRef.current) return;
    const node = contentRef?.current ?? internalRef.current;
    const first = focusableItems(node)[0];
    if (!first) return;
    first.focus();
    focusedOnOpenRef.current = true;
  }, [open, mounted, contentRef, autoFocusFirstItem, position]);

  // Capture phase: a surrounding list (the sidebar) runs its own arrow-key
  // navigation on a bubble-phase listener and must lose this race. A plain
  // useEffect is a passive effect deferred until after paint, on a separate
  // task from the click that opened the menu - a key pressed in that gap (a
  // fast real user, or any programmatic open+key pair with no gap between
  // them) reaches the browser before this listener attaches, so it falls
  // through uncaught to whatever ambient handler is already listening.
  // useLayoutEffect runs synchronously in the same commit as the `open`
  // state change, before the browser can process a subsequent input event.
  useLayoutEffect(() => {
    if (!open || !mounted) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (!onRequestClose) return;
        event.stopPropagation();
        onRequestClose();
        anchorRef.current?.focus();
        return;
      }
      if (event.key === 'Tab') {
        if (!onRequestClose || !autoFocusFirstItem) return;
        const panel = contentRef?.current ?? internalRef.current;
        if (!panel?.contains(document.activeElement)) return;
        const form = panel.querySelector<HTMLElement>(`[${MENU_FORM_ATTRIBUTE}]`);
        if (form) {
          const fields = focusableItems(form);
          const edge = event.shiftKey ? fields[0] : fields.at(-1);
          if (form.contains(document.activeElement) && document.activeElement !== edge) return;
          event.preventDefault();
          (event.shiftKey ? fields.at(-1) : fields[0])?.focus();
          return;
        }
        anchorRef.current?.focus();
        onRequestClose();
        return;
      }
      if (!autoFocusFirstItem || !NAV_KEYS.includes(event.key)) return;
      if (document.activeElement?.closest(`[${MENU_FORM_ATTRIBUTE}]`)) return;
      const node = contentRef?.current ?? internalRef.current;
      const items = focusableItems(node);
      if (items.length === 0) return;
      event.preventDefault();
      event.stopPropagation();
      const current = items.indexOf(document.activeElement as HTMLElement);
      const next =
        event.key === 'ArrowDown'
          ? (current + 1 + items.length) % items.length
          : event.key === 'ArrowUp'
            ? (current - 1 + items.length) % items.length
            : event.key === 'Home'
              ? 0
              : items.length - 1;
      items[next]?.focus();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [open, mounted, onRequestClose, anchorRef, contentRef, autoFocusFirstItem]);

  useLayoutEffect(() => {
    if (open && mounted && position) updateMoreBelow();
  }, [open, mounted, position, updateMoreBelow]);

  if (!open || !mounted) return null;

  return createPortal(
    <div
      ref={setContentNode}
      role="dialog"
      aria-modal="false"
      aria-label={label}
      style={{
        position: 'fixed',
        left: position?.left ?? 0,
        ...(position?.bottom !== undefined ? { bottom: position.bottom } : {}),
        ...(position?.top !== undefined ? { top: position.top } : {}),
        maxHeight: position?.maxHeight,
        ...(position?.width !== undefined ? { width: position.width } : {}),
        visibility: position ? 'visible' : 'hidden',
      }}
      onScroll={updateMoreBelow}
      className={cn(
        'z-[var(--z-popover)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-popover shadow-e3',
        className,
      )}
    >
      {children}
      {moreBelow ? (
        <div
          aria-hidden="true"
          data-testid="composer-menu-more-below"
          className="pointer-events-none sticky bottom-0 -mt-8 h-8 bg-gradient-to-t from-popover to-transparent"
        />
      ) : null}
    </div>,
    document.body,
  );
}

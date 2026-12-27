'use client';

import * as React from 'react';

const MENU = '[role="menu"]';

const useIsomorphicLayoutEffect =
  typeof window === 'undefined' ? React.useEffect : React.useLayoutEffect;

let lastLine: { line: Element; opener: HTMLElement | null } | null = null;

function namedMenuButton(line: Element): HTMLElement | null {
  const menu = line.closest(MENU);
  if (!menu) return null;
  const labelledBy = menu.getAttribute('aria-labelledby');
  const button =
    (labelledBy ? document.getElementById(labelledBy) : null) ??
    [...document.querySelectorAll<HTMLElement>('[aria-controls]')].find(
      (element) => menu.id !== '' && element.getAttribute('aria-controls') === menu.id,
    ) ??
    null;
  if (!button || menu.contains(button)) return null;
  return button.closest(MENU) ? namedMenuButton(button) : button;
}

function rememberLine(event: FocusEvent): void {
  const line = event.target;
  if (!(line instanceof Element) || !line.closest(MENU)) {
    lastLine = null;
    return;
  }
  const from = event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null;
  const before = from?.closest(MENU) ? (lastLine?.opener ?? null) : from;
  lastLine = { line, opener: namedMenuButton(line) ?? before };
}

/**
 * A menu goes away with its line, often before the window that line opened reads what held focus.
 * Every menu calls this, so the button behind the line is known by then.
 */
export function useRememberMenuButton(open = true): void {
  useIsomorphicLayoutEffect(() => {
    if (open) document.addEventListener('focusin', rememberLine, true);
  }, [open]);
}

/** What should hold focus again once the window opening now closes. */
export function focusedOpener(): HTMLElement | null {
  const active = document.activeElement;
  if (active instanceof HTMLElement && active !== document.body) {
    if (!active.closest(MENU)) return active;
    return (lastLine?.line === active ? lastLine.opener : namedMenuButton(active)) ?? active;
  }
  return lastLine && !lastLine.line.isConnected ? lastLine.opener : null;
}

interface FocusReturnOptions {
  opener?: HTMLElement | null;
  getRestoreTarget?: () => HTMLElement | null;
  onOpenAutoFocus?: (event: Event) => void;
  onCloseAutoFocus?: (event: Event) => void;
}

/**
 * Radix restores focus to its own trigger, and a controlled window has none, so closing it dropped
 * focus on the body. The opener is read in onOpenAutoFocus, which fires before focus moves in; the
 * first render is too early for a window opened from inside another one.
 */
export function useFocusReturn({
  opener,
  getRestoreTarget,
  onOpenAutoFocus,
  onCloseAutoFocus,
}: FocusReturnOptions) {
  const openerRef = React.useRef<HTMLElement | null>(null);

  const captureOpener = React.useCallback(
    (event: Event) => {
      openerRef.current = opener ?? focusedOpener();
      onOpenAutoFocus?.(event);
    },
    [onOpenAutoFocus, opener],
  );

  const restoreFocus = React.useCallback(
    (event: Event) => {
      onCloseAutoFocus?.(event);
      if (event.defaultPrevented) return;
      const remembered = openerRef.current;
      const preferred = getRestoreTarget?.();
      const target = preferred?.isConnected
        ? preferred
        : remembered?.isConnected
          ? remembered
          : remembered?.id
            ? document.getElementById(remembered.id)
            : null;
      if (!target) return;
      event.preventDefault();
      target.focus();
    },
    [getRestoreTarget, onCloseAutoFocus],
  );

  return { onOpenAutoFocus: captureOpener, onCloseAutoFocus: restoreFocus };
}

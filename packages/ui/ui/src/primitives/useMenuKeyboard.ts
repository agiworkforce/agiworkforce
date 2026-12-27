'use client';

import { useCallback, useEffect, useLayoutEffect, type RefObject } from 'react';

import { useRememberMenuButton } from './focusReturn';

const NAV_KEYS = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
const DEFAULT_ITEM_SELECTOR = '[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"]';
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * The WAI-ARIA menu keyboard contract for any hand-rolled `role="menu"` panel.
 *
 * Listens in the CAPTURE phase on purpose: surrounding surfaces (the sidebar's
 * conversation list, for one) run their own arrow-key navigation on document
 * listeners and would otherwise consume the event first, walking focus out of
 * the open menu. A React handler on the panel loses that race in a real
 * browser while still passing in jsdom, which has no competing listener.
 *
 * Several menus can be open at once (a row menu and its portalled flyout), and
 * every one of them listens on the document. A menu leaves the keys to the one
 * that holds focus, so arrows move inside the flyout and Escape closes only it.
 */
export function useMenuKeyboard({
  open,
  onClose,
  panelRef,
  triggerRef,
  itemSelector = DEFAULT_ITEM_SELECTOR,
  autoFocusFirstItem = true,
  disabledItemsFocusable = false,
}: {
  open: boolean;
  onClose: () => void;
  panelRef: RefObject<HTMLElement | null>;
  triggerRef?: RefObject<HTMLElement | null>;
  itemSelector?: string;
  /** Off when the panel opens onto its own search field, which owns the keystrokes that follow. */
  autoFocusFirstItem?: boolean;
  disabledItemsFocusable?: boolean;
}): void {
  const items = useCallback((): HTMLElement[] => {
    const panel = panelRef.current;
    if (!panel) return [];
    return Array.from(panel.querySelectorAll<HTMLElement>(itemSelector)).filter(
      (el) =>
        !el.hasAttribute('disabled') &&
        (disabledItemsFocusable || el.getAttribute('aria-disabled') !== 'true'),
    );
  }, [panelRef, itemSelector, disabledItemsFocusable]);

  const focusItem = useCallback(
    (index: number) => {
      const list = items();
      if (list.length === 0) return;
      const next = ((index % list.length) + list.length) % list.length;
      list[next]?.focus();
    },
    [items],
  );

  const focusIsInAnotherMenu = useCallback((): boolean => {
    const panel = panelRef.current;
    const active = document.activeElement;
    if (!panel || !active) return false;
    const owner = active.closest('[role="menu"]');
    return owner !== null && !panel.contains(owner) && !owner.contains(panel);
  }, [panelRef]);

  useRememberMenuButton(open);

  useIsomorphicLayoutEffect(() => {
    if (!open || !autoFocusFirstItem) return;
    focusItem(0);
  }, [open, autoFocusFirstItem, focusItem]);

  useIsomorphicLayoutEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' && focusIsInAnotherMenu()) return;
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        triggerRef?.current?.focus();
        return;
      }
      if (event.key === 'Tab') {
        onClose();
        return;
      }
      if (!NAV_KEYS.includes(event.key)) return;
      const list = items();
      if (list.length === 0) return;
      event.preventDefault();
      event.stopPropagation();
      const current = list.indexOf(document.activeElement as HTMLElement);
      if (event.key === 'ArrowDown') focusItem(current + 1);
      else if (event.key === 'ArrowUp') focusItem(current - 1);
      else if (event.key === 'Home') focusItem(0);
      else focusItem(list.length - 1);
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose, focusItem, items, triggerRef, focusIsInAnotherMenu]);
}

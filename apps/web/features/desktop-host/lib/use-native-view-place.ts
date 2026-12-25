'use client';

import { useEffect, type RefObject } from 'react';
import type { BrowserPaneBounds } from '@agiworkforce/local-runtime-contract';

const MODAL_SELECTOR =
  '[aria-modal="true"], [role="alertdialog"], [role="dialog"][data-state="open"]';
const POPUP_SELECTOR = '[data-radix-popper-content-wrapper]';

export function placeOf(element: HTMLElement): BrowserPaneBounds {
  const rect = element.getBoundingClientRect();
  return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
}

function overlaps(element: Element, place: BrowserPaneBounds): boolean {
  const rect = element.getBoundingClientRect();
  return (
    rect.right > place.x &&
    rect.left < place.x + place.width &&
    rect.bottom > place.y &&
    rect.top < place.y + place.height
  );
}

function covered(place: BrowserPaneBounds): boolean {
  return (
    document.querySelector(MODAL_SELECTOR) !== null ||
    [...document.querySelectorAll(POPUP_SELECTOR)].some((popup) => overlaps(popup, place))
  );
}

export interface NativeViewPlaceHandlers {
  /** The place changed, or the view comes back after something covered it. */
  place: (bounds: BrowserPaneBounds, returning: boolean) => void;
  conceal: () => void;
}

/**
 * Keeps a view of the desktop app over an element of the page. The app draws
 * its views above everything the page draws, so the view steps aside for a
 * dialog, and for a menu that opens over it. `handlers` must be stable.
 */
export function useNativeViewPlace(
  element: RefObject<HTMLElement | null>,
  active: boolean,
  handlers: NativeViewPlaceHandlers,
): void {
  useEffect(() => {
    const target = element.current;
    if (!target || !active) return undefined;
    let frame = 0;
    let concealed = false;
    const settle = (again: boolean) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const place = placeOf(target);
        if (covered(place)) {
          if (!concealed) handlers.conceal();
          concealed = true;
        } else {
          handlers.place(place, concealed);
          concealed = false;
        }
        // A menu is added to the page first and put in its place a frame later.
        if (again && document.querySelector(POPUP_SELECTOR)) settle(false);
      });
    };
    const sync = () => settle(true);
    const resize = new ResizeObserver(sync);
    resize.observe(target);
    const overlays = new MutationObserver(sync);
    overlays.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-modal', 'data-state', 'role'],
    });
    window.addEventListener('resize', sync);
    window.addEventListener('scroll', sync, true);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      overlays.disconnect();
      window.removeEventListener('resize', sync);
      window.removeEventListener('scroll', sync, true);
      handlers.conceal();
    };
  }, [active, element, handlers]);
}

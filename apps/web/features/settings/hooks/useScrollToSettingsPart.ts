import { useEffect } from 'react';

import {
  WEB_SETTINGS_PARTS,
  settingsPartId,
  type WebSettingsPart,
} from '../lib/web-settings-sections';

export const SETTINGS_PANE_ID = 'settings-pane';

const FIND_ATTEMPTS = 30;
const SETTLE_MS = 10_000;
const USER_SCROLL_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

export interface SettingsPartRequest {
  part: WebSettingsPart;
  id: number;
}

/**
 * Brings a part of the open pane's page to the top of the pane.
 *
 * Sections above a part load after it mounts, so one alignment is not enough:
 * the part is kept aligned while the page grows, until the person scrolls or
 * the page has settled. The pane is scrolled itself, because scrollIntoView
 * would also scroll the dialog behind it and push the rail's title away.
 */
export function useScrollToSettingsPart(
  open: boolean,
  activeSection: string,
  request: SettingsPartRequest | null,
): void {
  useEffect(() => {
    if (!open || !request || activeSection !== WEB_SETTINGS_PARTS[request.part]) return;
    const partElementId = settingsPartId(request.part);
    let frame = 0;
    let attempts = 0;
    let timer = 0;
    let observer: ResizeObserver | undefined;
    let pane: HTMLElement | null = null;

    const align = (): boolean => {
      const block = document.getElementById(partElementId);
      pane = document.getElementById(SETTINGS_PANE_ID);
      if (!block || !pane) return false;
      pane.scrollTop += block.getBoundingClientRect().top - pane.getBoundingClientRect().top;
      return true;
    };

    const settle = () => {
      observer?.disconnect();
      window.clearTimeout(timer);
      for (const type of USER_SCROLL_EVENTS) pane?.removeEventListener(type, settle);
    };

    const start = () => {
      if (!align() || !pane) {
        attempts += 1;
        if (attempts < FIND_ATTEMPTS) frame = window.requestAnimationFrame(start);
        return;
      }
      const page = pane.firstElementChild;
      if (typeof ResizeObserver === 'function' && page) {
        observer = new ResizeObserver(() => align());
        observer.observe(page);
      }
      for (const type of USER_SCROLL_EVENTS) pane.addEventListener(type, settle, { passive: true });
      timer = window.setTimeout(settle, SETTLE_MS);
    };

    frame = window.requestAnimationFrame(start);
    return () => {
      window.cancelAnimationFrame(frame);
      settle();
    };
  }, [open, activeSection, request]);
}

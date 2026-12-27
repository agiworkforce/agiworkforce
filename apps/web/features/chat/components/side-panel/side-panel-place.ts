'use client';

import { createContext, useContext, useEffect, useState, type RefObject } from 'react';

export const MIN_PANEL_WIDTH = 360;
export const MIN_CHAT_BESIDE_PANEL = 320;
export const OVERVIEW_WIDTH = 320;
export const MIN_CHAT_BESIDE_OVERVIEW = 640;

/** The narrowest row that holds the chat and the panel side by side. */
export const MIN_SHARED_ROW = MIN_CHAT_BESIDE_PANEL + MIN_PANEL_WIDTH;

const CoversChatContext = createContext(false);
export const SidePanelCoversChatProvider = CoversChatContext.Provider;

/** Whether the panel lies over the chat, as on a phone, instead of beside it. */
export function useSidePanelCoversChat(): boolean {
  return useContext(CoversChatContext);
}

export interface RowRoom {
  panel: boolean;
  overview: boolean;
}

/**
 * Opening the panel can fold the list beside the row, which widens the row, so
 * the panel is judged on the width without the list. Judging it on the width of
 * the moment would let that fold change the answer halfway.
 */
export function roomInRow(row: HTMLElement): RowRoom {
  if (row.clientWidth === 0) return { panel: true, overview: true };
  const list = row.previousElementSibling;
  const listWidth = list instanceof HTMLElement && list.tagName === 'NAV' ? list.offsetWidth : 0;
  return {
    panel: row.clientWidth + listWidth >= MIN_SHARED_ROW,
    overview: row.clientWidth - OVERVIEW_WIDTH >= MIN_CHAT_BESIDE_OVERVIEW,
  };
}

export function useRowRoom(ref: RefObject<HTMLElement | null>): RowRoom {
  const [room, setRoom] = useState<RowRoom>({ panel: true, overview: true });

  useEffect(() => {
    const row = ref.current;
    if (!row) return undefined;
    const measure = () => {
      const next = roomInRow(row);
      setRoom((shown) =>
        shown.panel === next.panel && shown.overview === next.overview ? shown : next,
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [ref]);

  return room;
}

/** The part of the row the panel takes when its edge is dragged to `width` px. */
export function shareForWidth(width: number, rowWidth: number, maxShare: number): number {
  const widest = Math.max(
    MIN_PANEL_WIDTH,
    Math.min(rowWidth * maxShare, rowWidth - MIN_CHAT_BESIDE_PANEL),
  );
  return Math.min(widest, Math.max(MIN_PANEL_WIDTH, width)) / rowWidth;
}

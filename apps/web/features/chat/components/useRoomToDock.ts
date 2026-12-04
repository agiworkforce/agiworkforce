import { useEffect, useState, type CSSProperties, type RefObject } from 'react';
import { MIN_SIDE_PANEL_WIDTH } from '@agiworkforce/unified-chat';
import { SIDEBAR_RAIL_WIDTH } from '@agiworkforce/ui';

/** The narrowest reading column a docked side panel may leave, gutters excluded. */
export const MIN_CHAT_COLUMN_WIDTH = 400;

const COMPACT_GUTTER_TOKEN = '--gutter-compact';

/**
 * The resolved `--gutter-compact` token in px. A document without the design
 * tokens (a unit test) resolves it to nothing, which reads as no gutter.
 */
export function readCompactGutter(element: Element): number {
  const value = parseFloat(getComputedStyle(element).getPropertyValue(COMPACT_GUTTER_TOKEN));
  return Number.isFinite(value) ? value : 0;
}

/** The chat area a docked panel must leave: the reading column plus a gutter each side. */
export function minChatAreaWidth(gutter: number): number {
  return MIN_CHAT_COLUMN_WIDTH + 2 * gutter;
}

export function canDockBeside(rowWidth: number, gutter: number): boolean {
  return rowWidth >= minChatAreaWidth(gutter) + MIN_SIDE_PANEL_WIDTH;
}

export function maxDockedPanelWidth(rowWidth: number, gutter: number): number {
  return Math.max(MIN_SIDE_PANEL_WIDTH, rowWidth - minChatAreaWidth(gutter));
}

/**
 * The docked panel's inline size: the person's chosen width, capped so the chat
 * area keeps its minimum. `100%` is the panel's row, so the cap follows the row
 * without a re-render, and the gutter is read from the token rather than copied.
 */
export function dockedPanelStyle(preferredWidth: number): CSSProperties {
  return {
    width: preferredWidth,
    maxWidth: `max(${MIN_SIDE_PANEL_WIDTH}px, calc(100% - ${MIN_CHAT_COLUMN_WIDTH}px - 2 * var(${COMPACT_GUTTER_TOKEN})))`,
  };
}

/**
 * The row's width as it would be with a persistent sidebar beside it at the
 * rail. Opening a panel can collapse that sidebar (usePanelSidebarLatch), which
 * widens the row; deciding against the rail width keeps that collapse, and the
 * sidebar's width transition, from flipping the dock decision mid-way.
 */
export function rowWidthAtRail(row: HTMLElement): number {
  const sidebar = row.previousElementSibling;
  const slack =
    sidebar instanceof HTMLElement && sidebar.tagName === 'NAV'
      ? Math.max(0, sidebar.offsetWidth - SIDEBAR_RAIL_WIDTH)
      : 0;
  return row.clientWidth + slack;
}

export function useRoomToDock(panelRef: RefObject<HTMLElement | null>, active: boolean): boolean {
  const [room, setRoom] = useState(true);

  useEffect(() => {
    const row = panelRef.current?.parentElement;
    if (!active || !row) return undefined;
    const measure = () => {
      setRoom(row.clientWidth === 0 || canDockBeside(rowWidthAtRail(row), readCompactGutter(row)));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [panelRef, active]);

  return room;
}

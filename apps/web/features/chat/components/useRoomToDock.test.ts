import { afterEach, describe, expect, it } from 'vitest';
import { MIN_SIDE_PANEL_WIDTH } from '@agiworkforce/unified-chat';
import { SIDEBAR_EXPANDED_WIDTH, SIDEBAR_RAIL_WIDTH } from '@agiworkforce/ui';
import {
  MIN_CHAT_COLUMN_WIDTH,
  canDockBeside,
  dockedPanelStyle,
  maxDockedPanelWidth,
  minChatAreaWidth,
  readCompactGutter,
  rowWidthAtRail,
} from './useRoomToDock';

// --gutter-compact resolves to --space-4 in foundation.css.
const GUTTER = 16;

describe('docking a side panel beside the chat column', () => {
  it('keeps a 400px reading column plus a compact gutter each side', () => {
    expect(MIN_CHAT_COLUMN_WIDTH).toBe(400);
    expect(minChatAreaWidth(GUTTER)).toBe(432);
  });

  it('docks only when the row holds that chat area and the narrowest panel', () => {
    const threshold = minChatAreaWidth(GUTTER) + MIN_SIDE_PANEL_WIDTH;
    expect(threshold).toBe(712);
    expect(canDockBeside(threshold, GUTTER)).toBe(true);
    expect(canDockBeside(threshold - 1, GUTTER)).toBe(false);
  });

  it.each([
    // [viewport, sidebar beside the row, docks, widest panel that keeps the column]
    [700, 0, false, MIN_SIDE_PANEL_WIDTH],
    [768, SIDEBAR_RAIL_WIDTH, true, 284],
    [1024, SIDEBAR_RAIL_WIDTH, true, 540],
    [1024, SIDEBAR_EXPANDED_WIDTH, true, 332],
    [1152, SIDEBAR_EXPANDED_WIDTH, true, 460],
  ])(
    'at %ipx with a %ipx sidebar docks=%s and caps the panel at %ipx',
    (viewport, sidebar, docks, cap) => {
      const row = viewport - sidebar;
      expect(canDockBeside(row, GUTTER)).toBe(docks);
      expect(maxDockedPanelWidth(row, GUTTER)).toBe(cap);
      if (docks) expect(row - Math.min(400, cap) - 2 * GUTTER).toBeGreaterThanOrEqual(400);
    },
  );

  it('caps the docked width in CSS from the gutter token, never under the panel minimum', () => {
    expect(dockedPanelStyle(480)).toEqual({
      width: 480,
      maxWidth: `max(${MIN_SIDE_PANEL_WIDTH}px, calc(100% - ${MIN_CHAT_COLUMN_WIDTH}px - 2 * var(--gutter-compact)))`,
    });
  });
});

describe('measuring the row as it would be with the sidebar at its rail', () => {
  const offsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
  const clientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');

  afterEach(() => {
    if (offsetWidth) Object.defineProperty(HTMLElement.prototype, 'offsetWidth', offsetWidth);
    if (clientWidth) Object.defineProperty(HTMLElement.prototype, 'clientWidth', clientWidth);
    document.body.innerHTML = '';
  });

  function shell(sidebarWidth: number | null, rowWidth: number): HTMLElement {
    const root = document.createElement('div');
    if (sidebarWidth !== null) {
      const nav = document.createElement('nav');
      nav.dataset['width'] = String(sidebarWidth);
      root.append(nav);
    }
    const row = document.createElement('div');
    row.dataset['width'] = String(rowWidth);
    root.append(row);
    document.body.append(root);
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      configurable: true,
      get(this: HTMLElement) {
        return Number(this.dataset['width'] ?? 0);
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get(this: HTMLElement) {
        return Number(this.dataset['width'] ?? 0);
      },
    });
    return row;
  }

  it('gives the same answer with the sidebar expanded, mid-transition or at the rail', () => {
    const viewport = 1024;
    for (const sidebar of [SIDEBAR_EXPANDED_WIDTH, 150, SIDEBAR_RAIL_WIDTH]) {
      expect(rowWidthAtRail(shell(sidebar, viewport - sidebar))).toBe(
        viewport - SIDEBAR_RAIL_WIDTH,
      );
    }
  });

  it('uses the row as it is when no sidebar sits beside it', () => {
    expect(rowWidthAtRail(shell(null, 700))).toBe(700);
  });
});

describe('reading the compact gutter token', () => {
  it('reads the resolved token and treats an unresolved one as no gutter', () => {
    const element = document.createElement('div');
    document.body.append(element);
    expect(readCompactGutter(element)).toBe(0);
    element.style.setProperty('--gutter-compact', '16px');
    expect(readCompactGutter(element)).toBe(16);
    element.remove();
  });
});

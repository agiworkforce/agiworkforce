import { beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { SIDEBAR_EXPANDED_WIDTH } from '@agiworkforce/ui';
import { useUIStore } from '@shared/stores/layout-store';
import { resolveShellLayout } from '@shared/components/layout/app-shell-layout';
import {
  nextPanelSidebarLatch,
  panelCrowdsChat,
  resolveChatSidebarMode,
  usePanelSidebarLatch,
} from '../web-chat-layout';

describe('web chat responsive layout', () => {
  it('opens the list over the page at 820, and in a tablet-sized chat once a panel is open', () => {
    const at = (width: number, panel: boolean) =>
      resolveChatSidebarMode(resolveShellLayout({ width, height: 700 }), panel);
    expect(at(820, false)).toBe('drawer');
    expect(at(960, false)).toBe('persistent');
    expect(at(960, true)).toBe('drawer');
  });

  it('keeps the regular sidebar at 1024 with one secondary panel', () => {
    expect(resolveChatSidebarMode(resolveShellLayout({ width: 1024, height: 768 }), true)).toBe(
      'persistent',
    );
  });
});

function crowds(viewportWidth: number): boolean {
  return panelCrowdsChat({ viewportWidth, sidebarWidth: SIDEBAR_EXPANDED_WIDTH });
}

describe('collapsing the sidebar while a side panel is open', () => {
  it('folds the list only where the chat keeps less than 320 px beside a panel of 360', () => {
    expect(crowds(951)).toBe(true);
    expect(crowds(952)).toBe(false);
    expect(crowds(1280)).toBe(false);
  });

  it('decides once on open and holds while the collapse widens the row', () => {
    const open = { panelOpen: true, sidebarExpanded: true };
    const held = nextPanelSidebarLatch('closed', { ...open, crowds: () => true });
    expect(held).toBe('held');
    // The fold widened the chat; a re-decision would now say "room" and expand again.
    expect(nextPanelSidebarLatch(held, { ...open, crowds: () => false })).toBe('held');
    expect(nextPanelSidebarLatch(held, { ...open, panelOpen: false, crowds: () => false })).toBe(
      'closed',
    );
  });

  it('never re-collapses a sidebar the person expands while the panel stays open', () => {
    const free = nextPanelSidebarLatch('closed', {
      panelOpen: true,
      sidebarExpanded: false,
      crowds: () => true,
    });
    expect(free).toBe('free');
    expect(
      nextPanelSidebarLatch(free, { panelOpen: true, sidebarExpanded: true, crowds: () => true }),
    ).toBe('free');
  });

  it('hands the sidebar back when the person collapses it themself while held', () => {
    expect(
      nextPanelSidebarLatch('held', {
        panelOpen: true,
        sidebarExpanded: false,
        crowds: () => true,
      }),
    ).toBe('free');
  });

  it('does not measure when the sidebar is already collapsed or the panel is closed', () => {
    const measure = () => {
      throw new Error('measured');
    };
    expect(
      nextPanelSidebarLatch('closed', { panelOpen: true, sidebarExpanded: false, crowds: measure }),
    ).toBe('free');
    expect(
      nextPanelSidebarLatch('closed', { panelOpen: false, sidebarExpanded: true, crowds: measure }),
    ).toBe('closed');
  });
});

describe('usePanelSidebarLatch', () => {
  function setViewport(width: number): void {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  }

  // Wired to the real persisted store, as WebChatPage wires it.
  function renderLatch(initialPanelOpen: boolean) {
    return renderHook(
      ({ panelOpen }: { panelOpen: boolean }) =>
        usePanelSidebarLatch({
          panelOpen,
          sidebarCollapsed: useUIStore((state) => state.sidebarCollapsed),
          setSidebarCollapsed: useUIStore((state) => state.setSidebarCollapsed),
          sidebarWidth: useUIStore((state) => state.sidebarWidth),
        }),
      { initialProps: { panelOpen: initialPanelOpen } },
    );
  }

  function persistedCollapsed(): unknown {
    const raw = window.localStorage.getItem('agi-ui-store');
    return raw
      ? (JSON.parse(raw) as { state?: { sidebarCollapsed?: unknown } }).state?.sidebarCollapsed
      : undefined;
  }

  beforeEach(() => {
    act(() => useUIStore.getState().setSidebarCollapsed(false));
  });

  it('folds the list in a narrow window without persisting it, and restores the list on close', () => {
    setViewport(940);
    const { result, rerender } = renderLatch(false);
    expect(result.current.shownCollapsed).toBe(false);

    rerender({ panelOpen: true });
    expect(result.current.shownCollapsed).toBe(true);
    expect(useUIStore.getState().sidebarCollapsed).toBe(false);
    expect(persistedCollapsed()).toBe(false);

    rerender({ panelOpen: false });
    expect(result.current.shownCollapsed).toBe(false);
    expect(useUIStore.getState().sidebarCollapsed).toBe(false);
  });

  it('goes by the width the person dragged the list to', () => {
    setViewport(1000);
    act(() => useUIStore.getState().setSidebarWidth(272));
    expect(renderLatch(true).result.current.shownCollapsed).toBe(false);
    act(() => useUIStore.getState().setSidebarWidth(400));
    expect(renderLatch(true).result.current.shownCollapsed).toBe(true);
    act(() => useUIStore.getState().reset());
  });

  it('hands the sidebar back on the toggle instead of persisting a collapse', () => {
    setViewport(940);
    const { result } = renderLatch(true);
    expect(result.current.shownCollapsed).toBe(true);

    act(() => result.current.toggleSidebar());
    expect(result.current.shownCollapsed).toBe(false);
    expect(useUIStore.getState().sidebarCollapsed).toBe(false);
    expect(persistedCollapsed()).toBe(false);

    // Released, the toggle is the person's own again and persists as it always did.
    act(() => result.current.toggleSidebar());
    expect(result.current.shownCollapsed).toBe(true);
    expect(useUIStore.getState().sidebarCollapsed).toBe(true);
    expect(persistedCollapsed()).toBe(true);
  });

  it('re-decides on the next open after a release', () => {
    setViewport(940);
    const { result, rerender } = renderLatch(true);
    act(() => result.current.toggleSidebar());
    rerender({ panelOpen: false });
    rerender({ panelOpen: true });
    expect(result.current.shownCollapsed).toBe(true);
  });

  it('leaves the sidebar alone when the window holds both', () => {
    setViewport(1280);
    const { result } = renderLatch(true);
    expect(result.current.shownCollapsed).toBe(false);
  });
});

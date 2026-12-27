import { beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { SIDEBAR_EXPANDED_WIDTH } from '@agiworkforce/ui';
import { useUIStore } from '@shared/stores/layout-store';
import {
  resolveShellLayout,
  SHELL_TABLET_MIN_WIDTH,
} from '@shared/components/layout/app-shell-layout';
import {
  CLOSED_SECONDARY_PANELS,
  isDockingSidePanel,
  nextPanelSidebarLatch,
  panelCrowdsChat,
  resolveChatSidebarMode,
  resolveSecondaryPanel,
  usePanelSidebarLatch,
} from '../web-chat-layout';

describe('web chat responsive layout', () => {
  it('uses the rail at 820 portrait and whenever a tablet-sized chat opens a panel', () => {
    expect(resolveChatSidebarMode(resolveShellLayout({ width: 820, height: 1180 }), false)).toBe(
      'rail',
    );
    expect(resolveChatSidebarMode(resolveShellLayout({ width: 820, height: 640 }), true)).toBe(
      'rail',
    );
  });

  it('keeps the regular sidebar at 1024 with one secondary panel', () => {
    expect(resolveChatSidebarMode(resolveShellLayout({ width: 1024, height: 768 }), true)).toBe(
      'persistent',
    );
  });

  it('has one owner for the compact-to-tablet boundary at exactly 768px', () => {
    expect(
      resolveChatSidebarMode(
        resolveShellLayout({ width: SHELL_TABLET_MIN_WIDTH - 1, height: 1024 }),
        false,
      ),
    ).toBe('drawer');
    expect(
      resolveChatSidebarMode(
        resolveShellLayout({ width: SHELL_TABLET_MIN_WIDTH, height: 1024 }),
        false,
      ),
    ).toBe('rail');
  });

  it('moves the right slot to the newly opened research or artifacts panel', () => {
    expect(
      resolveSecondaryPanel(
        'artifacts',
        { ...CLOSED_SECONDARY_PANELS, artifacts: true },
        { ...CLOSED_SECONDARY_PANELS, artifacts: true, research: true },
      ),
    ).toBe('research');
    expect(
      resolveSecondaryPanel(
        'research',
        { ...CLOSED_SECONDARY_PANELS, research: true },
        { ...CLOSED_SECONDARY_PANELS, research: true, artifacts: true },
      ),
    ).toBe('artifacts');
  });

  it('shows the council panel when it opens and keeps it until another one does', () => {
    const council = { ...CLOSED_SECONDARY_PANELS, council: true };
    expect(resolveSecondaryPanel('research', CLOSED_SECONDARY_PANELS, council)).toBe('council');
    expect(resolveSecondaryPanel('council', council, { ...council, work: true })).toBe('council');
    expect(resolveSecondaryPanel('council', council, { ...council, research: true })).toBe(
      'research',
    );
    expect(resolveSecondaryPanel('council', council, CLOSED_SECONDARY_PANELS)).toBeNull();
  });

  it('does not let an automatic work-dock open replace the panel being read', () => {
    expect(
      resolveSecondaryPanel(
        'artifacts',
        { ...CLOSED_SECONDARY_PANELS, artifacts: true },
        { ...CLOSED_SECONDARY_PANELS, work: true, artifacts: true },
      ),
    ).toBe('artifacts');
  });
});

// --gutter-compact resolves to --space-4 in foundation.css; the default side panel is 400px.
const GUTTER = 16;
const PANEL = 400;

function crowds(viewportWidth: number): boolean {
  return panelCrowdsChat({
    viewportWidth,
    sidebarWidth: SIDEBAR_EXPANDED_WIDTH,
    panelWidth: PANEL,
    gutter: GUTTER,
  });
}

describe('collapsing the sidebar while a side panel is open', () => {
  it('collapses at 1024 and leaves 1152 and 1280 expanded', () => {
    expect(crowds(1024)).toBe(true);
    expect(crowds(1152)).toBe(false);
    expect(crowds(1280)).toBe(false);
  });

  it('applies to the artifacts, research and council panels only', () => {
    expect(isDockingSidePanel('artifacts')).toBe(true);
    expect(isDockingSidePanel('research')).toBe(true);
    expect(isDockingSidePanel('council')).toBe(true);
    expect(isDockingSidePanel('work')).toBe(false);
    expect(isDockingSidePanel(null)).toBe(false);
  });

  it('decides once on open and holds while the collapse widens the row', () => {
    const open = { panelOpen: true, sidebarExpanded: true };
    const held = nextPanelSidebarLatch('closed', { ...open, crowds: () => true });
    expect(held).toBe('held');
    // The rail widened the chat; a re-decision would now say "room" and expand again.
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
          panelWidth: PANEL,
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

  it('shows the rail at 1024 without persisting it, and restores the list on close', () => {
    setViewport(1024);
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
    setViewport(1024 + 120);
    act(() => useUIStore.getState().setSidebarWidth(272));
    expect(renderLatch(true).result.current.shownCollapsed).toBe(false);
    act(() => useUIStore.getState().setSidebarWidth(400));
    expect(renderLatch(true).result.current.shownCollapsed).toBe(true);
    act(() => useUIStore.getState().reset());
  });

  it('hands the sidebar back on the toggle instead of persisting a collapse', () => {
    setViewport(1024);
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
    setViewport(1024);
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

'use client';

import { useLayoutEffect, useState, useSyncExternalStore } from 'react';

export const SHELL_TABLET_MIN_WIDTH = 768;
export const SHELL_REGULAR_MIN_WIDTH = 1024;
/** Narrower than this the list opens over the page instead of beside it. */
export const SHELL_LIST_MIN_WIDTH = 900;
/** The `short`, `cramped` and `roomy` variants in @agiworkforce/design-tokens use the same three numbers. */
export const SHELL_SHORT_MAX_HEIGHT = 500;

export type ShellLayoutTier = 'compact' | 'tablet' | 'regular';
export type ShellOrientation = 'portrait' | 'landscape';
/** drawer: the list opens as a sheet over the page. persistent: it stands beside it. */
export type ShellSidebarMode = 'drawer' | 'persistent';

export interface ShellViewport {
  width: number;
  height: number;
}

export interface ShellLayout {
  tier: ShellLayoutTier;
  orientation: ShellOrientation;
  sidebarMode: ShellSidebarMode;
}

export function resolveShellLayout({ width, height }: ShellViewport): ShellLayout {
  const orientation: ShellOrientation = width >= height ? 'landscape' : 'portrait';
  // A phone on its side is wide enough for the tablet tier but leaves too
  // little height for a persistent sidebar and a transcript.
  if (
    width < SHELL_TABLET_MIN_WIDTH ||
    (width < SHELL_REGULAR_MIN_WIDTH && height <= SHELL_SHORT_MAX_HEIGHT)
  ) {
    return { tier: 'compact', orientation, sidebarMode: 'drawer' };
  }
  if (width >= SHELL_REGULAR_MIN_WIDTH) {
    return { tier: 'regular', orientation, sidebarMode: 'persistent' };
  }
  return {
    tier: 'tablet',
    orientation,
    sidebarMode: width >= SHELL_LIST_MIN_WIDTH ? 'persistent' : 'drawer',
  };
}

export interface PageLayout extends ShellLayout {
  /**
   * The page as the server sent it: nobody has measured the window yet. Such a page holds the list in
   * both its forms (`ServedListRow`), and the style sheet shows the one that fits.
   */
  served: boolean;
}

const SERVED_LAYOUT: PageLayout = {
  ...resolveShellLayout({ width: SHELL_REGULAR_MIN_WIDTH, height: SHELL_TABLET_MIN_WIDTH }),
  served: true,
};

const measuredLayout = (): PageLayout => ({
  ...resolveShellLayout({ width: window.innerWidth, height: window.innerHeight }),
  served: false,
});

const never = () => () => undefined;

export function useShellLayout(): PageLayout {
  const arrivesFromServer = useSyncExternalStore(
    never,
    () => false,
    () => true,
  );
  const [layout, setLayout] = useState<PageLayout>(() =>
    arrivesFromServer ? SERVED_LAYOUT : measuredLayout(),
  );

  useLayoutEffect(() => {
    const update = () => {
      const next = measuredLayout();
      setLayout((current) =>
        !current.served &&
        current.tier === next.tier &&
        current.orientation === next.orientation &&
        current.sidebarMode === next.sidebarMode
          ? current
          : next,
      );
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return layout;
}

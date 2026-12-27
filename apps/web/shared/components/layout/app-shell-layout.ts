'use client';

import { useLayoutEffect, useState } from 'react';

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

// Matches the pre-mount assumption the shell has always made: a desktop window
// until the browser says otherwise, so a wide first paint never flashes a
// mobile header.
const SERVER_LAYOUT = resolveShellLayout({
  width: SHELL_REGULAR_MIN_WIDTH,
  height: SHELL_TABLET_MIN_WIDTH,
});

export function useShellLayout(): ShellLayout {
  const [layout, setLayout] = useState<ShellLayout>(SERVER_LAYOUT);

  useLayoutEffect(() => {
    const update = () => {
      const next = resolveShellLayout({ width: window.innerWidth, height: window.innerHeight });
      setLayout((current) =>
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

import { useWindowDimensions } from 'react-native';
import { useSettingsStore } from '@/stores/settingsStore';

import {
  MAX_GRID_CONTENT_WIDTH,
  OVERLAY_DRAWER_MAX_WIDTH,
  PERSISTENT_DRAWER_WIDTH,
} from './responsiveLayoutConstants';

export { MAX_GRID_CONTENT_WIDTH, OVERLAY_DRAWER_MAX_WIDTH, PERSISTENT_DRAWER_WIDTH };

const PERSISTENT_DRAWER_MIN_CONTENT_WIDTH = 720;
const THREE_COLUMN_MIN_CONTENT_WIDTH = 700;
const TWO_COLUMN_MIN_CONTENT_WIDTH = 360;
const OVERLAY_DRAWER_VIEWPORT_FRACTION = 0.88;

export interface ResponsiveLayoutOptions {
  sidebarCollapsed?: boolean;
}

export interface ResponsiveLayout {
  viewportWidth: number;
  contentWidth: number;
  drawerWidth: number;
  /** The window is wide enough to pin the sidebar beside the content. */
  fitsPersistentDrawer: boolean;
  /** The sidebar is pinned: the window fits it and the user has not hidden it. */
  usesPersistentDrawer: boolean;
  gridColumns: 1 | 2 | 3;
}

// The user's choice and the window's width are separate inputs: a resize
// changes only what fits, so narrowing and widening again brings back whatever
// the user last chose, and nothing here ever writes the preference.
export function getResponsiveLayout(
  viewportWidth: number,
  { sidebarCollapsed = false }: ResponsiveLayoutOptions = {},
): ResponsiveLayout {
  const safeViewportWidth = Math.max(0, viewportWidth);
  const fitsPersistentDrawer =
    safeViewportWidth >= PERSISTENT_DRAWER_WIDTH + PERSISTENT_DRAWER_MIN_CONTENT_WIDTH;
  const usesPersistentDrawer = fitsPersistentDrawer && !sidebarCollapsed;
  // Hiding the sidebar on a wide window changes only the drawer type: the
  // drawer container is animated on the UI thread, and a width change
  // re-commits it in the same frame (see app/(app)/_layout.tsx).
  const drawerWidth = fitsPersistentDrawer
    ? PERSISTENT_DRAWER_WIDTH
    : Math.min(
        OVERLAY_DRAWER_MAX_WIDTH,
        Math.round(safeViewportWidth * OVERLAY_DRAWER_VIEWPORT_FRACTION),
      );
  const contentWidth = Math.max(
    0,
    safeViewportWidth - (usesPersistentDrawer ? PERSISTENT_DRAWER_WIDTH : 0),
  );
  const gridColumns =
    contentWidth >= THREE_COLUMN_MIN_CONTENT_WIDTH
      ? 3
      : contentWidth >= TWO_COLUMN_MIN_CONTENT_WIDTH
        ? 2
        : 1;

  return {
    viewportWidth: safeViewportWidth,
    contentWidth,
    drawerWidth,
    fitsPersistentDrawer,
    usesPersistentDrawer,
    gridColumns,
  };
}

export function useSidebarCollapsed(): boolean {
  return useSettingsStore((s) => s.sidebarCollapsed === true);
}

export function useResponsiveLayout(): ResponsiveLayout {
  const { width } = useWindowDimensions();
  const sidebarCollapsed = useSidebarCollapsed();
  return getResponsiveLayout(width, { sidebarCollapsed });
}

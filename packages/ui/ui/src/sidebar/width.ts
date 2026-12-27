/** The persistent sidebar's widths: as it opens, how far it can be dragged, and folded to its rail. */
export const SIDEBAR_EXPANDED_WIDTH = 272;
export const SIDEBAR_MIN_WIDTH = 208;
export const SIDEBAR_MAX_WIDTH = 400;
export const SIDEBAR_RAIL_WIDTH = 52;

export function clampSidebarWidth(width: number): number {
  return Math.round(Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, width)));
}

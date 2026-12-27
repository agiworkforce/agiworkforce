/** The list's widths: as it opens, and how far it can be dragged. A desktop window needs room for back and forward too. */
export const SIDEBAR_EXPANDED_WIDTH = 272;
export const SIDEBAR_MIN_WIDTH = 208;
export const SIDEBAR_WINDOW_MIN_WIDTH = 256;
export const SIDEBAR_MAX_WIDTH = 400;

export function clampSidebarWidth(width: number, narrowest: number = SIDEBAR_MIN_WIDTH): number {
  return Math.round(Math.min(SIDEBAR_MAX_WIDTH, Math.max(narrowest, width)));
}

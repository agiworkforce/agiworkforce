const MENU_EDGE_GAP = 12;

/**
 * The shell's title strip is a drag region, so a popover reaching into it is
 * untouchable. The height is read from its token rather than repeated here.
 */
export function menuCollisionPadding(): {
  top: number;
  bottom: number;
  left: number;
  right: number;
} {
  const strip =
    typeof window === 'undefined'
      ? ''
      : getComputedStyle(document.documentElement).getPropertyValue('--chat-window-title-strip');
  const top = Number.parseFloat(strip);
  return {
    top: Number.isFinite(top) && top > 0 ? top + MENU_EDGE_GAP : MENU_EDGE_GAP,
    bottom: MENU_EDGE_GAP,
    left: MENU_EDGE_GAP,
    right: MENU_EDGE_GAP,
  };
}

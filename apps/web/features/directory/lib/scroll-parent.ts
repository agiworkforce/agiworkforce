function scrolls(element: HTMLElement): boolean {
  const { overflowY } = window.getComputedStyle(element);
  return overflowY === 'auto' || overflowY === 'scroll';
}

/** The nearest ancestor that scrolls, which is the settings pane's own column. */
export function scrollParentOf(element: HTMLElement | null): HTMLElement | null {
  for (let node = element?.parentElement ?? null; node; node = node.parentElement) {
    if (scrolls(node)) return node;
  }
  return null;
}

/**
 * A view that replaces another inside one scrolling column keeps the column's
 * offset, so a directory opened from the bottom of a long list would open past
 * its own title.
 */
export function scrollToTop(element: HTMLElement | null): void {
  const parent = scrollParentOf(element);
  if (parent) parent.scrollTop = 0;
}

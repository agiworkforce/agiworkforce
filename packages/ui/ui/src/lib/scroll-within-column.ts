/** The nearest ancestor a person can scroll up and down. */
export function scrollColumnOf(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = window.getComputedStyle(node);
    if (overflowY === 'auto' || overflowY === 'scroll') return node;
  }
  return null;
}

/**
 * Scrolls only the column the element is in. `scrollIntoView` moves every
 * ancestor, a dialog with hidden overflow included, and nobody can scroll that
 * one back: its title and close button stay out of view.
 */
export function scrollWithinColumn(
  element: HTMLElement,
  block: 'start' | 'center',
  behavior?: ScrollBehavior,
): void {
  let column = scrollColumnOf(element);
  // A box that scrolls sideways reports `overflow-y: auto` too.
  while (column && column.scrollHeight <= column.clientHeight) column = scrollColumnOf(column);
  if (!column) return;
  const box = element.getBoundingClientRect();
  const view = column.getBoundingClientRect();
  const margin = Number.parseFloat(window.getComputedStyle(element).scrollMarginTop) || 0;
  const offset =
    block === 'start'
      ? box.top - view.top - margin
      : box.top - view.top - (view.height - box.height) / 2;
  if (behavior) column.scrollTo({ top: column.scrollTop + offset, behavior });
  else column.scrollTop += offset;
}

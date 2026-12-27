import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { wasLastInputKey } from '@agiworkforce/ui';

export const PROJECT_CARD_ATTRIBUTE = 'data-project-card';

interface LeavingCard {
  id: string;
  /** The cards that may take the focus: those after it in order, then those before it, nearest first. */
  neighbours: string[];
}

function cardControl(list: HTMLElement | null, id: string): HTMLElement | null {
  const card = [...(list?.querySelectorAll<HTMLElement>(`[${PROJECT_CARD_ATTRIBUTE}]`) ?? [])].find(
    (element) => element.getAttribute(PROJECT_CARD_ATTRIBUTE) === id,
  );
  return (
    card?.querySelector<HTMLElement>('[aria-haspopup="menu"]') ??
    card?.querySelector<HTMLElement>('a, button') ??
    null
  );
}

/**
 * A card that is archived or deleted takes the button that had the focus with it, which left the
 * keyboard at the top of the page. The next card takes the focus, or `fallback` when none is left.
 */
export function useProjectCardFocus(
  projects: readonly { id: string }[],
  listRef: RefObject<HTMLElement | null>,
  fallback: () => HTMLElement | null,
): (leavingId: string) => void {
  const leavingRef = useRef<LeavingCard | null>(null);
  const fallbackRef = useRef(fallback);
  fallbackRef.current = fallback;

  useEffect(() => {
    const leaving = leavingRef.current;
    if (!leaving || projects.some(({ id }) => id === leaving.id)) return;
    leavingRef.current = null;
    const active = document.activeElement;
    if ((active && active !== document.body) || !wasLastInputKey()) return;
    const next = leaving.neighbours.find((id) => projects.some((project) => project.id === id));
    (
      (next === undefined ? null : cardControl(listRef.current, next)) ?? fallbackRef.current()
    )?.focus();
  }, [listRef, projects]);

  return useCallback(
    (leavingId: string) => {
      const ids = projects.map(({ id }) => id);
      const index = ids.indexOf(leavingId);
      if (index === -1) return;
      leavingRef.current = {
        id: leavingId,
        neighbours: [...ids.slice(index + 1), ...ids.slice(0, index).reverse()],
      };
    },
    [projects],
  );
}

export type SidebarSectionId = 'pinned' | 'projects' | 'recents';

export const DEFAULT_SECTION_ORDER: readonly SidebarSectionId[] = ['pinned', 'projects', 'recents'];

/** The person's order, with a section it does not name kept in its usual place at the end. */
export function sectionOrderFrom(saved: readonly string[] | undefined): SidebarSectionId[] {
  const known = DEFAULT_SECTION_ORDER.filter((id) => saved?.includes(id)).sort(
    (a, b) => (saved ?? []).indexOf(a) - (saved ?? []).indexOf(b),
  );
  return [...known, ...DEFAULT_SECTION_ORDER.filter((id) => !known.includes(id))];
}

export function moveSection(
  order: readonly SidebarSectionId[],
  moved: SidebarSectionId,
  beside: SidebarSectionId,
  side: 'before' | 'after',
): SidebarSectionId[] {
  if (moved === beside) return [...order];
  const rest = order.filter((id) => id !== moved);
  const at = rest.indexOf(beside) + (side === 'after' ? 1 : 0);
  return [...rest.slice(0, at), moved, ...rest.slice(at)];
}

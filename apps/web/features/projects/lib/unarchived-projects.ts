interface ListedProject {
  id: string;
  isArchived?: boolean;
  updatedAt?: string;
}

/**
 * The projects a sidebar or a picker offers, the one changed last first, which is the order the
 * account lists them in. A project made or changed here is in its place without a reload.
 * `inUseId` keeps the archived project a chat is already in, so its picker does not read as if the
 * chat had none.
 */
export function unarchivedProjects<T extends ListedProject>(
  projects: readonly T[],
  inUseId: string | null = null,
): T[] {
  return projects
    .filter((project) => !project.isArchived || project.id === inUseId)
    .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
}

interface ArchivableProject {
  id: string;
  isArchived?: boolean;
}

/**
 * The projects a sidebar or a picker offers. `inUseId` keeps the archived project a chat is already
 * in, so its picker does not read as if the chat had none.
 */
export function unarchivedProjects<T extends ArchivableProject>(
  projects: readonly T[],
  inUseId: string | null = null,
): T[] {
  return projects.filter((project) => !project.isArchived || project.id === inUseId);
}

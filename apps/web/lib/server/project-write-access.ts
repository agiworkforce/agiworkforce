import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { READABLE_PROJECT_SCOPE_SQL } from '@/lib/server/project-read-access';
import type { WorkspaceScope } from '@/lib/server/workspace-scope';
import {
  resolveProjectWriteAccess,
  type ProjectWriteAccess,
} from '@/lib/services/org-sharing-service';

export const ARCHIVED_PROJECT_SOURCES_MESSAGE =
  'This project is archived. Unarchive it to add sources.';

export interface WritableProject {
  id: string;
  /** The row's own user: retrieval documents and owner-only actions belong to them. */
  ownerUserId: string;
  isArchived: boolean;
  access: ProjectWriteAccess;
}

/**
 * The project a caller may change the sources of: its owner, or a member holding
 * an explicit editor grant (0217). A viewer, a non-member and a deleted project
 * all read as absent, so a route answers them with the same 404 and a project's
 * existence never leaks past the people who can already read it.
 */
export async function selectWritableProject(
  db: DatabaseAdapter,
  scope: WorkspaceScope,
  projectId: string,
): Promise<WritableProject | null> {
  const access = await resolveProjectWriteAccess(db, {
    projectId,
    userId: scope.userId,
    organizationId: scope.organizationId,
  });
  if (!access) return null;
  const [project] = await db.query<{ id: string; user_id: string; is_archived: boolean | null }>(
    `select p.id, p.user_id, p.is_archived
       from user_projects p
      where ${READABLE_PROJECT_SCOPE_SQL}
      limit 1`,
    [projectId, scope.userId, scope.organizationId],
  );
  if (!project) return null;
  return {
    id: project.id,
    ownerUserId: project.user_id,
    isArchived: project.is_archived === true,
    access,
  };
}

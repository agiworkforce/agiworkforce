import 'server-only';

import { getNeonDb } from '@/lib/server/neon-db';
import { projectContentHoldPredicate } from '@/lib/services/legal-hold-gate';
import type { WritableProject } from '@/lib/server/project-write-access';

/**
 * Whether an active legal hold preserves a project's content, asked for an
 * editor of a shared project. On the editor's own connection the question
 * cannot be asked: `app_project_content_held` (0419) answers only the project's
 * owner and refuses everyone else with 42501, and `legal_hold_preserves` (0416)
 * answers "held" to a member who cannot see the owner's row. The service
 * connection asks the same function about the same project, so a hold binds an
 * editor exactly as it binds the owner.
 *
 * `project` must come from `selectWritableProject`, so this never answers for a
 * project the caller cannot already change. Call it on a transaction that has
 * taken `serializeDestructionWithHolds`, before the statement that destroys:
 * no hold can then be placed between this answer and that statement.
 */
export async function sharedProjectContentHeld(
  project: Pick<WritableProject, 'id' | 'access'>,
  resourceType: 'project' | 'project_file',
): Promise<boolean> {
  if (project.access !== 'editor') {
    throw new Error('Only a proved editor asks the project hold on the service connection');
  }
  const held = projectContentHoldPredicate(resourceType, {
    project: '$1::uuid',
    nextParamIndex: 2,
  });
  const [row] = await getNeonDb().query<{ held: boolean }>(`select ${held.sql} as held`, [
    project.id,
    ...held.params,
  ]);
  if (typeof row?.held !== 'boolean') {
    throw new Error('Project legal hold state is unavailable');
  }
  return row.held;
}

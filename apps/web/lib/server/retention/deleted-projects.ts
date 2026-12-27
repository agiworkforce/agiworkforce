import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { resourceDeletionPolicy } from '@/lib/resources/deletion-policies';
import { DELETED_PROJECT_NAME } from '@/lib/server/project-deletion';
import { recordDeletedContentPurge } from '@/lib/server/retention/deleted-project-files';
import { countHeldRows, legalHoldExclusion } from '@/lib/services/legal-hold-gate';
import { serializeDestructionWithHolds } from '@/lib/services/legal-hold-placement';

const TABLE = 'user_projects';
const MAX_ROWS_PER_RUN = 500;
const BATCH_SIZE = 50;

export interface DeletedProjectsPurge {
  candidates: number;
  projectsCleared: number;
  heldFromPurge: number;
}

/**
 * Clearing a row moves its sync version, so a cleared one taken again would be
 * sent to every device on every run.
 */
const HOLDS_CUSTOMER_TEXT = `(
          project.name <> '${DELETED_PROJECT_NAME}'
          or project.description is not null
          or project.instructions is not null
          or project.metadata is not null
          or project.icon_emoji is not null
          or project.chat_defaults <> '{}'::jsonb
        )`;

async function clearBatch(
  db: DatabaseAdapter,
  organizationId: string | null,
  ids: readonly string[],
  window: string,
): Promise<number> {
  return db.transaction(async (tx) => {
    await serializeDestructionWithHolds(tx, organizationId);
    const exclusion = legalHoldExclusion('project', { alias: 'project', nextParamIndex: 4 });
    const cleared = await tx.query<{ id: string }>(
      `update public.user_projects project
          set name = '${DELETED_PROJECT_NAME}', description = null, instructions = null,
              metadata = null, icon_emoji = null, chat_defaults = '{}'::jsonb
        where project.id = any($1::uuid[])
          and project.organization_id is not distinct from $2::uuid
          and project.deleted_at is not null
          and project.deleted_at < now() - $3::interval
          and ${HOLDS_CUSTOMER_TEXT}
          and ${exclusion.sql}
        returning project.id`,
      [ids, organizationId, window, ...exclusion.params],
    );
    return cleared.length;
  });
}

/**
 * A deleted project keeps its row, because phones and the terminal learn of the
 * deletion only from the row the sync returns. What the customer wrote in it
 * goes once the recovery window ends and no legal hold covers it. The memories
 * of the project went when it was deleted, in the database.
 */
export async function clearDeletedProjects(db: DatabaseAdapter): Promise<DeletedProjectsPurge> {
  const policy = resourceDeletionPolicy(TABLE);
  if (policy === null) throw new Error(`${TABLE} has no resource deletion policy`);
  const window = `${policy.recoveryWindowDays} days`;

  const heldFromPurge = await countHeldRows(db, 'project', {
    table: TABLE,
    alias: 'project',
    where: `project.deleted_at is not null
        and project.deleted_at < now() - $1::interval
        and ${HOLDS_CUSTOMER_TEXT}`,
    params: [window],
  });
  const exclusion = legalHoldExclusion('project', { alias: 'project', nextParamIndex: 2 });
  const candidates = await db.query<{ id: string; organization_id: string | null }>(
    `select project.id, project.organization_id
       from public.user_projects project
      where project.deleted_at is not null
        and project.deleted_at < now() - $1::interval
        and ${HOLDS_CUSTOMER_TEXT}
        and ${exclusion.sql}
      order by project.deleted_at asc
      limit ${MAX_ROWS_PER_RUN}`,
    [window, ...exclusion.params],
  );

  const byWorkspace = new Map<string | null, string[]>();
  for (const { id, organization_id: organizationId } of candidates) {
    byWorkspace.set(organizationId, [...(byWorkspace.get(organizationId) ?? []), id]);
  }
  let projectsCleared = 0;
  for (const [organizationId, ids] of byWorkspace) {
    let cleared = 0;
    for (let offset = 0; offset < ids.length; offset += BATCH_SIZE) {
      cleared += await clearBatch(
        db,
        organizationId,
        ids.slice(offset, offset + BATCH_SIZE),
        window,
      );
    }
    projectsCleared += cleared;
    await recordDeletedContentPurge({
      organizationId,
      resourceType: 'project',
      table: TABLE,
      rowsPurged: cleared,
      objectsDeleted: 0,
    });
  }
  return { candidates: candidates.length, projectsCleared, heldFromPurge };
}

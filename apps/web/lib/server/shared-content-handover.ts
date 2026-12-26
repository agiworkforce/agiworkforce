import 'server-only';

import { createHash } from 'node:crypto';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { MAX_PLAN_ATTACHMENT_BYTES } from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import {
  getProjectKnowledgeObject,
  isProjectKnowledgeObjectStorageConfigured,
  sealProjectKnowledgeObject,
  sealedProjectKnowledgeKey,
} from '@/lib/server/project-knowledge-object-storage';

/**
 * A project or agent shared with a workspace is what the team works in, so it
 * outlives the account that made it: before that account's rows are erased, each
 * one moves to an owner of the workspace, else an administrator, else the member
 * who joined first. With nobody else active in the workspace there is no team to
 * keep it for, and it is erased with the account.
 */
const SUCCESSOR_SQL = (organization: string): string => `(
        select member.user_id
          from public.organization_members member
         where member.organization_id = ${organization}
           and member.user_id <> $1
           and member.status = 'active'
         order by (member.role = 'owner') desc, (member.role = 'admin') desc,
                  member.joined_at, member.user_id
         limit 1
      )`;

interface HandoverCandidate {
  id: string;
  successor: string | null;
}

async function handOverEach(
  candidates: readonly HandoverCandidate[],
  kind: string,
  move: (id: string, successor: string) => Promise<boolean>,
): Promise<boolean> {
  let complete = true;
  for (const { id, successor } of candidates) {
    if (successor === null) continue;
    try {
      if (await move(id, successor)) continue;
      logger.error({ kind, id }, 'Shared content was not handed over');
    } catch (error) {
      logger.error({ kind, id, error }, 'Shared content could not be handed over');
    }
    complete = false;
  }
  return complete;
}

/**
 * A copy of a project uses the same stored files as the original, and a stored
 * file has one owner. Once the other project has gone to another workspace with
 * the file, this project gets a file of its own. The key comes from the source,
 * so another try writes the same file again. Returns the new key of each source.
 */
async function copySourcesOwnedElsewhere(
  db: Pick<DatabaseAdapter, 'query'>,
  projectId: string,
  successor: string,
): Promise<Record<string, string>> {
  const sources = await db.query<{ id: string; storage_uri: string; mime_type: string | null }>(
    `select file.id, file.storage_uri, file.mime_type
       from public.project_knowledge_files file
       join public.user_projects project on project.id = file.project_id
       join public.organization_shared_projects share on share.project_id = project.id
       join public.project_knowledge_objects object on object.object_key = file.storage_uri
      where project.id = $1
        and project.deleted_at is null
        and file.deleted_at is null
        and (object.user_id, object.organization_id)
              is distinct from (project.user_id, project.organization_id)
        and (object.user_id, object.organization_id)
              is distinct from ($2::text, share.organization_id)`,
    [projectId, successor],
  );
  if (sources.length > 0 && !isProjectKnowledgeObjectStorageConfigured()) {
    throw new Error('Project file storage is not configured.');
  }
  const copies: Record<string, string> = {};
  for (const { id, storage_uri: sourceKey, mime_type: mimeType } of sources) {
    const digest = createHash('sha256').update(sourceKey).digest('hex').slice(0, 16);
    const key = `knowledge-files/projects/${projectId}/${id}-${digest}`;
    const object = await getProjectKnowledgeObject(sourceKey, MAX_PLAN_ATTACHMENT_BYTES);
    if (object === null) {
      // Lost before this ran: the source stays as unreadable as it was, and holds nothing up.
      logger.warn({ projectId, fileId: id }, 'A shared project source has no stored file to copy');
      copies[id] = sealedProjectKnowledgeKey(key)!;
      continue;
    }
    const copy = await sealProjectKnowledgeObject({
      key,
      etag: createHash('sha256').update(object.data).digest('hex'),
      bytes: object.data,
      contentType: object.contentType ?? mimeType ?? 'application/octet-stream',
    });
    if (copy === null) throw new Error('A shared project source could not be copied.');
    copies[id] = copy.key;
  }
  return copies;
}

/** Returns false when a shared project is still this person's, so it must not be erased. */
export async function handOverSharedProjects(
  db: Pick<DatabaseAdapter, 'query'>,
  userId: string,
): Promise<boolean> {
  try {
    const projects = await db.query<HandoverCandidate>(
      `select project.id, ${SUCCESSOR_SQL('share.organization_id')} as successor
         from public.user_projects project
         join public.organization_shared_projects share on share.project_id = project.id
        where project.user_id = $1
          and project.deleted_at is null`,
      [userId],
    );
    return await handOverEach(projects, 'project', async (id, successor) => {
      const copies = await copySourcesOwnedElsewhere(db, id, successor);
      const [moved] = await db.query<{ handed_over: boolean }>(
        `select public.hand_over_shared_project($1::uuid, $2, $3::jsonb) as handed_over`,
        [id, successor, JSON.stringify(copies)],
      );
      return moved?.handed_over === true;
    });
  } catch (error) {
    logger.error({ userId, error }, 'Shared projects could not be read for handover');
    return false;
  }
}

/**
 * Returns false when a shared agent is still this person's, so it must not be
 * erased. A workspace named here limits the handover to its agents, for a member
 * who leaves it and keeps their account.
 */
export async function handOverSharedAgents(
  db: Pick<DatabaseAdapter, 'query' | 'transaction'>,
  userId: string,
  organizationId: string | null = null,
): Promise<boolean> {
  try {
    const agents = await db.query<HandoverCandidate>(
      `select agent.id, ${SUCCESSOR_SQL('agent.organization_id')} as successor
         from public.user_agents agent
        where agent.user_id = $1
          and agent.organization_id is not null
          and agent.visibility <> 'private'
          and ($2::uuid is null or agent.organization_id = $2::uuid)`,
      [userId, organizationId],
    );
    return await handOverEach(agents, 'agent', (id, successor) =>
      db.transaction(async (tx) => {
        const [moved] = await tx.query<{ id: string }>(
          `update public.user_agents
              set user_id = $2, created_by = nullif(created_by, $3)
            where id = $1 and user_id = $3
          returning id`,
          [id, successor, userId],
        );
        if (!moved) return false;
        await tx.execute(
          `update public.user_agent_files set user_id = $2 where agent_id = $1 and user_id = $3`,
          [id, successor, userId],
        );
        await tx.execute(
          `delete from public.user_agent_access where agent_id = $1 and user_id = $2`,
          [id, successor],
        );
        return true;
      }),
    );
  } catch (error) {
    logger.error({ userId, error }, 'Shared agents could not be read for handover');
    return false;
  }
}

/** The same handover for many members who left one workspace together. */
export async function handOverSharedAgentsOfMembers(
  db: Pick<DatabaseAdapter, 'query' | 'transaction'>,
  userIds: readonly string[],
  organizationId: string,
): Promise<boolean> {
  try {
    const builders = await db.query<{ user_id: string }>(
      `select distinct agent.user_id
         from public.user_agents agent
        where agent.organization_id = $1::uuid
          and agent.visibility <> 'private'
          and agent.user_id = any($2::text[])`,
      [organizationId, [...userIds]],
    );
    let complete = true;
    for (const { user_id: userId } of builders) {
      if (!(await handOverSharedAgents(db, userId, organizationId))) complete = false;
    }
    return complete;
  } catch (error) {
    logger.error({ organizationId, error }, 'Shared agents could not be read for handover');
    return false;
  }
}

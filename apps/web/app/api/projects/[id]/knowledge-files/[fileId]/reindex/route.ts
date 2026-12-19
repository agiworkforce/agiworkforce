import { NextRequest, NextResponse } from 'next/server';
import type { ManagedCloudProjectKnowledgeReindexResponse } from '@agiworkforce/cloud-contracts';

import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { selectWritableProject } from '@/lib/server/project-write-access';
import {
  readProjectKnowledgeIndexStates,
  requestProjectKnowledgeReindex,
} from '@/lib/services/retrieval-index-service';
import { dispatchRetrievalIndexWorkflows } from '@/lib/workflows/start-retrieval-index-workflow';

type RouteContext = { params: Promise<{ id: string; fileId: string }> };

const REINDEX_OWNER_ONLY_MESSAGE = 'Only the project owner can retry indexing a source.';

async function handleReindexKnowledgeFile(request: NextRequest, context: RouteContext) {
  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'chat-conversation');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId, organizationId } = await getUserScopedDb(request);
  const { id: projectId, fileId } = await context.params;

  const project = await selectWritableProject(db, { userId, organizationId }, projectId);
  if (!project || project.isArchived) throw createError.notFound('Knowledge file not found');
  // A source's retrieval document belongs to the project owner (0244), and its
  // update policy admits only that owner, so an editor's reset would match no
  // row. Refuse it plainly rather than answer as if the source were missing.
  if (project.access !== 'owner') {
    throw createError.forbidden(REINDEX_OWNER_ONLY_MESSAGE).asUserSafe();
  }

  const [file] = await db.query<{ file_name: string }>(
    `select f.file_name
       from project_knowledge_files f
       join user_projects p on p.id = f.project_id
      where f.id = $1
        and f.project_id = $2
        and f.deleted_at is null
        and f.superseded_at is null
        and p.user_id = $3
        and p.organization_id is not distinct from $4::uuid
        and p.is_archived = false
        and p.deleted_at is null
      limit 1`,
    [fileId, projectId, userId, organizationId],
  );
  if (!file) throw createError.notFound('Knowledge file not found');

  const documentId = await requestProjectKnowledgeReindex(db, {
    fileId,
    ownerUserId: userId,
    organizationId,
    fileName: file.file_name,
  });
  if (!documentId) throw createError.internal('Indexing could not be requested');

  const dispatch = await dispatchRetrievalIndexWorkflows([{ documentId, userId, organizationId }]);
  const states = await readProjectKnowledgeIndexStates(db, projectId, [fileId]);

  const reindexed: ManagedCloudProjectKnowledgeReindexResponse = {
    indexing: states.get(fileId) ?? null,
    dispatched: dispatch.started > 0,
  };
  return NextResponse.json(reindexed, { status: 202 });
}

export const POST = withCorsRoute(withErrorHandler(handleReindexKnowledgeFile));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}

import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedJsonBody } from '@/lib/read-json-body';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import { getUserScopedDb } from '@/lib/server/rls-db';
import {
  DEVELOPER_PROJECT_CREDIT_LIMIT_MAX,
  DEVELOPER_PROJECT_NAME_MAX,
  archiveDeveloperProject,
  updateDeveloperProject,
} from '@/lib/services/developer-project-service';
import { queueDeveloperWebhookEvent } from '@/lib/services/developer-webhook-service';

type ProjectContext = { params: Promise<{ projectId: string }> };

const ProjectIdSchema = z.string().uuid();

const UpdateProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(DEVELOPER_PROJECT_NAME_MAX).optional(),
    monthlyCreditLimit: z
      .number()
      .int()
      .positive()
      .max(DEVELOPER_PROJECT_CREDIT_LIMIT_MAX)
      .nullable()
      .optional(),
  })
  .refine((patch) => patch.name !== undefined || patch.monthlyCreditLimit !== undefined);

async function readProjectId(context: ProjectContext): Promise<string> {
  const parsed = ProjectIdSchema.safeParse((await context.params).projectId);
  if (!parsed.success) throw createError.notFound('That project does not exist.');
  return parsed.data;
}

async function handleUpdate(request: NextRequest, context: ProjectContext) {
  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError;

  const rateLimitResponse = await withRateLimit(request, 'developer-console-write');
  if (rateLimitResponse) return rateLimitResponse;

  const projectId = await readProjectId(context);
  const { db, userId } = await getUserScopedDb(request);
  const patch = await readValidatedJsonBody(
    request,
    UpdateProjectSchema,
    `Send a new name of up to ${DEVELOPER_PROJECT_NAME_MAX} characters, a whole number of credits as the monthly limit, or null to remove the limit.`,
  );
  const project = await updateDeveloperProject(db, userId, projectId, patch);
  return NextResponse.json({ project });
}

async function handleArchive(request: NextRequest, context: ProjectContext) {
  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError;

  const rateLimitResponse = await withRateLimit(request, 'developer-console-write');
  if (rateLimitResponse) return rateLimitResponse;

  const projectId = await readProjectId(context);
  const { db, userId } = await getUserScopedDb(request);
  const { project, revokedKeyIds } = await archiveDeveloperProject(getNeonDb(), userId, projectId);

  for (const keyId of revokedKeyIds) {
    await recordAuditEvent({
      userId,
      eventType: 'api_key_revoked',
      request,
      detail: {
        resourceType: 'api_key',
        resourceId: keyId,
        reason: 'developer_project_archived',
        subjectRef: projectId,
      },
    });
    await queueDeveloperWebhookEvent(db, userId, 'api_key.revoked', {
      id: keyId,
      project_id: projectId,
      reason: 'project_archived',
    });
  }

  return NextResponse.json({ project, revokedKeys: revokedKeyIds.length });
}

export const PATCH = withErrorHandler(handleUpdate);
export const DELETE = withErrorHandler(handleArchive);

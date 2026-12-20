import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type { CancelMcpBackgroundTaskResponse } from '@agiworkforce/cloud-contracts';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import {
  getCorsHeaders,
  getSecurityHeaders,
  handleCorsPreflightRequest,
  withCorsRoute,
} from '@/lib/cors';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { recordAuditEvent } from '@/lib/security-audit';
import { readMcpBackgroundTask, toMcpBackgroundTask } from '@/lib/connectors/mcp-background-tasks';
import { cancelMcpBackgroundTasks } from '@/lib/connectors/mcp-background-task-jobs';

export const runtime = 'nodejs';
export const maxDuration = 30;

type RouteContext = { params: Promise<{ id: string }> };
const TaskIdSchema = z.string().uuid();

// Stops one background task: the host stops following it at once and asks the
// connector to stop the work, which the server may or may not honour.
async function handlePost(request: NextRequest, context: RouteContext) {
  const rateLimitResponse = await withRateLimit(request, 'llm-completion');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId, organizationId } = await getUserScopedDb(request);
  const csrfError = await requireCsrfToken(request, userId);
  if (csrfError) return csrfError as NextResponse;
  const parsed = TaskIdSchema.safeParse((await context.params).id);
  if (!parsed.success) throw createError.notFound('Background task not found');

  const existing = await readMcpBackgroundTask(db, userId, parsed.data);
  if (!existing) throw createError.notFound('Background task not found');
  await cancelMcpBackgroundTasks(
    { userId, organizationId: organizationId ?? null },
    { taskRowId: parsed.data },
    { immediate: true },
  );
  const current = (await readMcpBackgroundTask(db, userId, parsed.data)) ?? existing;
  await recordAuditEvent({
    userId,
    organizationId,
    request,
    eventType: 'tool_executed',
    detail: {
      resourceType: 'connector',
      resourceId: current.connector_id,
      connectorId: current.connector_id,
      resourceName: current.tool_name,
      status: 'background_task_cancelled',
    },
  });
  return NextResponse.json(
    { task: toMcpBackgroundTask(current) } satisfies CancelMcpBackgroundTaskResponse,
    { headers: { ...getCorsHeaders(request), ...getSecurityHeaders() } },
  );
}

export const POST = withCorsRoute(withErrorHandler(handlePost));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}

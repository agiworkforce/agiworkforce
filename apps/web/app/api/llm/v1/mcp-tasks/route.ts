import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type { ListMcpBackgroundTasksResponse } from '@agiworkforce/cloud-contracts';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { createError } from '@/lib/errors';
import {
  getCorsHeaders,
  getSecurityHeaders,
  handleCorsPreflightRequest,
  withCorsRoute,
} from '@/lib/cors';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { listMcpBackgroundTasks, toMcpBackgroundTask } from '@/lib/connectors/mcp-background-tasks';

export const runtime = 'nodejs';
export const maxDuration = 30;

const ConversationIdSchema = z.string().uuid();

// The background tasks of one conversation, newest first, for any surface that
// shows them beside the chat. Results are not listed: they reach the model
// turn, and the status line is the server's own words.
async function handleGet(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'agent-run-follow');
  if (rateLimitResponse) return rateLimitResponse;

  const parsed = ConversationIdSchema.safeParse(
    new URL(request.url).searchParams.get('conversationId'),
  );
  if (!parsed.success) throw createError.validation('conversationId must be a conversation id');
  const { db, userId } = await getUserScopedDb(request);
  const rows = await listMcpBackgroundTasks(db, userId, parsed.data);
  return NextResponse.json(
    { tasks: rows.map(toMcpBackgroundTask) } satisfies ListMcpBackgroundTasksResponse,
    {
      headers: {
        ...getCorsHeaders(request),
        ...getSecurityHeaders(),
        'Cache-Control': 'private, no-store',
      },
    },
  );
}

export const GET = withCorsRoute(withErrorHandler(handleGet));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}

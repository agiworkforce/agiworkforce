import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import type { ConnectorToolUnsavedLevelsResponse } from '@agiworkforce/cloud-contracts';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { loadToolApprovalPolicy } from '@/app/api/llm/v1/chat/completions/lib/tool-approval-policy';
import { connectorToolsRunningUnasked } from '@/app/api/llm/v1/chat/completions/lib/tool-metadata';

export const runtime = 'nodejs';

// The level the tool permissions dialog shows for a tool with no saved
// verdict: the one the gate applies in a chat, from the account's approval
// level after the workspace's rules (rank 10 of the gate).
async function handleGet(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'chat-conversation');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId } = await getUserScopedDb(request);
  const policy = await loadToolApprovalPolicy(db, userId);
  return NextResponse.json(
    {
      runsUnasked: connectorToolsRunningUnasked(policy),
    } satisfies ConnectorToolUnsavedLevelsResponse,
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export const GET = withCorsRoute(withErrorHandler(handleGet));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}

import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  CONNECTOR_TOOL_UNSAVED_LEVELS_MAX_TOOLS,
  type ConnectorToolPermissionLevel,
  type ConnectorToolUnsavedLevelsResponse,
} from '@agiworkforce/cloud-contracts';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { createError } from '@/lib/errors';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { loadToolApprovalPolicy } from '@/app/api/llm/v1/chat/completions/lib/tool-approval-policy';
import {
  loadConnectorToolPermissions,
  unsavedConnectorToolLevel,
} from '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions';

export const runtime = 'nodejs';

const MAX_NAME_LENGTH = 200;

function validName(value: string | null): value is string {
  return value !== null && value.length > 0 && value.length <= MAX_NAME_LENGTH;
}

// The level the tool permissions dialog shows for a tool with no saved
// verdict, read from the same verdicts and approval level a chat turn loads.
async function handleGet(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'chat-conversation');
  if (rateLimitResponse) return rateLimitResponse;

  const url = new URL(request.url);
  const connectorId = url.searchParams.get('connectorId');
  const toolNames = [...new Set(url.searchParams.getAll('tool'))];
  if (
    !validName(connectorId) ||
    toolNames.length > CONNECTOR_TOOL_UNSAVED_LEVELS_MAX_TOOLS ||
    !toolNames.every(validName)
  ) {
    throw createError.validation(
      `connectorId and at most ${CONNECTOR_TOOL_UNSAVED_LEVELS_MAX_TOOLS} tool names are required`,
    );
  }

  const { db, userId, organizationId } = await getUserScopedDb(request);
  const [permissions, policy] = await Promise.all([
    loadConnectorToolPermissions(db, userId, organizationId ?? null),
    loadToolApprovalPolicy(db, userId),
  ]);
  const levels: Record<string, ConnectorToolPermissionLevel> = {};
  for (const toolName of toolNames) {
    levels[toolName] = unsavedConnectorToolLevel(permissions, policy, connectorId, toolName);
  }
  return NextResponse.json({ connectorId, levels } satisfies ConnectorToolUnsavedLevelsResponse, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

export const GET = withCorsRoute(withErrorHandler(handleGet));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}

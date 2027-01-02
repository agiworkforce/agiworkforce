import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  CONNECTOR_MCP_OPERATION_MAX_BYTES,
  ConnectorMcpOperationRequestSchema,
  ConnectorRefSchema,
  type ConnectorMcpOperationResponse,
} from '@agiworkforce/cloud-contracts';

import {
  isConnectorReadDenied,
  loadConnectorToolPermissions,
} from '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { requireCsrfToken } from '@/lib/csrf';
import { recordAuditEvent } from '@/lib/security-audit';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { MAIL_NOT_SHOWN_MESSAGE, sendsMailById } from '@/lib/connectors/gmail-mail-by-id';
import { withReachableMcpHandle } from '@/lib/connectors/reachable-mcp-handle';
import { bindMcpTask, isMcpTaskBound } from '@/lib/connectors/mcp-state-store';
import { connectorToolRiskTier } from '@/app/api/llm/v1/chat/completions/lib/tool-metadata';

export const runtime = 'nodejs';

async function handlePost(
  request: NextRequest,
  context: { params: Promise<{ connectorId: string }> },
): Promise<NextResponse> {
  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;
  const limited = await withRateLimit(request, 'chat-conversation');
  if (limited) return limited;

  const connectorRef = ConnectorRefSchema.parse((await context.params).connectorId);
  const { db, userId, organizationId } = await getUserScopedDb(request);
  const body = ConnectorMcpOperationRequestSchema.parse(await request.json().catch(() => null));
  if (JSON.stringify(body).length > CONNECTOR_MCP_OPERATION_MAX_BYTES) {
    throw createError.validation('MCP operation payload is too large');
  }

  const permissions = await loadConnectorToolPermissions(db, userId, organizationId ?? null);
  if (permissions.isConnectorDenied(connectorRef)) {
    throw createError.forbidden('This connector is turned off');
  }
  const output = await withReachableMcpHandle(
    userId,
    connectorRef,
    async (connection) => {
      const { handle } = connection;
      if (permissions.isConnectorDenied(connection.connectorId)) {
        throw createError.forbidden('This connector is turned off');
      }
      if (
        (body.operation === 'readResource' || body.operation === 'getPrompt') &&
        isConnectorReadDenied(permissions, connection.connectorId)
      ) {
        throw createError.forbidden('Reading from this connector is denied');
      }
      switch (body.operation) {
        case 'callTool': {
          if (sendsMailById(connection.connectorId, body.name, body.arguments ?? {})) {
            throw createError.forbidden(MAIL_NOT_SHOWN_MESSAGE).asUserSafe();
          }
          const level = permissions.levelForConnectorTool(connection.connectorId, body.name);
          if (level === 'deny') throw createError.forbidden('This connector tool is denied');
          const critical =
            connectorToolRiskTier(
              connection.connectorId,
              body.name,
              handle.catalog.tools.find((tool) => tool.toolName === body.name)?.annotations,
            ) === 'critical';
          if ((level !== 'allow' || critical) && !body.approved) {
            return { approvalRequired: true as const, connectorId: connection.connectorId };
          }
          const result = await handle.callTool(body.name, body.arguments, {
            signal: request.signal,
            allowInputRequired: true,
            ...(body.inputResponses ? { inputResponses: body.inputResponses } : {}),
            ...(body.requestState ? { requestState: body.requestState } : {}),
          });
          if (
            result.task &&
            !(await bindMcpTask({
              userId,
              connectorId: connection.connectorId,
              task: result.task,
            }))
          ) {
            throw createError.serviceUnavailable('MCP Tasks storage is not available');
          }
          return { approvalRequired: false as const, connectorId: connection.connectorId, result };
        }
        case 'readResource':
          return {
            connectorId: connection.connectorId,
            result: await handle.readResource(body.uri, { signal: request.signal }),
          };
        case 'getPrompt':
          return {
            connectorId: connection.connectorId,
            result: await handle.getPrompt(body.name, body.arguments, {
              signal: request.signal,
              allowInputRequired: true,
              ...(body.inputResponses ? { inputResponses: body.inputResponses } : {}),
              ...(body.requestState ? { requestState: body.requestState } : {}),
            }),
          };
        case 'taskGet':
          if (!handle.tasks) throw createError.validation('This server does not support MCP Tasks');
          if (!(await isMcpTaskBound(userId, connection.connectorId, body.taskId))) {
            throw createError.notFound('MCP task not found');
          }
          return {
            connectorId: connection.connectorId,
            result: await handle.tasks.get(body.taskId, { signal: request.signal }),
          };
        case 'taskUpdate':
          if (!handle.tasks) throw createError.validation('This server does not support MCP Tasks');
          if (!(await isMcpTaskBound(userId, connection.connectorId, body.taskId))) {
            throw createError.notFound('MCP task not found');
          }
          return {
            connectorId: connection.connectorId,
            result: await handle.tasks.update(body.taskId, body.inputResponses, {
              signal: request.signal,
            }),
          };
        case 'taskCancel':
          if (!handle.tasks) throw createError.validation('This server does not support MCP Tasks');
          if (!(await isMcpTaskBound(userId, connection.connectorId, body.taskId))) {
            throw createError.notFound('MCP task not found');
          }
          return {
            connectorId: connection.connectorId,
            result: await handle.tasks.cancel(body.taskId, { signal: request.signal }),
          };
      }
    },
    { organizationId, request, allowSelective: true },
  );
  if (!output) throw createError.notFound('Connected MCP connector not found');
  const readOperation = ['readResource', 'getPrompt', 'taskGet'].includes(body.operation);
  const approvalOnly = body.operation === 'callTool' && output.approvalRequired === true;
  if (!approvalOnly) {
    await recordAuditEvent({
      userId,
      organizationId,
      request,
      eventType: readOperation ? 'data_accessed' : 'tool_executed',
      detail: {
        resourceType: 'connector',
        resourceId: output.connectorId,
        connectorId: output.connectorId,
        status: body.operation,
      },
    });
  }
  return NextResponse.json(output satisfies ConnectorMcpOperationResponse, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

export const POST = withCorsRoute(withErrorHandler(handlePost));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}

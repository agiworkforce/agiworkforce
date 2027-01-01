import 'server-only';
import {
  CONTEXT_POLICY_SNAPSHOT_KEY,
  CONTEXT_POLICY_RESTART_CODE,
  CONTEXT_POLICY_RESTART_MESSAGE,
  ContextPolicySnapshotSchema,
  contextPolicySnapshotIsCurrent,
} from '@/lib/services/context-policy-snapshot';

import { randomUUID } from 'node:crypto';

import { NextRequest, NextResponse, after } from 'next/server';
import { ToolInputResumeRequestSchema } from '@agiworkforce/cloud-contracts';
import {
  readConnectorInputPrompts,
  validateConnectorInputResponses,
} from '@agiworkforce/client-runtime';
import { isFreeBillingPlanTier } from '@agiworkforce/types';
import { withErrorHandler } from '@/lib/error-handler';
import {
  handleCorsPreflightRequest,
  getSecurityHeaders,
  getCorsHeaders,
  withCorsRoute,
} from '@/lib/cors';
import {
  buildManagedComputeGateResponse,
  buildOrganizationPolicyGateResponse,
  buildSpendLimitGateResponse,
  resolveWorkspaceControlsForRequest,
} from '@/lib/managed-compute-gate';
import { resolveAuthenticatedSurface } from '../lib/request-surface';
import { logger } from '@/lib/logger';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { runAuthGate, type AuthGateSuccess } from '../lib/auth-gate';
import { resumedTurnKey, withManagedTurnSlot, type ManagedTurnSlotHold } from '../lib/turn-slot';
import { resumedTurnLimitResponse } from '../lib/conversation-turn-admission';
import { processRequest, type ProcessedRequest } from '../lib/request-processor';
import { settleRefusedFreeTrial } from '../lib/settle-refused-free-trial';
import { loadMcpToolDefs } from '../lib/tool-loop';
import { loadUserConnectorToolDefs } from '@/lib/user-connector-tools';
import { contentHashes } from '../lib/tool-approval-action';
import { connectorsAllowedForTurn } from '@/lib/connectors/connector-capability';
import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';
import {
  finalizeManagedUsageRequest,
  managedUsageFailure,
  markManagedUsageProviderStarted,
} from '@/lib/services/managed-usage-request-service';
import { getCustomRemoteMcpLimit } from '@/lib/services/free-plan-entitlements';
import {
  claimCloudAgentInputCheckpoint,
  releaseCloudAgentInputCheckpoint,
  CloudAgentApprovalCheckpointConflictError,
  CloudAgentApprovalCheckpointExpiredError,
  CloudAgentApprovalCheckpointNotFoundError,
  CloudAgentInputResponseError,
  type ClaimedCloudAgentInputCheckpoint,
} from '@/lib/services/cloud-agent-run-service';
import { runCloudAgentTurn } from '@/lib/workflows/start-cloud-agent-workflow';
import { boundDurableTurnStream } from '@/lib/workflows/durable-stream-bounds';
import { SSE_RESPONSE_HEADERS, withSseHeartbeat } from '../lib/sse-heartbeat';
import { addProjectSourcesHeader } from '@/lib/chat-project-sources';
import {
  loadConnectorToolPermissions,
  type ConnectorToolPermissions,
  scopeConnectorPermissionsToTurn,
} from '../lib/connector-tool-permissions';
import { managedConversationGrantScope } from '../lib/connector-tool-session-grants';
import {
  hostedToolRunsUnasked,
  loadToolApprovalPolicy,
  turnToolApprovalPolicy,
} from '../lib/tool-approval-policy';
import { substituteGatedWebSearchTool } from '@/lib/web-search/required-search';
import { WEB_SEARCH_TOOL, webSearchBackendConfigured } from '@/lib/web-search/web-search-tool';
import { applySecretHandlingToTexts } from '../lib/secret-handling-gate';
import {
  redactSecretsFromValue,
  SecretRedactionIncompleteError,
} from '@/lib/security/secrets-audit';
import {
  checkpointRequestForResume,
  checkpointTurnToolProhibition,
  restoreCheckpointedTurn,
} from '../lib/approval-checkpoint-request';

const SECRET_IN_RESUME_MESSAGE =
  'This looks like it has an API key or token in it, so it was blocked. Remove it and try again.';

// Same tool loop as route.ts, same limit; a literal because Next reads it statically.
export const maxDuration = 300;

function jsonError(message: string, status: number, code = 'tool_input_invalid'): NextResponse {
  return NextResponse.json(
    { error: { message, type: 'invalid_request_error', code } },
    { status, headers: getSecurityHeaders() },
  );
}

function publicCheckpointMessages(
  messages: ClaimedCloudAgentInputCheckpoint['checkpoint']['messages'],
): Array<Record<string, unknown>> {
  return messages.map(({ __canonicalThinking: _private, ...message }) => message);
}

function buildSyntheticRequest(
  request: NextRequest,
  claim: ClaimedCloudAgentInputCheckpoint,
  isFreeTierRequest: boolean,
): NextRequest {
  const headers = new Headers(request.headers);
  headers.delete('content-length');
  if (!headers.has('idempotency-key')) headers.set('idempotency-key', randomUUID());
  return new NextRequest(request.url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...checkpointRequestForResume(claim.checkpoint.request, isFreeTierRequest),
      messages: publicCheckpointMessages(claim.checkpoint.messages),
      stream: true,
    }),
  });
}

async function releaseClaim(
  db: Awaited<ReturnType<typeof getUserScopedDb>>['db'],
  userId: string,
  claim: ClaimedCloudAgentInputCheckpoint,
): Promise<void> {
  await releaseCloudAgentInputCheckpoint(db, {
    userId,
    runId: claim.checkpoint.runId,
    checkpointId: claim.checkpoint.id,
    leaseToken: claim.leaseToken,
  }).catch((error) => {
    logger.error(
      { error, userId, runId: claim.checkpoint.runId },
      'Cloud agent input lease could not be released',
    );
  });
}

function checkpointError(error: unknown): NextResponse | null {
  if (error instanceof CloudAgentInputResponseError) {
    return jsonError('Input responses do not match the paused tool calls.', 400);
  }
  if (error instanceof CloudAgentApprovalCheckpointExpiredError) {
    return jsonError('This input request expired and can no longer be resumed.', 410);
  }
  if (error instanceof CloudAgentApprovalCheckpointNotFoundError) {
    return jsonError('Pending input request not found.', 404);
  }
  if (error instanceof CloudAgentApprovalCheckpointConflictError) {
    return jsonError('This input request is already being resumed.', 409);
  }
  return null;
}

async function handleToolInputResume(
  request: NextRequest,
  authResult: AuthGateSuccess,
  slotHold: ManagedTurnSlotHold,
) {
  const { userId, subscription } = authResult;

  const isFreeTierRequest =
    !subscription ||
    !subscription.plan_tier ||
    isFreeBillingPlanTier(subscription.plan_tier.toLowerCase());
  const managedGateResponse = buildManagedComputeGateResponse(
    request,
    {
      provider: 'managed',
      model: 'chat-completions',
      feature: 'llm_v1_chat_completions',
      isFreeTrial: isFreeTierRequest,
    },
    getSecurityHeaders(),
  );
  if (managedGateResponse) return managedGateResponse;

  const policyGateResponse = await buildOrganizationPolicyGateResponse(
    userId,
    request,
    {
      provider: 'managed',
      model: 'chat-completions',
      feature: 'llm_v1_chat_completions',
      isFreeTrial: isFreeTierRequest,
      surface: resolveAuthenticatedSurface(request, authResult),
    },
    getSecurityHeaders(),
  );
  if (policyGateResponse) return policyGateResponse;

  // The workspace budget, checked before any credit is reserved so a turn a
  // spend cap will refuse never spends anything first.
  const spendGateResponse = await buildSpendLimitGateResponse(userId);
  if (spendGateResponse) return spendGateResponse;

  let resumeFields;
  try {
    const parsed = ToolInputResumeRequestSchema.safeParse(await request.json());
    if (!parsed.success) return jsonError('Invalid input resume request.', 400);
    resumeFields = parsed.data;
  } catch {
    return jsonError('Invalid JSON in input resume request.', 400);
  }

  // Guidance and the input responses both reach the model, and the responses
  // are echoed to the remote server, so both go through the same gate the
  // message array does rather than around it.
  const guidanceGate = await applySecretHandlingToTexts(userId, [resumeFields.guidance ?? '']);
  if (guidanceGate.action === 'blocked') {
    return jsonError(SECRET_IN_RESUME_MESSAGE, 400);
  }
  if (guidanceGate.action === 'redacted') {
    resumeFields = { ...resumeFields, guidance: guidanceGate.texts[0] || undefined };
  }

  try {
    resumeFields = {
      ...resumeFields,
      tool_inputs: resumeFields.tool_inputs.map((entry) => ({
        ...entry,
        input_responses: redactSecretsFromValue(entry.input_responses).value,
      })),
    };
  } catch (error) {
    if (error instanceof SecretRedactionIncompleteError) {
      return jsonError(SECRET_IN_RESUME_MESSAGE, 400);
    }
    throw error;
  }

  const { db, organizationId } = await getUserScopedDb(request);
  let claim: ClaimedCloudAgentInputCheckpoint;
  try {
    claim = await claimCloudAgentInputCheckpoint(db, {
      userId,
      runId: resumeFields.run_id,
      inputs: resumeFields.tool_inputs.map((entry) => ({
        toolCallId: entry.tool_call_id,
        inputResponses: entry.input_responses,
      })),
      leaseSeconds: 86_400,
    });
  } catch (error) {
    const response = checkpointError(error);
    if (response) return response;
    throw error;
  }
  const overTurnLimit = await resumedTurnLimitResponse(db, {
    userId,
    runId: claim.checkpoint.runId,
    planTier: subscription?.plan_tier,
  });
  if (overTurnLimit) {
    await releaseClaim(db, userId, claim);
    return overTurnLimit;
  }

  const validatedResumptions = [];
  for (const resumption of claim.resumptions) {
    const requests = claim.checkpoint.inputRequests[resumption.toolCallId];
    const validation =
      requests &&
      validateConnectorInputResponses(
        readConnectorInputPrompts(requests),
        resumption.inputResponses,
      );
    if (!validation?.ok) {
      await releaseClaim(db, userId, claim);
      return jsonError(validation ? validation.reason : 'The requested input is unavailable.', 400);
    }
    validatedResumptions.push({ ...resumption, inputResponses: validation.responses });
  }
  claim = { ...claim, resumptions: validatedResumptions };

  // The resumed step runs under the same workspace controls as the turn it
  // continues, so a feature the administrator switched off stays off on resume.
  const workspaceControls = await resolveWorkspaceControlsForRequest(
    userId,
    request,
    getSecurityHeaders(),
  );
  if (!workspaceControls.ok) {
    await releaseClaim(db, userId, claim);
    return workspaceControls.response;
  }
  const savedContextPolicy = ContextPolicySnapshotSchema.safeParse(
    claim.checkpoint.request[CONTEXT_POLICY_SNAPSHOT_KEY],
  );
  if (
    !savedContextPolicy.success ||
    !(await contextPolicySnapshotIsCurrent(db, userId, organizationId, savedContextPolicy.data))
  ) {
    await releaseClaim(db, userId, claim);
    return jsonError(CONTEXT_POLICY_RESTART_MESSAGE, 409, CONTEXT_POLICY_RESTART_CODE);
  }
  const processResult = await processRequest(
    buildSyntheticRequest(request, claim, isFreeTierRequest),
    authResult,
    {
      workspaceControls: workspaceControls.controls,
      turnToolProhibition: checkpointTurnToolProhibition(claim.checkpoint.request),
      contextPolicySnapshot: savedContextPolicy.data,
      resumedCheckpoint: { guidance: resumeFields.guidance },
    },
  );
  if (!processResult.ok) {
    await releaseClaim(db, userId, claim);
    return processResult.response;
  }
  const processed: ProcessedRequest = processResult;

  restoreCheckpointedTurn(processed, claim.checkpoint);

  const discovery: { mcpTools: WebMcpToolDef[]; permissions: ConnectorToolPermissions } =
    await (async () => {
      try {
        const permissions = scopeConnectorPermissionsToTurn(
          await loadConnectorToolPermissions(
            db,
            userId,
            processed.organizationId ?? null,
            managedConversationGrantScope(
              processed.conversationId,
              processed.conversationIsTemporary === true,
            ),
          ),
          {
            temporary: processed.conversationIsTemporary === true,
            disabledConnectorIds: processed.chatRequest.disabled_connector_ids,
          },
        );
        const connectorsAllowed =
          processed.chatRequest.connector_tools_enabled !== false &&
          (await connectorsAllowedForTurn(request, userId, {
            ...processed,
            allowSelective: !processed.agentTurn,
          }));
        const [operatorTools, connectorTools] = await Promise.all([
          loadMcpToolDefs(),
          connectorsAllowed
            ? loadUserConnectorToolDefs(userId, {
                customConnectorLimit:
                  getCustomRemoteMcpLimit(processed.subscriptionTier) ?? undefined,
                planTier: processed.subscriptionTier,
                organizationId: processed.organizationId,
                allowSelective: !processed.agentTurn,
                isToolDenied: permissions.isConnectorToolDenied,
                isConnectorDenied: permissions.isConnectorDenied,
                googleUserDataRouted: processed.googleUserData === true,
              })
            : Promise.resolve([]),
        ]);
        return { mcpTools: [...operatorTools, ...connectorTools], permissions };
      } catch (error) {
        if (processed.managedUsage) {
          await finalizeManagedUsageRequest({
            ...processed.managedUsage,
            outcome: 'failed',
            actualCostCents: 0,
            usage: { reason: 'tool_discovery_failed' },
          }).catch((settlementError) => {
            logger.error(
              {
                event: 'tool_input_resume_discovery_release_unrecorded',
                error: settlementError,
                userId,
                requestId: processed.requestId,
                runId: claim.checkpoint.runId,
              },
              'Managed input-resume reservation release could not be persisted',
            );
          });
        }
        await settleRefusedFreeTrial(processed, 'tool_discovery_failed');
        await releaseClaim(db, userId, claim);
        throw error;
      }
    })();

  if (processed.managedUsage) {
    try {
      await markManagedUsageProviderStarted(processed.managedUsage);
    } catch (error) {
      await finalizeManagedUsageRequest({
        ...processed.managedUsage,
        outcome: 'failed',
        actualCostCents: 0,
        usage: { reason: 'provider_start_failed' },
      }).catch(() => undefined);
      await releaseClaim(db, userId, claim);
      const managedError = managedUsageFailure(error, { phase: 'provider_start_mark', userId });
      return NextResponse.json(
        {
          error: {
            message: managedError.message,
            type: 'invalid_request_error',
            code: managedError.code,
            contract_version: managedError.contractVersion,
          },
        },
        { status: managedError.status, headers: getSecurityHeaders() },
      );
    }
  }

  const { mcpTools, permissions: connectorPermissions } = discovery;

  // A tool blocked in the permission store since the pause must not run on
  // resume. The tool loop's resume path settles a denied call as an error;
  // logging it here makes the enforcement observable.
  const blockedToolCallIds = new Set(
    claim.checkpoint.pendingToolCalls
      .filter((call) => connectorPermissions.isDenied(call.qualifiedName))
      .map((call) => call.id),
  );
  if (blockedToolCallIds.size > 0) {
    logger.warn(
      { userId, runId: claim.checkpoint.runId, blockedToolCalls: blockedToolCallIds.size },
      'Input resume: a paused tool is now blocked by the user permission store',
    );
  }

  const toolApprovalPolicy = turnToolApprovalPolicy(
    processed.toolApprovalPolicy ?? (await loadToolApprovalPolicy(db, userId)),
    processed.agentTurn,
    'attended',
  );
  processed.llmRequest.tools = substituteGatedWebSearchTool(processed.llmRequest.tools, {
    approvalRequired: !hostedToolRunsUnasked(
      toolApprovalPolicy,
      WEB_SEARCH_TOOL,
      processed.toolLockdown === true,
    ),
    genericBackendConfigured: webSearchBackendConfigured(),
  });

  // Transport, not authorization. Every gate above still stands (auth, managed
  // compute, organization policy, spend limit, and the tenant-scoped checkpoint
  // claim that proves this user owns the paused run), and none of them are
  // reachable from here. A Workflow-platform outage, or an engaged
  // AGI_DURABLE_INITIAL_TURNS kill-switch, does not turn an authorized input
  // resume into a 503: the same resume runs request-scoped instead, and only
  // detachability is lost.
  let turn;
  try {
    turn = await runCloudAgentTurn({
      db,
      runId: claim.checkpoint.runId,
      userId,
      processed,
      mcpTools,
      approvalMode: 'manual',
      toolApprovalPolicy,
      connectorPermissions,
      onDurableUnavailable: 'inline',
      signal: resumeFields.detached ? new AbortController().signal : request.signal,
      completionReason: 'tool_loop_input_resume_completed',
      cancellationReason: 'client_cancelled_tool_loop_input_resume',
      hasConnectorTools: mcpTools.some((tool) => tool.origin === 'connector'),
      continuation: {
        eventSessionId: claim.checkpoint.sessionId,
        eventTurnId: claim.checkpoint.turnId,
        initialEventSequence: claim.checkpoint.nextEventSequence,
        initialCompletedSteps: claim.checkpoint.completedSteps,
        invocationContinuation: false,
        resume: {
          inputResponses: claim.resumptions.map((resumption) => ({
            toolCallId: resumption.toolCallId,
            inputResponses: resumption.inputResponses,
            ...(resumption.requestState ? { requestState: resumption.requestState } : {}),
            round: resumption.round,
          })),
          ...contentHashes(claim.checkpoint.pendingToolCalls),
          ...(resumeFields.guidance ? { guidance: resumeFields.guidance } : {}),
        },
      },
      predecessorApproval: {
        checkpointId: claim.checkpoint.id,
        leaseToken: claim.leaseToken,
      },
    });
  } catch (error) {
    if (processed.managedUsage) {
      await finalizeManagedUsageRequest({
        ...processed.managedUsage,
        outcome: 'failed',
        actualCostCents: 0,
        usage: { reason: 'workflow_start_failed' },
      }).catch(() => undefined);
    }
    await settleRefusedFreeTrial(processed, 'workflow_start_failed');
    await releaseClaim(db, userId, claim);
    // Reaching here means both transports refused: `onDurableUnavailable:
    // 'inline'` already absorbed a Workflow-platform failure. The lease is released so the pause stays claimable and the user
    // can retry rather than being stranded.
    logger.error(
      { error, userId, requestId: processed.requestId, runId: claim.checkpoint.runId },
      'Input continuation could not be started on either transport',
    );
    return NextResponse.json(
      {
        error: {
          message: 'Agent continuation is temporarily unavailable.',
          type: 'server_error',
          code: 'agent_workflow_unavailable',
        },
      },
      { status: 503, headers: getSecurityHeaders() },
    );
  }

  const streamHeaders: Record<string, string> = {
    ...SSE_RESPONSE_HEADERS,
    'X-AGI-Tool-Loop': 'resume-input',
    'X-AGI-Agent-Run-Id': claim.checkpoint.runId,
    'X-AGI-Agent-Run-URL': `/api/llm/v1/chat/completions/runs/${encodeURIComponent(
      claim.checkpoint.runId,
    )}`,
    ...getCorsHeaders(request),
    ...getSecurityHeaders(),
  };
  // Only a durable turn has a workflow run to reattach to. Advertising one for a
  // degraded turn would send the client chasing a run that does not exist.
  if (turn.workflowRunId) {
    streamHeaders['X-AGI-Workflow-Run-Id'] = turn.workflowRunId;
  }
  streamHeaders['X-AGI-Agent-Transport'] = turn.transport;
  if (processed.quotaWarningHeader) {
    streamHeaders['X-Quota-Warning'] = processed.quotaWarningHeader;
  }
  addProjectSourcesHeader(streamHeaders, processed);

  const body =
    turn.transport === 'durable' && turn.workflowRunId
      ? boundDurableTurnStream({
          readable: turn.readable,
          db,
          userId,
          runId: claim.checkpoint.runId,
          workflowRunId: turn.workflowRunId,
          requestId: processed.requestId,
        })
      : turn.readable;

  if (resumeFields.detached && turn.transport === 'inline') {
    const [clientBranch, serverBranch] = body.tee();
    const drained = serverBranch.pipeTo(new WritableStream()).catch((error: unknown) => {
      logger.warn(
        { error, userId, runId: claim.checkpoint.runId },
        'Detached input resume stream ended with an error',
      );
    });
    slotHold.holdUntil(drained);
    after(() => drained);
    return new NextResponse(withSseHeartbeat(clientBranch), { headers: streamHeaders });
  }
  return new NextResponse(withSseHeartbeat(body), { headers: streamHeaders });
}

async function admitAndDispatchResume(request: NextRequest): Promise<NextResponse | Response> {
  const authResult = await runAuthGate(request);
  if (!authResult.ok) return authResult.response;

  return withManagedTurnSlot(
    {
      userId: authResult.userId,
      planTier: authResult.subscription.plan_tier,
      turnKey: await resumedTurnKey(request),
      signal: request.signal,
    },
    (slotHold) => handleToolInputResume(request, authResult, slotHold),
  );
}

export const POST = withCorsRoute(withErrorHandler(admitAndDispatchResume));

export function OPTIONS(request: NextRequest) {
  return (
    handleCorsPreflightRequest(request) ??
    new NextResponse(null, { status: 204, headers: getSecurityHeaders() })
  );
}

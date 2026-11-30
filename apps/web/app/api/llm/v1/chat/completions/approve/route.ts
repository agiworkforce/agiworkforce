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
import {
  TOOL_APPROVAL_TASK_DECISION,
  ToolApprovalResumeRequestSchema,
  isApprovingToolDecision,
} from '@agiworkforce/cloud-contracts';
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
import { recordAuditEvent } from '@/lib/security-audit';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { runAuthGate, type AuthGateSuccess } from '../lib/auth-gate';
import { withManagedTurnSlot, type ManagedTurnSlotHold } from '../lib/turn-slot';
import { processRequest, type ProcessedRequest } from '../lib/request-processor';
import { settleRefusedFreeTrial } from '../lib/settle-refused-free-trial';
import { loadMcpToolDefs } from '../lib/tool-loop';
import { connectorsAllowedForTurn } from '@/lib/connectors/connector-capability';
import { loadUserConnectorToolDefs } from '@/lib/user-connector-tools';
import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';
import {
  ManagedUsageRequestError,
  finalizeManagedUsageRequest,
  markManagedUsageProviderStarted,
} from '@/lib/services/managed-usage-request-service';
import { getCustomRemoteMcpLimit } from '@/lib/services/free-plan-entitlements';
import {
  claimCloudAgentApprovalCheckpoint,
  releaseCloudAgentApprovalCheckpoint,
  CloudAgentApprovalCheckpointConflictError,
  CloudAgentApprovalCheckpointExpiredError,
  CloudAgentApprovalCheckpointNotFoundError,
  CloudAgentApprovalDecisionError,
  type ClaimedCloudAgentApprovalCheckpoint,
  type CloudAgentPendingToolCall,
} from '@/lib/services/cloud-agent-run-service';
import { runCloudAgentTurn } from '@/lib/workflows/start-cloud-agent-workflow';
import { boundDurableTurnStream } from '@/lib/workflows/durable-stream-bounds';
import { SSE_RESPONSE_HEADERS, withSseHeartbeat } from '../lib/sse-heartbeat';
import { addProjectSourcesHeader } from '@/lib/chat-project-sources';
import {
  loadConnectorToolPermissions,
  type ConnectorToolPermissions,
  scopeConnectorPermissionsToTurn,
  saveScopedConnectorToolApprovals,
  ConnectorToolPermissionChangedError,
  ConnectorToolPermissionStaleError,
} from '../lib/connector-tool-permissions';
import {
  managedConversationGrantScope,
  planScopedToolApprovals,
} from '../lib/connector-tool-session-grants';
import {
  hostedToolRunsUnasked,
  loadToolApprovalPolicy,
  turnToolApprovalPolicy,
} from '../lib/tool-approval-policy';
import {
  checkToolApprovalActions,
  runTaskGrantEligible,
  type ToolApprovalActionCheck,
} from '../lib/tool-approval-action';
import { toolRiskTier } from '../lib/tool-metadata';
import {
  RunTaskGrantRefusedError,
  loadRunTaskToolGrants,
  saveRunTaskToolGrants,
  withRunTaskToolGrants,
} from '@/lib/services/cloud-agent-run-task-grants';
import { applySecretHandlingToTexts } from '../lib/secret-handling-gate';
import { substituteGatedWebSearchTool } from '@/lib/web-search/required-search';
import { WEB_SEARCH_TOOL, webSearchBackendConfigured } from '@/lib/web-search/web-search-tool';
import {
  checkpointRequestForResume,
  checkpointTurnToolProhibition,
  restoreCheckpointedTurn,
} from '../lib/approval-checkpoint-request';

const SECRET_IN_GUIDANCE_MESSAGE =
  'This guidance was blocked because it appears to contain a secret, such as an API key or access token. Remove it and try again.';

// Same tool loop as route.ts, same limit; a literal because Next reads it statically.
export const maxDuration = 300;

/**
 * The class each approved cloud-computer step asked as, from the server's own
 * checkpoint. The executor runs the step only while the page still reads as
 * that class, so the approval binds what the click acts on.
 */
function cloudComputerActionsFor(
  pending: readonly CloudAgentPendingToolCall[],
  approvals: readonly { toolCallId: string; decision: string }[],
): {
  cloudComputerActions?: Record<
    string,
    NonNullable<CloudAgentPendingToolCall['cloudComputerAction']>
  >;
} {
  const approved = new Set(
    approvals.filter((approval) => approval.decision === 'approved').map((a) => a.toolCallId),
  );
  const actions: Record<string, NonNullable<CloudAgentPendingToolCall['cloudComputerAction']>> = {};
  for (const call of pending) {
    if (call.cloudComputerAction && approved.has(call.id))
      actions[call.id] = call.cloudComputerAction;
  }
  return Object.keys(actions).length > 0 ? { cloudComputerActions: actions } : {};
}

function jsonError(message: string, status: number, code = 'tool_approval_invalid'): NextResponse {
  return NextResponse.json(
    { error: { message, type: 'invalid_request_error', code } },
    { status, headers: getSecurityHeaders() },
  );
}

function publicCheckpointMessages(
  messages: ClaimedCloudAgentApprovalCheckpoint['checkpoint']['messages'],
): Array<Record<string, unknown>> {
  return messages.map(({ __canonicalThinking: _private, ...message }) => message);
}

function buildSyntheticRequest(
  request: NextRequest,
  claim: ClaimedCloudAgentApprovalCheckpoint,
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
  claim: ClaimedCloudAgentApprovalCheckpoint,
): Promise<void> {
  await releaseCloudAgentApprovalCheckpoint(db, {
    userId,
    runId: claim.checkpoint.runId,
    checkpointId: claim.checkpoint.id,
    leaseToken: claim.leaseToken,
  }).catch((error) => {
    logger.error(
      { error, userId, runId: claim.checkpoint.runId },
      'Cloud agent approval lease could not be released',
    );
  });
}

function actionCheckError(check: Exclude<ToolApprovalActionCheck, { ok: true }>): NextResponse {
  return check.code === 'tool_approval_action_required'
    ? jsonError('Approve this action again from its card.', 400, check.code)
    : jsonError(
        'This approval is for a different action than the one waiting. Reload it and decide again.',
        409,
        check.code,
      );
}

function checkpointError(error: unknown): NextResponse | null {
  if (error instanceof CloudAgentApprovalDecisionError) {
    return jsonError('Approval decisions do not match the pending tool calls.', 400);
  }
  if (error instanceof CloudAgentApprovalCheckpointExpiredError) {
    return jsonError('This approval request expired and can no longer be resumed.', 410);
  }
  if (error instanceof CloudAgentApprovalCheckpointNotFoundError) {
    return jsonError('Pending approval not found.', 404);
  }
  if (error instanceof CloudAgentApprovalCheckpointConflictError) {
    return jsonError('This approval is already being resumed.', 409);
  }
  return null;
}

async function handleToolApproval(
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

  // The workspace budget, checked before any credit is reserved so a turn
  // that a spend cap will refuse never spends anything first.
  const spendGateResponse = await buildSpendLimitGateResponse(userId);
  if (spendGateResponse) return spendGateResponse;

  let resumeFields;
  try {
    const parsed = ToolApprovalResumeRequestSchema.safeParse(await request.json());
    if (!parsed.success) return jsonError('Invalid approval resume request.', 400);
    resumeFields = parsed.data;
  } catch {
    return jsonError('Invalid JSON in approval resume request.', 400);
  }

  // Guidance reaches the model on the very next turn, so it goes through the
  // same gate the message array does rather than around it.
  const guidanceGate = await applySecretHandlingToTexts(userId, [resumeFields.guidance ?? '']);
  if (guidanceGate.action === 'blocked') {
    return jsonError(SECRET_IN_GUIDANCE_MESSAGE, 400);
  }
  if (guidanceGate.action === 'redacted') {
    resumeFields = { ...resumeFields, guidance: guidanceGate.texts[0] || undefined };
  }

  const { db, organizationId } = await getUserScopedDb(request);
  let claim: ClaimedCloudAgentApprovalCheckpoint;
  try {
    claim = await claimCloudAgentApprovalCheckpoint(db, {
      userId,
      runId: resumeFields.run_id,
      approvals: resumeFields.tool_approvals.map((approval) => ({
        toolCallId: approval.tool_call_id,
        decision: isApprovingToolDecision(approval.decision) ? 'approved' : 'rejected',
      })),
      leaseSeconds: 86_400,
    });
  } catch (error) {
    const response = checkpointError(error);
    if (response) return response;
    throw error;
  }

  // A hash present on any decision must match the call that is waiting, so a
  // card shown for another call or an earlier pause never approves this one.
  const actionCheck = checkToolApprovalActions(
    claim.checkpoint,
    claim.checkpoint.pendingToolCalls,
    resumeFields.tool_approvals,
    { requireHash: false },
  );
  if (!actionCheck.ok) {
    await releaseClaim(db, userId, claim);
    return actionCheckError(actionCheck);
  }

  const staticScopePlan = planScopedToolApprovals(
    resumeFields.tool_approvals.filter((approval) => approval.decision === 'approved-always'),
    claim.checkpoint.pendingToolCalls,
    null,
  );
  if (!staticScopePlan.ok) {
    await releaseClaim(db, userId, claim);
    return jsonError(staticScopePlan.message, 400, 'tool_approval_scope_refused');
  }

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

  // Every client of an agent-bound run must name the action it approves.
  const agentActionCheck = checkToolApprovalActions(
    claim.checkpoint,
    claim.checkpoint.pendingToolCalls,
    resumeFields.tool_approvals,
    { requireHash: Boolean(processed.agentTurn) },
  );
  if (!agentActionCheck.ok) {
    if (processed.managedUsage) {
      await finalizeManagedUsageRequest({
        ...processed.managedUsage,
        outcome: 'failed',
        actualCostCents: 0,
        usage: { reason: 'tool_approval_action_refused' },
      }).catch(() => undefined);
    }
    await settleRefusedFreeTrial(processed, 'tool_approval_action_refused');
    await releaseClaim(db, userId, claim);
    return actionCheckError(agentActionCheck);
  }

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
                event: 'tool_resume_discovery_release_unrecorded',
                error: settlementError,
                userId,
                requestId: processed.requestId,
                runId: claim.checkpoint.runId,
              },
              'Managed tool-resume reservation release could not be persisted',
            );
          });
        }
        await settleRefusedFreeTrial(processed, 'tool_discovery_failed');
        await releaseClaim(db, userId, claim);
        throw error;
      }
    })();

  const { mcpTools } = discovery;
  let connectorPermissions = discovery.permissions;
  const conversationScope = managedConversationGrantScope(
    processed.conversationId,
    processed.conversationIsTemporary === true,
  );
  const scopedPlan = planScopedToolApprovals(
    resumeFields.tool_approvals,
    claim.checkpoint.pendingToolCalls,
    conversationScope?.conversationId ?? null,
    (qualifiedName) => mcpTools.find((tool) => tool.qualifiedName === qualifiedName)?.annotations,
  );
  async function rejectScopedDecision(message: string, status: number): Promise<NextResponse> {
    if (processed.managedUsage)
      await finalizeManagedUsageRequest({
        ...processed.managedUsage,
        outcome: 'failed',
        actualCostCents: 0,
        usage: { reason: 'scoped_tool_permission_refused' },
      }).catch(() => undefined);
    await settleRefusedFreeTrial(processed, 'scoped_tool_permission_refused');
    await releaseClaim(db, userId, claim);
    return jsonError(message, status, 'tool_approval_scope_refused');
  }
  if (!scopedPlan.ok) return rejectScopedDecision(scopedPlan.message, 400);
  const reviewedApprovals: Array<
    (typeof scopedPlan.scoped)[number] & { reviewedGeneration: string }
  > = [];
  for (const approval of scopedPlan.scoped) {
    const call = claim.checkpoint.pendingToolCalls.find(
      (pending) => pending.id === approval.toolCallId,
    );
    const offered = mcpTools.find((tool) => tool.qualifiedName === call?.qualifiedName);
    if (
      !call ||
      !call.approvalScopes?.includes(approval.scope) ||
      offered?.origin !== 'connector' ||
      connectorPermissions.canRememberApproval?.(call.qualifiedName) !== true ||
      connectorPermissions.sessionGrantsAvailable !== true
    ) {
      return rejectScopedDecision(
        'This tool must be approved once under the current conversation and workspace policy.',
        400,
      );
    }
    if (call.permissionGeneration === undefined) {
      return rejectScopedDecision(new ConnectorToolPermissionStaleError().message, 409);
    }
    reviewedApprovals.push({ ...approval, reviewedGeneration: call.permissionGeneration });
  }
  if (scopedPlan.scoped.length > 0) {
    if (!conversationScope)
      return rejectScopedDecision('This permission needs a saved conversation.', 400);
    try {
      await saveScopedConnectorToolApprovals(db, {
        ...conversationScope,
        userId,
        organizationId: processed.organizationId ?? null,
        approvals: reviewedApprovals,
        annotationsFor: (connectorId, toolName) =>
          mcpTools.find((tool) => tool.serverId === connectorId && tool.toolName === toolName)
            ?.annotations,
      });
    } catch (error) {
      logger.warn(
        { error, userId, runId: claim.checkpoint.runId },
        'Scoped tool permission could not be saved',
      );
      if (
        error instanceof ConnectorToolPermissionChangedError ||
        error instanceof ConnectorToolPermissionStaleError
      )
        return rejectScopedDecision(error.message, 409);
      return rejectScopedDecision(
        'This conversation permission could not be saved. Approve this call once instead.',
        503,
      );
    }
    await Promise.all(
      scopedPlan.scoped
        .filter((approval) => approval.scope === 'always')
        .map((approval) =>
          recordAuditEvent({
            userId,
            organizationId: processed.organizationId ?? null,
            request,
            eventType: 'connector_setting_changed',
            detail: {
              resourceType: 'connector',
              resourceId: approval.connectorId,
              connectorId: approval.connectorId,
              resourceName: approval.toolName,
              status: 'allow',
            },
          }),
        ),
    );
    try {
      connectorPermissions = scopeConnectorPermissionsToTurn(
        await loadConnectorToolPermissions(
          db,
          userId,
          processed.organizationId ?? null,
          conversationScope,
        ),
        {
          temporary: processed.conversationIsTemporary === true,
          disabledConnectorIds: processed.chatRequest.disabled_connector_ids,
        },
      );
      for (const approval of scopedPlan.scoped) {
        const name = claim.checkpoint.pendingToolCalls.find(
          (call) => call.id === approval.toolCallId,
        )!.qualifiedName;
        const confirmed =
          approval.scope === 'session'
            ? connectorPermissions.isSessionGranted?.(name, approval.riskTier) === true
            : connectorPermissions.levelFor(name) === 'allow' &&
              connectorPermissions.canRememberApproval?.(name) === true;
        if (!confirmed)
          return rejectScopedDecision(
            'The permissions were saved, but current policy no longer confirms them. Review the call again.',
            409,
          );
      }
    } catch (error) {
      logger.warn({ error, userId }, 'Saved tool permission could not be rechecked');
      return rejectScopedDecision(
        'The permissions were saved, but current policy could not be rechecked. Try again when permissions are available.',
        503,
      );
    }
  }

  // The person is answering in the run they started, so the turn is attended.
  const toolApprovalPolicy = turnToolApprovalPolicy(
    processed.toolApprovalPolicy ?? (await loadToolApprovalPolicy(db, userId)),
    processed.agentTurn,
    'attended',
  );

  // Allow for this task: the run remembers the tool until it ends. It is taken
  // only where the agent-capped level could let it run at all, and only for a
  // tool the person made no saved choice for.
  const taskToolNames: string[] = [];
  let taskToolGrants: ReadonlySet<string> = new Set();
  for (const approval of resumeFields.tool_approvals) {
    if (approval.decision !== TOOL_APPROVAL_TASK_DECISION) continue;
    const call = claim.checkpoint.pendingToolCalls.find(
      (pending) => pending.id === approval.tool_call_id,
    );
    const annotations = mcpTools.find(
      (tool) => tool.qualifiedName === call?.qualifiedName,
    )?.annotations;
    if (
      !call ||
      !runTaskGrantEligible(
        call.qualifiedName,
        toolRiskTier(call.qualifiedName, annotations),
        toolApprovalPolicy,
      ) ||
      connectorPermissions.isDenied(call.qualifiedName) ||
      connectorPermissions.levelFor(call.qualifiedName) !== undefined
    ) {
      return rejectScopedDecision(
        'This tool must be approved once under the current approval level.',
        400,
      );
    }
    taskToolNames.push(call.qualifiedName);
  }
  try {
    if (taskToolNames.length > 0) {
      await saveRunTaskToolGrants(db, {
        userId,
        runId: claim.checkpoint.runId,
        toolNames: taskToolNames,
      });
    }
    taskToolGrants = await loadRunTaskToolGrants(db, { userId, runId: claim.checkpoint.runId });
    connectorPermissions = withRunTaskToolGrants(
      connectorPermissions,
      taskToolGrants,
      toolApprovalPolicy,
    );
  } catch (error) {
    if (error instanceof RunTaskGrantRefusedError) return rejectScopedDecision(error.message, 409);
    logger.warn({ error, userId, runId: claim.checkpoint.runId }, 'Task grant could not be saved');
    return rejectScopedDecision(
      'This task permission could not be saved. Approve this call once instead.',
      503,
    );
  }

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
      const managedError =
        error instanceof ManagedUsageRequestError
          ? error
          : new ManagedUsageRequestError(
              'Managed usage billing is temporarily unavailable.',
              503,
              'billing_unavailable',
            );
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

  const blockedToolCallIds = new Set(
    claim.checkpoint.pendingToolCalls
      .filter((call) => connectorPermissions.isDenied(call.qualifiedName))
      .map((call) => call.id),
  );
  const enforcedApprovals = claim.approvals.map((approval) =>
    approval.decision === 'approved' && blockedToolCallIds.has(approval.toolCallId)
      ? { ...approval, decision: 'rejected' as const }
      : approval,
  );
  if (blockedToolCallIds.size > 0) {
    logger.warn(
      {
        userId,
        runId: claim.checkpoint.runId,
        blockedToolCalls: blockedToolCallIds.size,
      },
      'Tool approval overridden: the resumed tool is blocked by the user permission store',
    );
  }

  // The checkpoint froze the client's pre-substitution tool list, so a native
  // search the first leg withdrew returns unless it is withdrawn again here.
  processed.llmRequest.tools = substituteGatedWebSearchTool(processed.llmRequest.tools, {
    approvalRequired: !hostedToolRunsUnasked(
      toolApprovalPolicy,
      WEB_SEARCH_TOOL,
      processed.toolLockdown === true,
    ),
    genericBackendConfigured: webSearchBackendConfigured(),
  });

  // Transport, not authorization. Every gate above still stands (auth, managed
  // compute, organization policy, spend limit, the tenant-scoped checkpoint
  // claim, and the connector-permission override applied to
  // `enforcedApprovals`), and none of them are reachable from here. A
  // Workflow-platform outage, or an engaged AGI_DURABLE_INITIAL_TURNS
  // kill-switch, does not turn an authorized approval into a 503: the same
  // resume runs request-scoped instead, and only detachability is lost.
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
      ...(taskToolGrants.size > 0 ? { taskToolGrants: [...taskToolGrants] } : {}),
      onDurableUnavailable: 'inline',
      signal: resumeFields.detached ? new AbortController().signal : request.signal,
      completionReason: 'tool_loop_resume_completed',
      cancellationReason: 'client_cancelled_tool_loop_resume',
      hasConnectorTools: mcpTools.some((tool) => tool.origin === 'connector'),
      continuation: {
        eventSessionId: claim.checkpoint.sessionId,
        eventTurnId: claim.checkpoint.turnId,
        initialEventSequence: claim.checkpoint.nextEventSequence,
        initialCompletedSteps: claim.checkpoint.completedSteps,
        invocationContinuation: false,
        resume: {
          approvals: enforcedApprovals,
          ...cloudComputerActionsFor(claim.checkpoint.pendingToolCalls, enforcedApprovals),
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
    // 'inline'` already absorbed a Workflow-platform failure. The lease is released so the approval stays claimable and the user
    // can retry rather than being stranded.
    logger.error(
      { error, userId, requestId: processed.requestId, runId: claim.checkpoint.runId },
      'Approval continuation could not be started on either transport',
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

  const conversationId = processed.conversationIsTemporary
    ? undefined
    : processed.chatRequest.conversation_id;
  const toolNames = new Map(
    claim.checkpoint.pendingToolCalls.map((call) => [call.id, call.qualifiedName]),
  );
  await Promise.all(
    enforcedApprovals.map((approval) =>
      recordAuditEvent({
        userId,
        organizationId: processed.organizationId ?? null,
        eventType: 'tool_approval_decided',
        request,
        surface: resolveAuthenticatedSurface(request, authResult),
        detail: {
          resourceType: 'tool',
          resourceId: claim.checkpoint.runId,
          resourceName: toolNames.get(approval.toolCallId),
          status: approval.decision,
          ...(conversationId ? { conversationId } : {}),
        },
      }),
    ),
  );

  const streamHeaders: Record<string, string> = {
    ...SSE_RESPONSE_HEADERS,
    'X-AGI-Tool-Loop': 'resume',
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
  if (processed.chatRequest.model) {
    streamHeaders['X-AGI-Resolved-Model'] = processed.chatRequest.model;
  }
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
        'Detached approval resume stream ended with an error',
      );
    });
    slotHold.holdUntil(drained);
    after(() => drained);
    return new NextResponse(withSseHeartbeat(clientBranch), { headers: streamHeaders });
  }
  return new NextResponse(withSseHeartbeat(body), { headers: streamHeaders });
}

async function admitAndDispatchApproval(request: NextRequest): Promise<NextResponse | Response> {
  const authResult = await runAuthGate(request);
  if (!authResult.ok) return authResult.response;

  return withManagedTurnSlot(
    { userId: authResult.userId, planTier: authResult.subscription.plan_tier },
    (slotHold) => handleToolApproval(request, authResult, slotHold),
  );
}

export const POST = withCorsRoute(withErrorHandler(admitAndDispatchApproval));

export function OPTIONS(request: NextRequest) {
  return (
    handleCorsPreflightRequest(request) ??
    new NextResponse(null, { status: 204, headers: getSecurityHeaders() })
  );
}

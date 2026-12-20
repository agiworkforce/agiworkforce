import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';
import { isFreeBillingPlanTier, type ResolvedWorkspaceControls } from '@agiworkforce/types';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { connectorsAllowedForTurn } from '@/lib/connectors/connector-capability';
import { getSecurityHeaders } from '@/lib/cors';
import { logger } from '@/lib/logger';
import {
  buildManagedComputeGateResponse,
  buildOrganizationPolicyGateResponse,
  buildSpendLimitGateResponse,
  resolveWorkspaceControlsForRequest,
} from '@/lib/managed-compute-gate';
import { transitionCloudAgentRun } from '@/lib/services/cloud-agent-run-service';
import type { PolicySurface } from '@/lib/services/organization-policy-evaluator';
import { getCustomRemoteMcpLimit } from '@/lib/services/free-plan-entitlements';
import {
  finalizeManagedUsageRequest,
  managedUsageFailure,
  markManagedUsageProviderStarted,
  type ManagedUsageRequestReservation,
} from '@/lib/services/managed-usage-request-service';
import { loadUserConnectorToolDefs } from '@/lib/user-connector-tools';
import { substituteGatedWebSearchTool } from '@/lib/web-search/required-search';
import { WEB_SEARCH_TOOL, webSearchBackendConfigured } from '@/lib/web-search/web-search-tool';
import {
  runCloudAgentTurn,
  type CloudAgentTurnTransport,
  type RunCloudAgentTurnInput,
} from '@/lib/workflows/start-cloud-agent-workflow';

import type { AuthGateSuccess } from './auth-gate';
import {
  loadConnectorToolPermissions,
  scopeConnectorPermissionsToTurn,
} from './connector-tool-permissions';
import { managedConversationGrantScope } from './connector-tool-session-grants';
import {
  processRequest,
  type ProcessRequestOptions,
  type ProcessedRequest,
} from './request-processor';
import { resolveAuthenticatedSurface } from './request-surface';
import { settleRefusedFreeTrial } from './settle-refused-free-trial';
import {
  hostedToolRunsUnasked,
  loadToolApprovalPolicy,
  turnToolApprovalPolicy,
  type ToolApprovalAttendance,
} from './tool-approval-policy';
import { loadMcpToolDefs } from './tool-loop';

/**
 * The managed gates every turn passes before anything is reserved or claimed:
 * the managed-compute access policy, the organization's policy and the spend
 * limit. A response means the person may not start a turn now.
 */
export async function gateAgentTurn(
  request: NextRequest,
  authResult: AuthGateSuccess,
  /**
   * Who is asking, when the credential cannot say: a turn the server starts holds no token, so
   * its surface resolves to `unknown` and a workspace client allow-list would refuse it
   * (WEB-SURFACE-ALLOWLIST-UNKNOWN-01).
   */
  surface: PolicySurface = resolveAuthenticatedSurface(request, authResult),
): Promise<NextResponse | Response | null> {
  const { subscription } = authResult;
  const gateContext = {
    provider: 'managed',
    model: 'chat-completions',
    feature: 'llm_v1_chat_completions',
    isFreeTrial:
      !subscription ||
      !subscription.plan_tier ||
      isFreeBillingPlanTier(subscription.plan_tier.toLowerCase()),
  };
  return (
    buildManagedComputeGateResponse(request, gateContext, getSecurityHeaders()) ??
    (await buildOrganizationPolicyGateResponse(
      authResult.userId,
      request,
      { ...gateContext, surface },
      getSecurityHeaders(),
    )) ??
    (await buildSpendLimitGateResponse(authResult.userId))
  );
}

export interface AgentTurnPreparation {
  /** The request request processing reads: the person's headers and the turn's body. */
  request: NextRequest;
  options: Omit<ProcessRequestOptions, 'workspaceControls' | 'attendance'>;
}

export interface AgentTurnStartInput {
  request: NextRequest;
  authResult: AuthGateSuccess;
  db: DatabaseAdapter;
  attendance: ToolApprovalAttendance;
  /** Builds what request processing reads, once the workspace controls are known. */
  prepare: (
    controls: ResolvedWorkspaceControls | null,
  ) => Promise<AgentTurnPreparation | { response: NextResponse | Response }>;
  /** Runs on the processed request before tools are discovered, as a resumed turn restores its checkpoint. */
  afterProcess?: (processed: ProcessedRequest) => void;
  /** The run the turn belongs to: an existing one, or a new one admitted for the thread. */
  run: (processed: ProcessedRequest) => Promise<{ runId: string } | { busy: true }>;
  /** Close a run this turn created when the turn cannot be started; a resumed run is not closed. */
  closeRunOnStartFailure: boolean;
  /** How the turn runs and settles. */
  turn: Pick<
    RunCloudAgentTurnInput,
    | 'onDurableUnavailable'
    | 'signal'
    | 'completionReason'
    | 'cancellationReason'
    | 'continuation'
    | 'predecessorApproval'
  >;
  /** Called whenever the turn is refused after the caller took something, such as a checkpoint lease. */
  onRefused: () => Promise<void>;
  /** Names the turn in the log when it cannot be started. */
  logContext: string;
}

export type AgentTurnStart =
  | { ok: true; processed: ProcessedRequest; runId: string; turn: CloudAgentTurnTransport }
  | {
      ok: false;
      reason: 'refused' | 'busy' | 'unavailable';
      response: NextResponse | Response;
    };

async function releaseReservation(
  managedUsage: ManagedUsageRequestReservation | undefined,
  reason: string,
): Promise<void> {
  if (!managedUsage) return;
  await finalizeManagedUsageRequest({
    ...managedUsage,
    outcome: 'failed',
    actualCostCents: 0,
    usage: { reason },
  }).catch(() => undefined);
}

/**
 * The one way an agent turn that does not come straight from a chat request is
 * started: a paused run resuming and the turn that carries on when the person
 * hands the cloud computer back. Workspace controls, request processing, tool
 * discovery, the tool approval level, the managed reservation and the run's
 * execution are the same for both, so a change to any of them reaches both.
 *
 * Whatever is taken before a refusal is given back here: the reservation, a
 * free trial and, through `onRefused`, the caller's own claim.
 */
export async function startAgentTurn(input: AgentTurnStartInput): Promise<AgentTurnStart> {
  const { request, authResult, db } = input;
  const { userId } = authResult;

  const controls = await resolveWorkspaceControlsForRequest(userId, request, getSecurityHeaders());
  if (!controls.ok) {
    await input.onRefused();
    return { ok: false, reason: 'refused', response: controls.response };
  }
  const prepared = await input.prepare(controls.controls);
  if ('response' in prepared) {
    await input.onRefused();
    return { ok: false, reason: 'refused', response: prepared.response };
  }

  const processResult = await processRequest(prepared.request, authResult, {
    ...prepared.options,
    workspaceControls: controls.controls,
    // Attended is what request processing assumes, so only the other is said.
    ...(input.attendance === 'unattended' ? { attendance: input.attendance } : {}),
  });
  if (!processResult.ok) {
    await input.onRefused();
    return { ok: false, reason: 'refused', response: processResult.response };
  }
  const processed = processResult;
  input.afterProcess?.(processed);

  const refuse = async (reason: string): Promise<void> => {
    await releaseReservation(processed.managedUsage, reason);
    await settleRefusedFreeTrial(processed, reason);
    await input.onRefused();
  };

  let discovery;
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
            customConnectorLimit: getCustomRemoteMcpLimit(processed.subscriptionTier) ?? undefined,
            planTier: processed.subscriptionTier,
            organizationId: processed.organizationId,
            allowSelective: !processed.agentTurn,
            isToolDenied: permissions.isConnectorToolDenied,
            isConnectorDenied: permissions.isConnectorDenied,
            googleUserDataRouted: processed.googleUserData === true,
          })
        : Promise.resolve([]),
    ]);
    discovery = { mcpTools: [...operatorTools, ...connectorTools], permissions };
  } catch (error) {
    await refuse('tool_discovery_failed');
    throw error;
  }

  const toolApprovalPolicy = turnToolApprovalPolicy(
    processed.toolApprovalPolicy ?? (await loadToolApprovalPolicy(db, userId)),
    processed.agentTurn,
    input.attendance,
  );
  // A native search the first leg withdrew returns unless it is withdrawn again.
  processed.llmRequest.tools = substituteGatedWebSearchTool(processed.llmRequest.tools, {
    approvalRequired: !hostedToolRunsUnasked(
      toolApprovalPolicy,
      WEB_SEARCH_TOOL,
      processed.toolLockdown === true,
    ),
    genericBackendConfigured: webSearchBackendConfigured(),
  });

  const run = await input.run(processed);
  if ('busy' in run) {
    await refuse('conversation_run_in_progress');
    return {
      ok: false,
      reason: 'busy',
      response: NextResponse.json(
        {
          error: {
            message: 'This conversation already has a response in progress.',
            type: 'invalid_request_error',
            code: 'conversation_run_in_progress',
          },
        },
        { status: 409, headers: getSecurityHeaders() },
      ),
    };
  }

  if (processed.managedUsage) {
    try {
      await markManagedUsageProviderStarted(processed.managedUsage);
    } catch (error) {
      await refuse('provider_start_failed');
      const managedError = managedUsageFailure(error, { phase: 'provider_start_mark', userId });
      return {
        ok: false,
        reason: 'unavailable',
        response: NextResponse.json(
          {
            error: {
              message: managedError.message,
              type: 'invalid_request_error',
              code: managedError.code,
              contract_version: managedError.contractVersion,
            },
          },
          { status: managedError.status, headers: getSecurityHeaders() },
        ),
      };
    }
  }

  try {
    const turn = await runCloudAgentTurn({
      db,
      runId: run.runId,
      userId,
      processed,
      mcpTools: discovery.mcpTools,
      approvalMode: 'manual',
      toolApprovalPolicy,
      connectorPermissions: discovery.permissions,
      hasConnectorTools: discovery.mcpTools.some((tool) => tool.origin === 'connector'),
      ...input.turn,
    });
    return { ok: true, processed, runId: run.runId, turn };
  } catch (error) {
    if (input.closeRunOnStartFailure) {
      await transitionCloudAgentRun(db, { userId, runId: run.runId, state: 'failed' }).catch(
        () => undefined,
      );
    }
    await refuse('workflow_start_failed');
    logger.error(
      { error, userId, requestId: processed.requestId, runId: run.runId },
      `${input.logContext} could not be started on either transport`,
    );
    return {
      ok: false,
      reason: 'unavailable',
      response: NextResponse.json(
        {
          error: {
            message: 'Agent continuation is temporarily unavailable.',
            type: 'server_error',
            code: 'agent_workflow_unavailable',
          },
        },
        { status: 503, headers: getSecurityHeaders() },
      ),
    };
  }
}

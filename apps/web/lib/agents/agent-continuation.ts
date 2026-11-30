import 'server-only';

import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { getDefaultAutoRoutingProfile, isFreeBillingPlanTier } from '@agiworkforce/types';

import { runAuthGate } from '@/app/api/llm/v1/chat/completions/lib/auth-gate';
import { connectorsAllowedForTurn } from '@/lib/connectors/connector-capability';
import { admitConversationTurn } from '@/app/api/llm/v1/chat/completions/lib/conversation-turn-admission';
import {
  loadConnectorToolPermissions,
  scopeConnectorPermissionsToTurn,
} from '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions';
import { managedConversationGrantScope } from '@/app/api/llm/v1/chat/completions/lib/connector-tool-session-grants';
import { processRequest } from '@/app/api/llm/v1/chat/completions/lib/request-processor';
import { resolveAuthenticatedSurface } from '@/app/api/llm/v1/chat/completions/lib/request-surface';
import { settleRefusedFreeTrial } from '@/app/api/llm/v1/chat/completions/lib/settle-refused-free-trial';
import {
  hostedToolRunsUnasked,
  loadToolApprovalPolicy,
  turnToolApprovalPolicy,
} from '@/app/api/llm/v1/chat/completions/lib/tool-approval-policy';
import { loadMcpToolDefs } from '@/app/api/llm/v1/chat/completions/lib/tool-loop';
import { withManagedTurnSlot } from '@/app/api/llm/v1/chat/completions/lib/turn-slot';
import { getSecurityHeaders } from '@/lib/cors';
import { logger } from '@/lib/logger';
import {
  buildManagedComputeGateResponse,
  buildOrganizationPolicyGateResponse,
  buildSpendLimitGateResponse,
  resolveWorkspaceControlsForRequest,
} from '@/lib/managed-compute-gate';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { transitionCloudAgentRun } from '@/lib/services/cloud-agent-run-service';
import { readAgentThread } from '@/lib/services/custom-agent-service';
import { getCustomRemoteMcpLimit } from '@/lib/services/free-plan-entitlements';
import {
  finalizeManagedUsageRequest,
  markManagedUsageProviderStarted,
} from '@/lib/services/managed-usage-request-service';
import { loadUserConnectorToolDefs } from '@/lib/user-connector-tools';
import { startCloudAgentWorkflowExecution } from '@/lib/workflows/start-cloud-agent-workflow';
import { substituteGatedWebSearchTool } from '@/lib/web-search/required-search';
import { WEB_SEARCH_TOOL, webSearchBackendConfigured } from '@/lib/web-search/web-search-tool';

/**
 * What the model reads when control comes back. It is the platform speaking,
 * not the person: it is sent only to the model, in this turn's context, and is
 * never saved as a message in the thread.
 */
export const COMPUTER_HANDOVER_NOTICE =
  '[Automatic notice from the cloud computer. The person did not type this.] The person has handed the cloud computer back to you. Whatever they did there is on the screen now. Take a fresh screenshot before your next step, then carry on with the task you were working on.';

const HISTORY_MESSAGES = 40;
const HISTORY_MESSAGE_CHARS = 8_000;

export type AgentContinuationResult =
  | { started: true; runId: string }
  | { started: false; reason: 'no-thread' | 'busy' | 'refused' | 'unavailable' };

interface HistoryRow {
  id: string;
  role: string;
  content: string | null;
}

/**
 * Starts the turn that carries on after the person hands the cloud computer
 * back, in that agent's own thread. It runs the same composition as resuming a
 * paused run (the person's gates, request processing, tool discovery, the
 * managed reservation) and then the durable primitive and nothing else: the
 * turn must outlive this request, which a request-scoped fallback cannot.
 * `request` is the person's own request, so a run is only ever started for
 * someone who is signed in and passes the same checks as any turn.
 */
export async function startAgentContinuation(input: {
  request: NextRequest;
  agentId: string;
}): Promise<AgentContinuationResult> {
  const authResult = await runAuthGate(input.request);
  if (!authResult.ok) return { started: false, reason: 'refused' };
  // The plan's ceiling on concurrent turns decides whether this one may start.
  // The slot is held for the length of this call, not of the turn: nobody reads
  // the turn's stream here, so there is no response to hand the slot to.
  let outcome: AgentContinuationResult = { started: false, reason: 'busy' };
  await withManagedTurnSlot(
    { userId: authResult.userId, planTier: authResult.subscription.plan_tier },
    async () => {
      outcome = await start(input.request, authResult, input.agentId);
      return new Response(null, { status: 204 });
    },
  );
  return outcome;
}

async function start(
  request: NextRequest,
  authResult: Extract<Awaited<ReturnType<typeof runAuthGate>>, { ok: true }>,
  agentId: string,
): Promise<AgentContinuationResult> {
  const { userId, subscription } = authResult;
  const { db } = await getUserScopedDb(request);

  const thread = await readAgentThread(db, agentId, userId);
  if (!thread) return { started: false, reason: 'no-thread' };
  const conversationId = thread.conversationId;

  const securityHeaders = getSecurityHeaders();
  const gateContext = {
    provider: 'managed',
    model: 'chat-completions',
    feature: 'llm_v1_chat_completions',
    isFreeTrial:
      !subscription ||
      !subscription.plan_tier ||
      isFreeBillingPlanTier(subscription.plan_tier.toLowerCase()),
  };
  const refusedByGate =
    buildManagedComputeGateResponse(request, gateContext, securityHeaders) ??
    (await buildOrganizationPolicyGateResponse(
      userId,
      request,
      { ...gateContext, surface: resolveAuthenticatedSurface(request, authResult) },
      securityHeaders,
    )) ??
    (await buildSpendLimitGateResponse(userId));
  if (refusedByGate) return { started: false, reason: 'refused' };

  const workspaceControls = await resolveWorkspaceControlsForRequest(
    userId,
    request,
    securityHeaders,
  );
  if (!workspaceControls.ok) return { started: false, reason: 'refused' };

  const rows = await db.query<HistoryRow>(
    `select id, role, content
       from public.web_messages
      where conversation_id = $1::uuid
        and role in ('user', 'assistant')
      order by created_at desc
      limit $2`,
    [conversationId, HISTORY_MESSAGES],
  );
  const history = rows.reverse();
  const leaf = history.at(-1)?.id;

  const synthetic = new NextRequest(request.url, {
    method: 'POST',
    headers: (() => {
      const headers = new Headers(request.headers);
      headers.delete('content-length');
      headers.set('content-type', 'application/json');
      headers.set('idempotency-key', randomUUID());
      return headers;
    })(),
    body: JSON.stringify({
      model: getDefaultAutoRoutingProfile().id,
      stream: true,
      conversation_id: conversationId,
      assistant_message_id: randomUUID(),
      ...(leaf ? { assistant_parent_id: leaf } : {}),
      messages: [
        ...history
          .filter((row) => (row.content ?? '').length > 0)
          .map((row) => ({
            role: row.role as 'user' | 'assistant',
            content: (row.content ?? '').slice(0, HISTORY_MESSAGE_CHARS),
          })),
        { role: 'user', content: COMPUTER_HANDOVER_NOTICE },
      ],
    }),
  });

  const processed = await processRequest(synthetic, authResult, {
    workspaceControls: workspaceControls.controls,
    attendance: 'unattended',
  });
  if (!processed.ok) return { started: false, reason: 'refused' };

  const release = async (reason: string): Promise<void> => {
    if (processed.managedUsage) {
      await finalizeManagedUsageRequest({
        ...processed.managedUsage,
        outcome: 'failed',
        actualCostCents: 0,
        usage: { reason },
      }).catch(() => undefined);
    }
    await settleRefusedFreeTrial(processed, reason);
  };

  let mcpTools;
  let connectorPermissions;
  try {
    connectorPermissions = scopeConnectorPermissionsToTurn(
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
            isToolDenied: connectorPermissions.isConnectorToolDenied,
            isConnectorDenied: connectorPermissions.isConnectorDenied,
            googleUserDataRouted: processed.googleUserData === true,
          })
        : Promise.resolve([]),
    ]);
    mcpTools = [...operatorTools, ...connectorTools];
  } catch (error) {
    logger.error({ error, userId, agentId }, '[agent-continuation] tool discovery failed');
    await release('tool_discovery_failed');
    return { started: false, reason: 'unavailable' };
  }

  // Nobody is known to be reading: an agent with no level of its own asks
  // before changes, whatever the account allows.
  const toolApprovalPolicy = turnToolApprovalPolicy(
    processed.toolApprovalPolicy ?? (await loadToolApprovalPolicy(db, userId)),
    processed.agentTurn,
    'unattended',
  );
  processed.llmRequest.tools = substituteGatedWebSearchTool(processed.llmRequest.tools, {
    approvalRequired: !hostedToolRunsUnasked(
      toolApprovalPolicy,
      WEB_SEARCH_TOOL,
      processed.toolLockdown === true,
    ),
    genericBackendConfigured: webSearchBackendConfigured(),
  });

  const admission = await admitConversationTurn(db, {
    userId,
    requestId: processed.requestId,
    conversationId,
    originSurface: 'api',
    workMode: 'chat',
    provider: processed.provider,
    model: processed.chatRequest.model,
  });
  if (!admission.admitted) {
    await release('conversation_run_in_progress');
    return { started: false, reason: 'busy' };
  }
  const { run } = admission;

  try {
    if (processed.managedUsage) await markManagedUsageProviderStarted(processed.managedUsage);
    const workflow = await startCloudAgentWorkflowExecution({
      db,
      runId: run.id,
      userId,
      processed,
      mcpTools,
      approvalMode: 'manual',
      toolApprovalPolicy,
      connectorPermissions,
    });
    // The workflow carries the turn; nobody reads its stream here.
    await workflow.readable.cancel().catch(() => undefined);
    return { started: true, runId: run.id };
  } catch (error) {
    logger.error(
      { error, userId, agentId, runId: run.id },
      '[agent-continuation] the turn could not be started durably',
    );
    await transitionCloudAgentRun(db, { userId, runId: run.id, state: 'failed' }).catch(
      () => undefined,
    );
    await release('workflow_start_failed');
    return { started: false, reason: 'unavailable' };
  }
}

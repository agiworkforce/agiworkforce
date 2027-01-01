import { withCloudAgentRunCancellation } from '@/lib/services/cloud-agent-run-cancellation';
import 'server-only';
import { addResearchOfferHeader } from '@/lib/research-offer';
import { agentAllowsConnector } from '@/lib/agents/agent-turn-config';

import { NextRequest, NextResponse, after } from 'next/server';
import { withErrorHandler } from '@/lib/error-handler';
import { withAdmittedRateLimitHeaders } from '@/lib/rate-limit-headers';
import { logger } from '@/lib/logger';
import { classifyError } from '@agiworkforce/provider-runtime';
import {
  handleCorsPreflightRequest,
  getSecurityHeaders,
  getCorsHeaders,
  withCorsRoute,
} from '@/lib/cors';
import { addFallbackReasonHeader, addModelEscalationHeaders } from '@/lib/chat-fallback-reason';
import { addAppliedEffortHeaders } from '@agiworkforce/types';
import { addSecretRedactionNoticeHeader } from '@agiworkforce/cloud-contracts';
import { addContextWindowNoticeHeader } from '@agiworkforce/cloud-contracts';
import { addAttachmentTruncationHeader } from '@agiworkforce/cloud-contracts';
import { addProjectSourcesHeader } from '@/lib/chat-project-sources';
import { addRouteLaneHeader } from '@/lib/services/free-lane/plan';
import { addConnectorOfferHeader } from '@/lib/connectors/connector-offer-header';
import { connectorOfferForTurn } from '@/lib/connectors/connector-offer';
import { addWorkModeHeaders } from './lib/turn-work-mode';
import { observeFreeLaneAttemptFailure } from '@/lib/services/free-lane/runtime-state-service';
import { recordResilienceObservation, resolveFailoverBreakerView } from './lib/route-breaker';
import {
  buildManagedComputeGateResponse,
  buildOrganizationPolicyGateResponse,
  resolveWorkspaceControlsForRequest,
  buildSpendLimitGateResponse,
} from '@/lib/managed-compute-gate';
import { resolveAuthenticatedSurface } from './lib/request-surface';
import { connectorUnavailableOnSurface } from '@/lib/connectors/plaid-config';
import { runAuthGate, type AuthGateSuccess } from './lib/auth-gate';
import { managedTurnSlotExhaustedResponse, withManagedTurnSlot } from './lib/turn-slot';
import {
  processRequest,
  type ProcessedRequest,
  type ReplacedTurnRefusal,
} from './lib/request-processor';
import {
  applySecretHandlingToRequest,
  applySecretHandlingToTexts,
} from './lib/secret-handling-gate';
import { buildAdapterStreamResponse } from './lib/stream-transform';
import { buildNonStreamResponse, buildUpstreamErrorResponse } from './lib/response-builder';
import { runToolLoop, loadMcpToolDefs } from './lib/tool-loop';
import {
  loadUserConnectorToolCatalog,
  makeUserConnectorExecutor,
} from '@/lib/user-connector-tools';
import {
  extractUserQuery,
  researchToolsOffered,
  runResearchLoop,
  type ProposedResearchPlan,
} from './lib/research-loop';
import { searchResearchFileSources } from '@/lib/services/research-file-source-service';
import { buildResearchRunOptions, scopeResearchConnectors } from './lib/research-run-options';
import type { PersistedResearchReport } from '@/lib/services/research-report-service';
import { buildManagedAgentStream } from './lib/managed-agent-stream';
import { buildApprovalCheckpointRequest } from './lib/approval-checkpoint-request';
import { classifyToolLoopInputs, withoutAnswerUiTool } from './lib/tool-loop-routing';
import { createObservedProviderUsage } from '@/lib/services/managed-usage-accounting-service';
import {
  firstTokenDeadlineMs,
  firstTokenDeadlinesFor,
  unreadSilenceMs,
  hasFirstTokenBudgetLeft,
  startProviderStreamWithinTurnDeadlines,
} from './lib/provider-deadlines';
import { canPersistAssistantTurn } from './lib/assistant-turn-persistence';
import { recordFailedTurn } from './lib/failed-turn-record';
import { isStructuredSafetyStop } from './lib/turn-completeness';
import { ADAPTER_PROVIDERS } from './lib/adapter-providers';
import { drainToLlmResponse } from './lib/adapter-response';
import { createUsageAccumulator } from './lib/adapter-usage';
import { settleUndeliveredCall, usageOfUngivenAnswer } from './lib/undelivered-call';
import { createFailoverPlan, FIRST_PROVIDER_STEP } from './lib/managed-failover';
import { handOverCreditCall } from '@/lib/services/credit-call-life';
import { coverSingleCall, refusalForRun } from './lib/run-hold';
import { buildCpstUsageFields } from '@/lib/cpst-telemetry';
import { SSE_RESPONSE_HEADERS, withSseHeartbeat } from './lib/sse-heartbeat';
import {
  CHAT_TOOL_LOOP_BUDGET_MS,
  PROVIDER_STREAM_DEADLINE_MS,
  nestedDeadlineMs,
} from '@/lib/deadline-policy';
import { getRun } from 'workflow/api';
import {
  CloudAgentWorkflowUncertainStartError,
  handOverStalledCloudAgentWorkflow,
  startCloudAgentWorkflowExecution,
} from '@/lib/workflows/start-cloud-agent-workflow';
import { CloudAgentCapabilityRefusedError } from '@/lib/workflows/cloud-agent-capability-refusal';
import {
  boundDurableTurnStream,
  buildRunDetachedStream,
} from '@/lib/workflows/durable-stream-bounds';
import {
  claimDurableStreamWithinBudget,
  claimLiveDurableStream,
  isDurableFirstEventBudgetCoolingDown,
  isDurableTransportCoolingDown,
  resolveDurableFirstEventBudgetMs,
  DURABLE_FIRST_EVENT_BUDGET_EVENT,
} from '@/lib/workflows/durable-stream-liveness';

class DurableStreamStalledError extends Error {
  readonly budgetExceeded: boolean;

  constructor(budgetExceeded: boolean) {
    super(
      budgetExceeded
        ? 'Durable workflow stream produced no first event within the chat first-byte budget'
        : 'Durable workflow stream produced no first event before the liveness timeout',
    );
    this.name = 'DurableStreamStalledError';
    this.budgetExceeded = budgetExceeded;
  }
}
import { CloudAgentWorkflowBillingUnavailableError } from '@/lib/workflows/cloud-agent-workflow-input';
import { areDurableInitialTurnsEnabled } from '@/lib/workflows/durable-initial-turns';
import {
  connectorToolNames,
  createCloudAgentToolPermissionGate,
} from '@/lib/workflows/cloud-agent-tool-permission-gate';
import {
  EMPTY_CONNECTOR_TOOL_PERMISSIONS,
  loadConnectorToolPermissions,
  scopeConnectorPermissionsToTurn,
} from './lib/connector-tool-permissions';
import { managedConversationGrantScope } from './lib/connector-tool-session-grants';
import { recordAnsweringRun } from '@/app/api/chat/conversations/[id]/messages/lib/message-thread';
import {
  addAgentRunHeaders,
  conversationRunConflict,
  QUESTION_NOT_SAVED,
  readRefusedQuestion,
  type RefusedQuestion,
} from './lib/conversation-run-conflict';
import {
  admitConversationTurn,
  admitRunlessTurn,
  findRunningChat,
} from './lib/conversation-turn-admission';
import { giveUpEarlierTurn, untilEarlierTurnGivenUp } from './lib/replaced-turn';
import { turnRefusalResponse, usageRefusalReply } from './lib/turn-refusal-reply';
import { refusalNamingRunningAnswer } from './lib/turn-place-refusal';
import { requestCancelledResponse } from './lib/request-cancelled';
import {
  hostedToolRunsUnasked,
  loadTurnToolPermissions,
  turnToolApprovalPolicy,
} from './lib/tool-approval-policy';
import { DEFAULT_TOOL_APPROVAL_POLICY } from '@shared/types/toolApprovalPolicy';
import { substituteGatedWebSearchTool } from '@/lib/web-search/required-search';
import { WEB_SEARCH_TOOL, webSearchBackendConfigured } from '@/lib/web-search/web-search-tool';
import type { StreamChunk } from '@agiworkforce/types';
import { getModelMetadataById, isFreeBillingPlanTier } from '@agiworkforce/types';
import { connectorsAllowedForTurn } from '@/lib/connectors/connector-capability';
import {
  ManagedUsageRequestError,
  finalizeManagedUsageRequest,
  managedUsageFailure,
  markManagedUsageProviderStarted,
} from '@/lib/services/managed-usage-request-service';
import { isManagedUsageIdempotencyKey } from '@/lib/services/managed-usage-key-format';
import { getCustomRemoteMcpLimit } from '@/lib/services/free-plan-entitlements';
import {
  findActiveCloudAgentRunForConversation,
  isCloudAgentRunCancellationRequested,
  saveCloudAgentApprovalCheckpoint,
  saveCloudAgentCallerCheckpoint,
  saveCloudAgentDeviceCheckpoint,
  saveCloudAgentInputCheckpoint,
  takeCloudAgentRunSteers,
  transitionCloudAgentRun,
} from '@/lib/services/cloud-agent-run-service';
import type {
  CloudAgentOriginSurface,
  CloudAgentRun,
  CloudAgentWorkMode,
} from '@agiworkforce/cloud-contracts';
import { getVerifiedBearerUserScopedDb } from '@/lib/server/rls-db';
import { runWithPhaseTimer, timePhase } from '@/lib/observability/phase-timer';
import { annotateActiveSpan, withSpan } from '@/lib/observability/span';
import { OBSERVABILITY_ATTRIBUTE } from '@/lib/observability/attributes';
import { recordFailure } from '@/lib/observability/metrics';
import { CHAT_TURN_PHASE, CHAT_TURN_SPAN } from './lib/turn-phases';
import {
  createTurnTiming,
  currentTurnTiming,
  markTurnTiming,
  runWithTurnTiming,
  TURN_TIMING_SEGMENT,
} from './lib/turn-timing';
import { createTurnTimingReporter, type TurnTimingReporter } from './lib/turn-timing-report';
import type { CloudChatSurface } from '@/lib/free-chat-surface-policy';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { recordManagedAutoMemoryTurn } from '@/lib/services/managed-auto-memory-service';
import { settleFreeTrialRequest } from '@/lib/services/free-trial-service';
import { servedOnIsolatedPromotionCredential } from '@/lib/server/free-model-promotion';
import { mcpSkillsForTurn, offerMcpSkillsToTurn } from './lib/mcp-skill-offer';
import { offerCodeModeToTurn } from './lib/code-mode-offer';

/** Current Vercel Hobby maximum for the request-scoped managed agent stream. */
export const maxDuration = 300;

/**
 * OpenAI-compatible Chat Completions API
 * Endpoint: POST /v1/chat/completions (via api.agiworkforce.com)
 *
 * Routes to 10+ LLM providers based on model. Auth: Clerk JWT. Billing: cloud credits.
 * Service modules: auth-gate | request-processor | stream-transform | response-builder
 *
 * Agentic extension: every AGI Work stream enters the managed tool-loop driver,
 * including turns that begin without an explicit tool. Normal chat enters that
 * loop only when MCP/platform tools are present. Run state and canonical events
 * are journaled durably either way.
 *
 * Transport: a turn that holds a free-tier or managed reservation starts on the Vercel
 * Workflow transport unless the `AGI_DURABLE_INITIAL_TURNS` kill-switch is
 * engaged, so the run outlives the request that started it, the client can
 * disconnect and later reattach through the run journal, and its approvals stay
 * claimable from any surface. An engaged kill-switch, a turn with no reservation and a
 * workflow that fails to start use the request-scoped inline stream, which
 * emits the identical SSE wire.
 * The approval_mode query parameter controls gating: ?approval_mode=auto skips
 * the per-tool prompt; the default 'manual' persists a signed checkpoint before
 * emitting x_tool_approval_request events.
 *
 * Provider dispatch, for the standard (non-agentic) paths below: every provider
 * `processed.provider` can resolve to goes through a `packages/ai/providers/*`
 * adapter listed in `ADAPTER_PROVIDERS` (./lib/adapter-providers.ts); an
 * unlisted provider id is an explicit unsupported-provider failure.
 * The agentic tool-loop path (MCP/E2B, `runToolLoop`) shares the SAME
 * `ADAPTER_PROVIDERS` table via its own table-driven per-step dispatch, see
 * tool-loop-anthropic.ts.
 */

/**
 * A provider that refuses the input with a typed policy error throws at the
 * first-chunk peek, before any content. That is the same block a refusal
 * finish carries, so it is restated as one and the stream transform owns the
 * rest: the declined sentence on a chat surface's first leg, the refusal finish
 * on a Continue, and either way settled as a block (reported usage billed, none
 * releases the hold, never marked delivered, no auto-memory).
 */
async function* providerBlockedBeforeContent(code: string): AsyncGenerator<StreamChunk> {
  yield { type: 'stop', reason: 'refusal', providerFinishReason: code };
}

async function refundFailedReservation(
  userId: string,
  processed: ProcessedRequest,
  reason: 'streaming_failure' | 'request_failure',
  errorClass?: string,
): Promise<void> {
  if (processed.freeTrial) {
    await settleFreeTrialRequest({
      reservation: processed.freeTrial,
      outcome: 'failed',
      attempt: { outcome: 'failed', errorClass },
    });
    return;
  }

  if (processed.managedUsage) {
    try {
      await finalizeManagedUsageRequest({
        ...processed.managedUsage,
        outcome: 'failed',
        attempt: { outcome: 'failed', errorClass },
        actualCostCents: 0,
        // CPST Stage-0 telemetry, MANAGED CLOUD ONLY
        // (docs/architecture/execution-plan-contract.md §4.3).
        // This is the one unambiguous terminal failure signal on the web path:
        // the attempt died and its reservation is being released, so the task
        // did not succeed. Additive keys only; the release contract itself is
        // untouched.
        usage: { reason, ...buildCpstUsageFields(processed, { billingOutcome: 'failed' }) },
      });
    } catch (settlementError) {
      logger.error(
        {
          event: 'managed_chat_release_unrecorded',
          error: settlementError,
          userId,
          requestId: processed.requestId,
        },
        'Managed chat reservation release could not be persisted',
      );
    }
    return;
  }

  throw new ManagedUsageRequestError(
    'Managed usage reservation is missing.',
    503,
    'billing_protocol_error',
  );
}

function resolveAgentOriginSurface(surface: CloudChatSurface): CloudAgentOriginSurface {
  return surface === 'unknown' ? 'api' : surface;
}

// The turn is held by a run that is still going, as with a conversation run
// conflict. A 5xx here was resent by the CLI with a new Idempotency-Key, which
// starts the turn a second time when no conversation id ties it to this run.
const DURABLE_TURN_UNREACHABLE_STATUS = 409;

/**
 * The answer when a durable turn stayed silent and could not be told the turn
 * is no longer its own (WEB-DURABLE-FALLBACK-ROUTE-UNTESTED-01). The turn may
 * still be running there and settles its own reservation, so nothing is
 * refunded and nothing runs here. A surface that reattaches to runs gets the
 * detach frame the workflow starter sends for an admitted turn it cannot stop
 * (start-cloud-agent-workflow.ts) and follows the run in its journal; any
 * other caller cannot read that frame and is told the turn is still running.
 */
function durableTurnUnreachableResponse(
  request: NextRequest,
  processed: ProcessedRequest,
  run: CloudAgentRun,
  workflow: { workflowRunId: string },
): NextResponse {
  handOverCreditCall(processed.managedUsage);
  logger.error(
    { requestId: processed.requestId, runId: run.id, workflowRunId: workflow.workflowRunId },
    'Durable turn stayed silent and kept the turn; not running it request-scoped',
  );
  // The 409 is not a 5xx and the detach reply is a 200, so neither reaches the
  // error-rate panels through the response status.
  recordFailure('worker', 'durable_turn_unreachable');
  const headers: Record<string, string> = {
    ...getCorsHeaders(request),
    ...getSecurityHeaders(),
  };
  addAgentRunHeaders(headers, run);
  if (REATTACHING_CHAT_SURFACES.has(processed.chatSurface)) {
    return new NextResponse(buildRunDetachedStream(run.id), {
      headers: {
        ...SSE_RESPONSE_HEADERS,
        ...headers,
        'X-AGI-Tool-Loop': 'durable',
        'X-AGI-Workflow-Run-Id': workflow.workflowRunId,
      },
    });
  }
  // OpenAI-compatible SDKs retry a 409 unless told not to, and a resend starts
  // the turn again.
  headers['x-should-retry'] = 'false';
  return NextResponse.json(
    {
      error: {
        message: 'This reply is still in progress. Reload the chat in a moment to see it.',
        type: 'server_error',
        code: 'agent_turn_unreachable',
        run_id: run.id,
      },
    },
    { status: DURABLE_TURN_UNREACHABLE_STATUS, headers },
  );
}

const REATTACHING_CHAT_SURFACES: ReadonlySet<string> = new Set(['web', 'mobile', 'desktop']);

/** A temporary chat keeps nothing to come back to, so its turn stays with its reader. */
function readerCanComeBack(processed: ProcessedRequest): boolean {
  return REATTACHING_CHAT_SURFACES.has(processed.chatSurface) && canPersistAssistantTurn(processed);
}

/**
 * A turn without tools runs as a tool turn does when its page can come back to it, so a reload
 * does not end the answer.
 */
function plainTurnOutlivesReader(processed: ProcessedRequest): boolean {
  return readerCanComeBack(processed) && Boolean(ADAPTER_PROVIDERS[processed.provider]);
}

/**
 * Follows a durable turn that kept the turn after its first claim timed out.
 * That claim cancelled its reader and still holds the lock on the start-time
 * stream, so the run's stream is opened again from its first chunk.
 */
function followDurableTurn(workflowRunId: string): Promise<ReadableStream<Uint8Array> | null> {
  return claimLiveDurableStream(getRun(workflowRunId).getReadable<Uint8Array>());
}

/**
 * The durable run that still owns this turn once it could not be stopped (the
 * handover mark was not written, or the start could not be undone). Past that
 * point nothing in this request may run the turn, whatever throws next.
 */
function durableRunKeepingTurn(
  error: unknown,
  kept: { workflowRunId: string } | null,
): { workflowRunId: string } | null {
  if (kept) return kept;
  return error instanceof CloudAgentWorkflowUncertainStartError
    ? { workflowRunId: error.workflowRunId }
    : null;
}

async function conversationRunConflictResponse(
  userId: string,
  processed: ProcessedRequest,
  activeRun: CloudAgentRun,
  refusedQuestion: (activeRunId: string) => Promise<RefusedQuestion>,
): Promise<NextResponse> {
  await refundFailedReservation(
    userId,
    processed,
    'request_failure',
    'conversation_run_in_progress',
  );
  return conversationRunConflict(activeRun, await refusedQuestion(activeRun.id));
}

async function concurrentTurnLimitResponse(
  userId: string,
  processed: ProcessedRequest,
  db: DatabaseAdapter,
  turns: { limit: number; active: number },
): Promise<NextResponse> {
  await refundFailedReservation(
    userId,
    processed,
    'request_failure',
    'concurrent_turn_limit_reached',
  );
  return managedTurnSlotExhaustedResponse(
    {
      admitted: false,
      limit: turns.limit,
      active: turns.active,
      slot: null,
      denial: 'ceiling-reached',
    },
    resolveAgentOriginSurface(processed.chatSurface) === 'api'
      ? null
      : await findRunningChat(db, userId),
  );
}

async function beginCloudAgentRun(
  userId: string,
  processed: ProcessedRequest,
  workMode: CloudAgentWorkMode,
  db: DatabaseAdapter,
  planTier: string | null | undefined,
  refusedQuestion: (activeRunId: string) => Promise<RefusedQuestion>,
): Promise<{ run: CloudAgentRun; db: DatabaseAdapter } | NextResponse> {
  try {
    // Concurrency guard: a conversation may have only one active (billable) run
    // at a time. A new turn arriving while a prior run is still running/queued
    // (and not already cancelling) would otherwise silently spawn a second
    // parallel paid run. Reject with 409 so the client stops the prior turn
    // first. Same-request retries and cooperatively-cancelling runs are excluded
    // by the service query, so an idempotent replay or a stop-then-send
    // follow-up is never blocked. This lookup is the lock-free fast rejection;
    // `admitConversationTurn` re-reads it under a per-conversation advisory lock
    // so two turns that both pass here still produce one run and one 409.
    if (processed.conversationId) {
      const activeRun = await findActiveCloudAgentRunForConversation(db, {
        userId,
        conversationId: processed.conversationId,
        excludeRequestId: processed.requestId,
      });
      if (activeRun) {
        return await conversationRunConflictResponse(userId, processed, activeRun, refusedQuestion);
      }
    }

    const admission = await admitConversationTurn(db, {
      userId,
      requestId: processed.requestId,
      ...(processed.conversationId ? { conversationId: processed.conversationId } : {}),
      originSurface: resolveAgentOriginSurface(processed.chatSurface),
      workMode,
      provider: processed.provider,
      model: processed.chatRequest.model,
      // An answer asked again sends no question, but names the one it hangs from.
      questionId: processed.userMessageId ?? processed.assistantParentId,
      planTier,
    });
    if (!admission.admitted) {
      return 'concurrentTurns' in admission
        ? await concurrentTurnLimitResponse(userId, processed, db, admission.concurrentTurns)
        : await conversationRunConflictResponse(
            userId,
            processed,
            admission.activeRun,
            refusedQuestion,
          );
    }
    return { run: admission.run, db };
  } catch (error) {
    logger.error(
      { error, userId, requestId: processed.requestId },
      'Cloud agent run could not be durably created',
    );
    await refundFailedReservation(userId, processed, 'request_failure', 'agent_run_unavailable');
    return NextResponse.json(
      {
        error: {
          message: 'Managed agent execution is temporarily unavailable.',
          type: 'server_error',
          code: 'agent_run_unavailable',
        },
      },
      { status: 503, headers: getSecurityHeaders() },
    );
  }
}

/**
 * Refuses a turn that keeps no run while the chat still answers another message, or while the
 * account's runs, which go on without a reader, take every answer its plan allows at a time.
 */
async function runlessTurnRefusal(
  userId: string,
  processed: ProcessedRequest,
  db: DatabaseAdapter,
  planTier: string | null | undefined,
  refusedQuestion: (activeRunId: string) => Promise<RefusedQuestion>,
): Promise<NextResponse | null> {
  try {
    if (processed.conversationId && plainTurnOutlivesReader(processed)) {
      const activeRun = await findActiveCloudAgentRunForConversation(db, {
        userId,
        conversationId: processed.conversationId,
        excludeRequestId: processed.requestId,
      });
      if (activeRun) {
        return await conversationRunConflictResponse(userId, processed, activeRun, refusedQuestion);
      }
    }
    const admission = await admitRunlessTurn(db, {
      userId,
      requestId: processed.requestId,
      planTier,
    });
    return admission.admitted
      ? null
      : await concurrentTurnLimitResponse(userId, processed, db, admission.concurrentTurns);
  } catch (error) {
    logger.error(
      { error, userId, requestId: processed.requestId },
      'The running answers of an account could not be counted',
    );
    await refundFailedReservation(userId, processed, 'request_failure', 'turn_count_unavailable');
    return managedTurnSlotExhaustedResponse({
      admitted: false,
      limit: null,
      active: 0,
      slot: null,
      denial: 'limiter-unavailable',
    });
  }
}

async function closeRefusedAgentRun(
  userId: string,
  processed: ProcessedRequest,
  runId: string,
  db: DatabaseAdapter,
  errorClass: ReplacedTurnRefusal['errorClass'] | 'capability_unavailable',
): Promise<void> {
  await transitionCloudAgentRun(db, {
    userId,
    runId,
    state: errorClass === 'request_cancelled' ? 'cancelled' : 'failed',
  }).catch((error: unknown) => {
    logger.error({ error, userId, runId }, 'Refused agent run could not be closed');
  });
  await refundFailedReservation(userId, processed, 'request_failure', errorClass).catch(
    (error: unknown) => {
      logger.error({ error, userId, runId }, 'Refused agent run reservation could not be released');
    },
  );
}

/**
 * The request-scoped turn body, entered only once a concurrency slot
 * has been admitted by `handleChatCompletions` below. Split out so the slot's
 * acquire/release can wrap EVERY exit (return, throw, client abort) in one
 * place instead of being repeated at each of this function's ~10 returns.
 */
async function dispatchChatCompletions(
  request: NextRequest,
  authResult: AuthGateSuccess,
): Promise<NextResponse | Response> {
  const { userId, token, subscription } = authResult;
  markTurnTiming(TURN_TIMING_SEGMENT.turnSlot);

  // Free-tier (no subscription or plan_tier === 'free') users are on the economy
  // free-trial path. Allow them through the managed-compute gate regardless of the
  // private-beta flag so brand-new users can always chat.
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

  const scopedDbPromise = getVerifiedBearerUserScopedDb(request, { userId, token });
  scopedDbPromise.catch(() => {});

  // The workspace administrator's decision, evaluated before `processRequest`
  // so a denied turn never reserves credits it will not spend.
  // Runs with the spend gate, which reads a different row and consults nothing
  // this one decides. The policy verdict is still reported first, so a
  // workspace that blocks a model says so even when the budget is also spent.
  const [policyGateResponse, spendGateResponse, workspaceControls] = await Promise.all([
    timePhase(CHAT_TURN_PHASE.policyGate, () =>
      buildOrganizationPolicyGateResponse(
        userId,
        request,
        {
          provider: 'managed',
          model: 'chat-completions',
          feature: 'llm_v1_chat_completions',
          surface: resolveAuthenticatedSurface(request, authResult),
        },
        getSecurityHeaders(),
      ),
    ),
    // The workspace budget, checked before any credit is reserved so a turn
    // that a spend cap will refuse never spends anything first.
    timePhase(CHAT_TURN_PHASE.spendGate, () => buildSpendLimitGateResponse(userId)),
    timePhase(CHAT_TURN_PHASE.policyGate, () =>
      resolveWorkspaceControlsForRequest(userId, request, getSecurityHeaders()),
    ),
  ]);
  if (policyGateResponse) return policyGateResponse;
  if (spendGateResponse) return spendGateResponse;
  if (!workspaceControls.ok) return workspaceControls.response;
  markTurnTiming(TURN_TIMING_SEGMENT.gates);

  // 2. Parse body, validate, run classifier, resolve model, quota gate, reserve credits
  const processResult = await timePhase(CHAT_TURN_PHASE.processRequest, () =>
    processRequest(request, authResult, {
      workspaceControls: workspaceControls.controls,
      scopedDbPromise,
    }),
  );
  if (!processResult.ok) return processResult.response;
  markTurnTiming(TURN_TIMING_SEGMENT.prepare);

  const { commitReplacedTurn, questionToReplace, withdrawQuestion, ...processed } = processResult;
  let replacementPending = commitReplacedTurn !== undefined;
  const requestDb = (await scopedDbPromise).db;
  /** For a turn another one got ahead of: takes its question out again where it can. */
  const refusedQuestion = async (activeRunId: string): Promise<RefusedQuestion> => {
    const { conversationId, userMessageId: questionId } = processed;
    if (!conversationId || !questionId || replacementPending) return QUESTION_NOT_SAVED;
    if (withdrawQuestion && (await withdrawQuestion())) return QUESTION_NOT_SAVED;
    return readRefusedQuestion(requestDb, { conversationId, questionId, activeRunId }).catch(
      (error: unknown) => {
        logger.error({ error, userId, conversationId }, 'A refused question could not be read');
        return { saved: true, beingAnswered: false };
      },
    );
  };
  /**
   * Deletes the turn this one replaces, once, and answers in the turn's place
   * when that cannot be done. Every refusal belongs before it: a reply the
   * browser reads as refused must leave the earlier turn saved.
   */
  const replaceEarlierTurn = async (
    started?: {
      run: CloudAgentRun;
      db: DatabaseAdapter;
    },
    /** The answer already in hand, whose cost is settled when it cannot be given. */
    settleAnswer?: (errorClass: string) => Promise<boolean>,
  ): Promise<NextResponse | null> => {
    if (!commitReplacedTurn || !replacementPending) return null;
    replacementPending = false;
    const refusal = await commitReplacedTurn();
    if (!refusal) {
      const { conversationId, userMessageId: questionId } = processed;
      if (started && conversationId && questionId) {
        await recordAnsweringRun(started.db, {
          userId,
          conversationId,
          questionId,
          runId: started.run.id,
        }).catch((error: unknown) => {
          logger.warn({ error, userId, conversationId }, 'A question was not tied to its run');
        });
      }
      return null;
    }
    if (started) {
      await closeRefusedAgentRun(userId, processed, started.run.id, started.db, refusal.errorClass);
    } else if (!(await settleAnswer?.(refusal.errorClass))) {
      await refundFailedReservation(userId, processed, 'request_failure', refusal.errorClass);
    }
    return refusal.response;
  };
  /**
   * The reply of a run. The browser takes one it can read for the end of the earlier turn, so a
   * turn that replaces one answers once that is so, and otherwise with what ended it.
   */
  const runReply = async (
    stream: ReadableStream<Uint8Array>,
    headers: Record<string, string>,
  ): Promise<NextResponse> => {
    if (!questionToReplace) return new NextResponse(withSseHeartbeat(stream), { headers });
    const reply = await untilEarlierTurnGivenUp(stream);
    if ('stream' in reply) return new NextResponse(withSseHeartbeat(reply.stream), { headers });
    const noRetry = { ...getSecurityHeaders(), 'x-should-retry': 'false' };
    if ('refused' in reply) return turnRefusalResponse(reply.refused, noRetry);
    if (reply.ended === 'cancelled') return requestCancelledResponse();
    const { code, message, retryable } = reply.ended;
    return NextResponse.json(
      { error: { message, type: 'server_error', code, retryable } },
      { status: 502, headers: noRetry },
    );
  };
  /**
   * Closes a run nobody waits for before the model is asked. A page that can come back to its run
   * looks the same when it is closed, reloaded or stopped, so there only a recorded cancel counts.
   */
  const closeStoppedRun = async (started: {
    run: CloudAgentRun;
    db: DatabaseAdapter;
  }): Promise<NextResponse | null> => {
    if (!request.signal.aborted) return null;
    if (readerCanComeBack(processed)) {
      const runId = started.run.id;
      const stopped = await isCloudAgentRunCancellationRequested(started.db, {
        userId,
        runId,
      }).catch((error: unknown) => {
        logger.warn(
          { error, userId, runId },
          'The stop of a run could not be read before it started',
        );
        return false;
      });
      if (!stopped) return null;
    }
    await closeRefusedAgentRun(userId, processed, started.run.id, started.db, 'request_cancelled');
    return requestCancelledResponse();
  };
  annotateActiveSpan({
    [OBSERVABILITY_ATTRIBUTE.sessionId]: processed.conversationId,
    [OBSERVABILITY_ATTRIBUTE.turnId]: processed.requestId,
    [OBSERVABILITY_ATTRIBUTE.surface]: processed.chatSurface,
    [OBSERVABILITY_ATTRIBUTE.providerName]: processed.provider,
    [OBSERVABILITY_ATTRIBUTE.requestModel]: processed.chatRequest.model,
  });
  currentTurnTiming()?.identify({
    turnId: processed.requestId,
    provider: processed.provider,
    model: processed.chatRequest.model,
  });

  // Read once, before any attempt: the rotation path consults it synchronously.
  const breakers = await resolveFailoverBreakerView(processed);
  markTurnTiming(TURN_TIMING_SEGMENT.failoverView);

  const secretHandling = await timePhase(CHAT_TURN_PHASE.secretGate, () =>
    applySecretHandlingToRequest(userId, request, processed),
  );
  if (secretHandling.action === 'blocked') {
    await refundFailedReservation(userId, processed, 'request_failure', 'secret_detected');
    return NextResponse.json(
      {
        error: {
          message:
            "This message looks like it has an API key or token in it, so it wasn't sent. Remove it and try again.",
          type: 'invalid_request_error',
          code: 'secret_detected',
        },
      },
      { status: 400, headers: getSecurityHeaders() },
    );
  }
  if (secretHandling.action === 'redacted') {
    processed.secretRedactionCount = secretHandling.matchCount;
  }
  if (processed.researchResume?.guidance) {
    const guidanceGate = await applySecretHandlingToTexts(userId, [
      processed.researchResume.guidance,
    ]);
    if (guidanceGate.action === 'blocked') {
      await refundFailedReservation(userId, processed, 'request_failure', 'secret_detected');
      return NextResponse.json(
        {
          error: {
            message:
              "This looks like it has an API key or token in it, so it wasn't sent. Remove it and try again.",
            type: 'invalid_request_error',
            code: 'secret_detected',
          },
        },
        { status: 400, headers: getSecurityHeaders() },
      );
    }
    if (guidanceGate.action === 'redacted') {
      processed.researchResume.guidance = guidanceGate.texts[0];
    }
  }

  markTurnTiming(TURN_TIMING_SEGMENT.secretGate);
  // Persist the external-side-effect boundary before any provider/tool loop
  // starts. A crash after this point is recovered customer-favorably by 0056;
  // a concurrent retry cannot acquire a second lease.
  const managedUsageToMark = processed.managedUsage;
  if (managedUsageToMark) {
    try {
      await timePhase(CHAT_TURN_PHASE.providerStartMark, () =>
        markManagedUsageProviderStarted(managedUsageToMark),
      );
    } catch (error) {
      const managedError = managedUsageFailure(error, { phase: 'provider_start_mark', userId });
      await refundFailedReservation(userId, processed, 'request_failure', managedError.code);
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

  /** The call to send, or the answer in its place when the account does not cover it. */
  const coveredCall = async (
    serving: ProcessedRequest,
  ): Promise<ProcessedRequest | NextResponse> => {
    try {
      return await coverSingleCall(processed, serving);
    } catch (error) {
      const { error: refusal, recovery } = await refusalForRun(
        managedUsageFailure(error, { phase: 'provider_call_cover', userId }),
        processed,
        userId,
      );
      await refundFailedReservation(userId, processed, 'request_failure', refusal.code);
      return turnRefusalResponse(usageRefusalReply(refusal, recovery), getSecurityHeaders());
    }
  };

  markTurnTiming(TURN_TIMING_SEGMENT.providerStartMark);
  // 3. Dispatch to provider
  if (processed.chatRequest.stream) {
    // Deep Research path: bounded multi-turn research loop (plan -> search
    // rounds -> cited synthesis). Free requests are rejected in processRequest;
    // this defense-in-depth gate keeps the paid-only contract explicit. Every
    // adapter-backed provider takes this path, Anthropic included:
    // `buildToolLoopStream` normalizes each provider's chunks onto the
    // OpenAI-compatible shape `collectTurn` reads.
    if (processed.researchMode && !processed.freeTrial) {
      const startedRun = await beginCloudAgentRun(
        userId,
        processed,
        'research',
        requestDb,
        subscription.plan_tier,
        refusedQuestion,
      );
      if (startedRun instanceof NextResponse) return startedRun;
      const { run, db: runDb } = startedRun;
      const researchToolApprovalPolicy = turnToolApprovalPolicy(
        processed.toolApprovalPolicy ?? DEFAULT_TOOL_APPROVAL_POLICY,
        processed.agentTurn,
        'attended',
      );
      const researchConnectors = scopeResearchConnectors(
        processed,
        await timePhase(CHAT_TURN_PHASE.toolPermissions, () =>
          loadConnectorToolPermissions(
            requestDb,
            userId,
            processed.organizationId ?? null,
            managedConversationGrantScope(
              processed.conversationId,
              processed.conversationIsTemporary === true,
            ),
          ),
        ),
      );
      const researchConnectorPermissions = researchConnectors.permissions;
      processed.llmRequest.tools = substituteGatedWebSearchTool(processed.llmRequest.tools, {
        approvalRequired: !hostedToolRunsUnasked(
          researchToolApprovalPolicy,
          WEB_SEARCH_TOOL,
          processed.toolLockdown === true,
        ),
        genericBackendConfigured: webSearchBackendConfigured(),
      });
      // Decided once, at admission, from the tools the research loop offers and
      // the account's policy; the durable run carries it to every later step.
      const researchLoopInputs = classifyToolLoopInputs(
        [],
        researchToolsOffered(processed.llmRequest.tools),
        researchToolApprovalPolicy,
      );
      const researchUsage = createObservedProviderUsage();
      // The research loop can rotate to a managed-failover candidate. Track the
      // view that is actually serving so settlement and attribution price by it,
      // not by the primary that failed.
      let researchServing: ProcessedRequest = processed;
      let researchProviderFault = false;
      const researchCancellation = new AbortController();
      const researchSignal = AbortSignal.any([request.signal, researchCancellation.signal]);
      const researchFailover = createFailoverPlan(processed, {
        signal: researchSignal,
        isProviderDispatchable: (candidate) => Boolean(ADAPTER_PROVIDERS[candidate]),
        modelPolicy: processed.modelPolicy ?? null,
        ...breakers,
        onResilienceObservation: recordResilienceObservation,
        ...(processed.freeLane ? { onAttemptFailure: observeFreeLaneAttemptFailure } : {}),
      });
      // §24 sources. The domain policy is what the user chose on the plan card
      // within the workspace's site rules; the loop applies it at ingestion. The
      // file search runs before the loop so a failing index degrades to a
      // web-only run rather than failing the turn.
      const requestedResearchConnectorIds = researchConnectors.connectorIds;
      const researchConnectorIds =
        requestedResearchConnectorIds.length > 0 &&
        (await connectorsAllowedForTurn(request, userId, {
          ...processed,
          allowSelective: !processed.agentTurn,
        }))
          ? requestedResearchConnectorIds
          : [];
      const researchFiles = processed.researchSources?.files
        ? await searchResearchFileSources(runDb, {
            userId,
            organizationId: processed.organizationId ?? null,
            query: extractUserQuery(processed.llmRequest.messages),
            conversationId: processed.conversationId ?? null,
            temporaryChat: processed.conversationIsTemporary === true,
            googleUserDataRouted: processed.googleUserData === true,
          })
        : null;

      const unreplaced = await replaceEarlierTurn(startedRun);
      if (unreplaced) return unreplaced;

      const approvedResearchRun = (processed.researchResume?.approvedSteps.length ?? 0) > 0;
      if (
        approvedResearchRun &&
        areDurableInitialTurnsEnabled() &&
        !(await isDurableTransportCoolingDown())
      ) {
        let researchKeptBy: { workflowRunId: string } | null = null;
        try {
          const workflow = await timePhase(CHAT_TURN_PHASE.durableStart, () =>
            startCloudAgentWorkflowExecution({
              db: runDb,
              runId: run.id,
              userId,
              processed,
              mcpTools: [],
              approvalMode: researchLoopInputs.approvalMode,
              toolApprovalPolicy: researchToolApprovalPolicy,
              connectorPermissions: researchConnectorPermissions,
              research: {
                connectorIds: researchConnectorIds,
                fileSources: researchFiles?.sources ?? [],
                ...(researchFiles ? { fileOutcome: researchFiles.outcome } : {}),
              },
            }),
          );
          let live = await timePhase(CHAT_TURN_PHASE.durableFirstEvent, () =>
            claimLiveDurableStream(workflow.readable),
          );
          if (
            !live &&
            !(await handOverStalledCloudAgentWorkflow(runDb, {
              userId,
              organizationId: processed.organizationId ?? null,
              runId: run.id,
              workflow,
            }))
          ) {
            // The durable research run could not be told to stop; follow it.
            researchKeptBy = workflow;
            live = await followDurableTurn(workflow.workflowRunId);
            // Still silent, and still its own: running it here would run it twice.
            if (!live) return durableTurnUnreachableResponse(request, processed, run, workflow);
          }
          if (!live) throw new DurableStreamStalledError(false);
          handOverCreditCall(processed.managedUsage);
          const durableResearchHeaders: Record<string, string> = {
            ...SSE_RESPONSE_HEADERS,
            'X-AGI-Research-Loop': 'active',
            'X-AGI-Tool-Loop': 'durable',
            'X-AGI-Workflow-Run-Id': workflow.workflowRunId,
            ...getCorsHeaders(request),
            ...getSecurityHeaders(),
          };
          addAgentRunHeaders(durableResearchHeaders, run);
          if (processed.chatRequest.model) {
            durableResearchHeaders['X-AGI-Resolved-Model'] = processed.chatRequest.model;
          }
          if (processed.quotaWarningHeader) {
            durableResearchHeaders['X-Quota-Warning'] = processed.quotaWarningHeader;
          }
          const bounded = boundDurableTurnStream({
            readable: live,
            db: runDb,
            userId,
            runId: run.id,
            workflowRunId: workflow.workflowRunId,
            requestId: processed.requestId,
          });
          return new NextResponse(withSseHeartbeat(bounded), { headers: durableResearchHeaders });
        } catch (error) {
          const keptBy = durableRunKeepingTurn(error, researchKeptBy);
          if (keptBy) {
            logger.error(
              { error, userId, requestId: processed.requestId, runId: run.id },
              'Durable research run still owns the turn; not running it request-scoped',
            );
            return durableTurnUnreachableResponse(request, processed, run, keptBy);
          }
          const unreserved = error instanceof CloudAgentWorkflowBillingUnavailableError;
          const details = { error, userId, requestId: processed.requestId, runId: run.id };
          if (unreserved) {
            logger.debug(details, 'Research run carries no reservation; running request-scoped');
          } else {
            logger.error(
              details,
              'Durable research run could not start; falling back to the request-scoped stream',
            );
          }
        }
      }

      // The report is the turn's durable half; holding the row the loop just
      // stored lets the assistant message carry the same activity rather than
      // depending on a client save that a research turn's metadata can fail.
      let storedResearchReport: PersistedResearchReport | null = null;
      let proposedResearchPlan: ProposedResearchPlan | null = null;
      const researchGen = runResearchLoop(
        processed,
        { userId, token },
        {
          usage: researchUsage,
          onProviderFault: (fault) => {
            researchProviderFault = fault;
          },
          ...buildResearchRunOptions({
            processed,
            userId,
            runId: run.id,
            db: runDb,
            connectorIds: researchConnectorIds,
            fileSources: researchFiles?.sources ?? [],
            fileOutcome: researchFiles?.outcome,
            connectorPermissions: researchConnectorPermissions,
            toolApprovalPolicy: researchToolApprovalPolicy,
            // A client cancel aborts the in-flight upstream request instead of
            // billing a full research run nobody sees.
            signal: researchSignal,
            failover: {
              next: (error) => {
                const attempt = researchFailover.next(error);
                if (attempt) researchServing = attempt.processed;
                return attempt;
              },
            },
            onReportStored: (report) => {
              storedResearchReport = report;
            },
            onPlanProposed: (plan) => {
              proposedResearchPlan = plan;
            },
          }),
        },
      );
      const researchStream = buildManagedAgentStream({
        generator: withCloudAgentRunCancellation(researchGen, {
          db: runDb,
          userId,
          runId: run.id,
          controller: researchCancellation,
        }),
        processed,
        usage: researchUsage,
        userId,
        getServingRequest: () => researchServing,
        completionReason: 'research_loop_completed',
        cancellationReason: 'client_cancelled_research_loop',
        getResearchReport: () => storedResearchReport,
        providerFault: () => researchProviderFault,
        getProposedResearchPlan: () => proposedResearchPlan,
        runJournal: {
          db: runDb,
          userId,
          runId: run.id,
        },
        onTerminal: (outcome) =>
          recordManagedAutoMemoryTurn({
            db: runDb,
            userId,
            processed,
            outcome,
          }),
      });

      const researchHeaders: Record<string, string> = {
        ...SSE_RESPONSE_HEADERS,
        'X-AGI-Research-Loop': 'active',
        ...getCorsHeaders(request),
        ...getSecurityHeaders(),
      };
      addAgentRunHeaders(researchHeaders, run);
      if (processed.chatRequest.model) {
        researchHeaders['X-AGI-Resolved-Model'] = processed.chatRequest.model;
      }
      if (processed.quotaWarningHeader) {
        researchHeaders['X-Quota-Warning'] = processed.quotaWarningHeader;
      }
      addFallbackReasonHeader(researchHeaders, processed);
      addModelEscalationHeaders(researchHeaders, processed);
      addAppliedEffortHeaders(researchHeaders, {
        appliedEffort: processed.llmRequest.effort ?? null,
        requestedEffort: processed.chatRequest?.effort ?? processed.requestedEffort ?? null,
      });
      addSecretRedactionNoticeHeader(researchHeaders, processed);
      addContextWindowNoticeHeader(researchHeaders, processed);
      addAttachmentTruncationHeader(researchHeaders, processed);
      addProjectSourcesHeader(researchHeaders, processed);
      addRouteLaneHeader(researchHeaders, processed);
      addWorkModeHeaders(researchHeaders, processed);

      // The loop is silent for whole search rounds; without the heartbeat
      // intermediaries idle-time out mid-run.
      return new NextResponse(withSseHeartbeat(researchStream), { headers: researchHeaders });
    }

    // A model whose registry capability `tools` is false cannot take function
    // definitions: the provider rejects the whole request. Such a model gets no
    // MCP or connector tools and takes the single-turn path.
    const modelSupportsTools =
      getModelMetadataById(processed.chatRequest.model)?.capabilities?.tools ?? true;
    // Started beside the tool catalog and awaited before the first header is
    // written; it reads nothing unless the request names an app or asks about
    // the user's own data. A model without tools would gain nothing from it.
    const connectorOfferPending = modelSupportsTools
      ? connectorOfferForTurn({
          request,
          userId,
          db: requestDb,
          conversationId: processed.conversationId,
          // Only what the person typed: an attachment or an expanded document
          // that names an app is not a request to connect it.
          userText: processed.typedUserText ?? '',
          planTier: processed.subscriptionTier,
          organizationId: processed.organizationId,
          surface: processed.chatSurface,
          agentConfig: processed.agentTurn?.config ?? null,
        })
      : Promise.resolve(null);
    const userConnectorToolsEnabled =
      processed.chatRequest.connector_tools_enabled !== false &&
      (processed.connectorsAllowed ??
        (await connectorsAllowedForTurn(request, userId, {
          ...processed,
          allowSelective: !processed.agentTurn,
        })));
    const operatorTools = modelSupportsTools
      ? await timePhase(CHAT_TURN_PHASE.toolCatalog, () => loadMcpToolDefs())
      : [];
    const isAgiWorkTurn = processed.chatRequest.work_mode === 'agiwork';
    const requestOffersTools = (processed.llmRequest.tools?.length ?? 0) > 0;
    const connectorPermissionsRequired =
      modelSupportsTools && (userConnectorToolsEnabled || operatorTools.length > 0);
    const toolApprovalPolicyRequired =
      processed.toolApprovalPolicy === undefined &&
      (connectorPermissionsRequired || requestOffersTools || isAgiWorkTurn);
    // The saved allow/ask/deny verdicts are loaded before the catalog is built:
    // a denied tool is never advertised, and the tool loop enforces the rest.
    // tools:false models read the policy too, because it decides whether the
    // provider-native search below is withdrawn.
    const turnToolPermissions =
      connectorPermissionsRequired || toolApprovalPolicyRequired
        ? await timePhase(CHAT_TURN_PHASE.toolPermissions, async () => {
            return loadTurnToolPermissions(requestDb, userId, {
              conversationId: processed.conversationId,
              temporary: processed.conversationIsTemporary === true,
              organizationId: processed.organizationId ?? null,
              modelSupportsTools,
              connectorPermissionsRequired,
              toolApprovalPolicyRequired,
            });
          })
        : {
            connectorPermissions: EMPTY_CONNECTOR_TOOL_PERMISSIONS,
            toolApprovalPolicy: DEFAULT_TOOL_APPROVAL_POLICY,
          };
    const { connectorPermissions } = turnToolPermissions;
    // The person is in the chat, so an agent with no level of its own runs at theirs.
    const toolApprovalPolicy = turnToolApprovalPolicy(
      processed.toolApprovalPolicy ?? turnToolPermissions.toolApprovalPolicy,
      processed.agentTurn,
      'attended',
    );
    // Per-conversation connector opt-out: connectors the client switched off
    // for THIS turn only, layered on top of the user's standing allow/ask/deny
    // verdicts. Neither replaces the other -- a connector can be off for one
    // chat while its saved permission stays Allow everywhere else.
    const turnConnectorPermissions = scopeConnectorPermissionsToTurn(connectorPermissions, {
      temporary: processed.conversationIsTemporary === true,
      disabledConnectorIds: processed.chatRequest.disabled_connector_ids,
    });
    // The connector-tool ceiling is the caller's plan ceiling, and what it drops
    // is reported to the client so a truncated connector does not look broken.
    const connectorCatalog =
      modelSupportsTools && userConnectorToolsEnabled
        ? await timePhase(CHAT_TURN_PHASE.toolCatalog, () =>
            loadUserConnectorToolCatalog(userId, {
              customConnectorLimit:
                getCustomRemoteMcpLimit(processed.subscriptionTier) ?? undefined,
              planTier: processed.subscriptionTier,
              allowSelective: !processed.agentTurn,
              organizationId: processed.organizationId,
              isToolDenied: turnConnectorPermissions.isConnectorToolDenied,
              isConnectorDenied: (connectorId) =>
                turnConnectorPermissions.isConnectorDenied(connectorId) ||
                connectorUnavailableOnSurface(connectorId, processed.chatSurface),
              ...(processed.healthSpaceProjectId ? { healthSpace: true } : {}),
              googleUserDataRouted: processed.googleUserData === true,
            }),
          )
        : { tools: [], dropped: [], limit: null };
    const connectorTools = connectorCatalog.tools.filter((tool) =>
      agentAllowsConnector(processed.agentTurn?.config ?? null, tool.serverId),
    );
    const mcpTools = [...operatorTools, ...connectorTools];
    processed.connectorOffer = await connectorOfferPending;
    // Skills over MCP: what the offered connectors publish, told to the model
    // before either transport starts so both carry the same request.
    // The listing is server-written text, so a turn that carries it has outside
    // content in the run from the start.
    if (
      offerMcpSkillsToTurn(
        processed.llmRequest,
        mcpSkillsForTurn(
          connectorCatalog.skills,
          connectorTools,
          processed.googleUserData === true,
        ),
      )
    ) {
      processed.untrustedContextPresent = true;
    }
    // Code Mode rides on the turn's sandbox tool: a turn that cannot run code
    // is not offered it, and its model calls the connector tools one by one.
    offerCodeModeToTurn(processed.llmRequest, connectorTools);

    // A provider-native search runs inside the provider's own turn, so it never
    // reaches the tool loop as a call and cannot be gated there. When the
    // account's policy will not auto-approve a search, swap it for our own
    // function tool, which does round-trip and is gated like any other. This
    // has to happen here rather than in `processRequest`: the policy is only
    // known after the read above, and the request was built before it.
    processed.llmRequest.tools = substituteGatedWebSearchTool(processed.llmRequest.tools, {
      approvalRequired: !hostedToolRunsUnasked(
        toolApprovalPolicy,
        WEB_SEARCH_TOOL,
        processed.toolLockdown === true,
      ),
      genericBackendConfigured: webSearchBackendConfigured(),
    });

    const loopInputs = classifyToolLoopInputs(
      mcpTools,
      processed.llmRequest.tools,
      toolApprovalPolicy,
      {
        requiredNativeSearch: processed.searchEnforcement?.mode === 'nudge',
        callerContinuation:
          processed.chatRequest.caller_tool_handoff_version !== undefined &&
          (processed.chatRequest.tools?.length ?? 0) > 0,
      },
    );

    const usesTools = loopInputs.shouldRun || isAgiWorkTurn;
    if (!usesTools) {
      processed.llmRequest.tools = withoutAnswerUiTool(processed.llmRequest.tools);
      // One that replaces an earlier turn stays with its reader: that turn is given up only once
      // the provider answers, which a run cannot wait for.
      if (plainTurnOutlivesReader(processed) && !replacementPending) {
        processed.answersWithoutTools = true;
      }
    }
    markTurnTiming(TURN_TIMING_SEGMENT.tools);

    if (usesTools || processed.answersWithoutTools) {
      if (request.signal.aborted && !readerCanComeBack(processed)) {
        await refundFailedReservation(userId, processed, 'request_failure', 'request_cancelled');
        return requestCancelledResponse();
      }
      const startedRun = await timePhase(CHAT_TURN_PHASE.agentRunStart, () =>
        beginCloudAgentRun(
          userId,
          processed,
          isAgiWorkTurn ? 'agiwork' : 'chat',
          requestDb,
          subscription.plan_tier,
          refusedQuestion,
        ),
      );
      if (startedRun instanceof NextResponse) return startedRun;
      const { run, db: runDb } = startedRun;
      if (questionToReplace) processed.replacingQuestion = questionToReplace;
      markTurnTiming(TURN_TIMING_SEGMENT.runStart);

      const baseAgentHeaders = (): Record<string, string> => {
        const headers: Record<string, string> = {
          ...SSE_RESPONSE_HEADERS,
          ...getCorsHeaders(request),
          ...getSecurityHeaders(),
        };
        addAgentRunHeaders(headers, run);
        // `chatRequest.model` is the model that answered, after routing and
        // fallback; `requestedModel` keeps the caller's pre-routing string.
        if (processed.chatRequest.model) {
          headers['X-AGI-Resolved-Model'] = processed.chatRequest.model;
        }
        if (processed.quotaWarningHeader) {
          headers['X-Quota-Warning'] = processed.quotaWarningHeader;
        }
        addFallbackReasonHeader(headers, processed);
        addModelEscalationHeaders(headers, processed);
        addAppliedEffortHeaders(headers, {
          appliedEffort: processed.llmRequest.effort ?? null,
          requestedEffort: processed.chatRequest?.effort ?? processed.requestedEffort ?? null,
        });
        addSecretRedactionNoticeHeader(headers, processed);
        addContextWindowNoticeHeader(headers, processed);
        addAttachmentTruncationHeader(headers, processed);
        addProjectSourcesHeader(headers, processed);
        addRouteLaneHeader(headers, processed);
        addWorkModeHeaders(headers, processed);
        addResearchOfferHeader(headers, processed);
        addConnectorOfferHeader(headers, processed);
        // Name the connectors whose tools did not fit under this plan's
        // ceiling so the client can surface it. Header-encoded because this is
        // decided before the first SSE frame and applies to the whole turn.
        if (connectorCatalog.dropped.length > 0) {
          headers['X-AGI-Connector-Tools-Dropped'] = JSON.stringify({
            limit: connectorCatalog.limit,
            connectors: connectorCatalog.dropped,
          });
        }
        return headers;
      };

      // A managed turn runs on the Workflow transport so it outlives the
      // request, whatever the tier: the workflow carries the turn's free-tier or
      // managed reservation. Nothing has been generated or streamed yet, so a
      // `start()` that throws falls through to the inline path below without
      // running the turn twice (`startCloudAgentWorkflowExecution` cancels the
      // run it started if the durable attach fails).
      const durableBudgetApplies = !isAgiWorkTurn;
      const durableFirstEventBudgetMs = resolveDurableFirstEventBudgetMs();
      const durableTurnsEnabled = areDurableInitialTurnsEnabled();
      const durableBreakerOpen =
        durableTurnsEnabled &&
        ((await isDurableTransportCoolingDown()) ||
          (durableBudgetApplies && (await isDurableFirstEventBudgetCoolingDown())));
      if (durableTurnsEnabled && !durableBreakerOpen) {
        let agentTurnKeptBy: { workflowRunId: string } | null = null;
        try {
          const stopped = await closeStoppedRun(startedRun);
          if (stopped) return stopped;
          const workflow = await timePhase(CHAT_TURN_PHASE.durableStart, () =>
            startCloudAgentWorkflowExecution({
              db: runDb,
              runId: run.id,
              userId,
              processed,
              mcpTools,
              approvalMode: loopInputs.approvalMode,
              toolApprovalPolicy,
              connectorPermissions: turnConnectorPermissions,
            }),
          );
          markTurnTiming(TURN_TIMING_SEGMENT.durableStart);
          let live = await timePhase(CHAT_TURN_PHASE.durableFirstEvent, () =>
            durableBudgetApplies
              ? claimDurableStreamWithinBudget(workflow.readable, durableFirstEventBudgetMs)
              : claimLiveDurableStream(workflow.readable),
          );
          markTurnTiming(TURN_TIMING_SEGMENT.durableOpen);
          if (!live) {
            // Correctness: the inline turn below must not start until the
            // durable run is told the turn is no longer its own, or the same
            // turn runs twice and settles twice. A workflow cancel does not
            // stop a step that is already running; the supersede mark does.
            const handOver = () =>
              handOverStalledCloudAgentWorkflow(runDb, {
                userId,
                organizationId: processed.organizationId ?? null,
                runId: run.id,
                workflow,
              });
            const handedOver = durableBudgetApplies
              ? await timePhase(CHAT_TURN_PHASE.durableBudgetFallback, handOver)
              : await handOver();
            if (!handedOver) {
              // The durable step may still be running and cannot be told to
              // stop, so the turn is followed there rather than run twice.
              agentTurnKeptBy = workflow;
              live = await followDurableTurn(workflow.workflowRunId);
              // Still silent, and still its own: the inline turn below would be
              // the second run of it, so the reader is pointed at the run instead.
              if (!live) return durableTurnUnreachableResponse(request, processed, run, workflow);
            }
          }
          if (!live) {
            throw new DurableStreamStalledError(durableBudgetApplies);
          }
          handOverCreditCall(processed.managedUsage);
          const durableHeaders = baseAgentHeaders();
          durableHeaders['X-AGI-Tool-Loop'] = 'durable';
          durableHeaders['X-AGI-Workflow-Run-Id'] = workflow.workflowRunId;
          const bounded = boundDurableTurnStream({
            readable: live,
            db: runDb,
            userId,
            runId: run.id,
            workflowRunId: workflow.workflowRunId,
            requestId: processed.requestId,
          });
          return await runReply(bounded, durableHeaders);
        } catch (error) {
          if (error instanceof CloudAgentCapabilityRefusedError) {
            await closeRefusedAgentRun(userId, processed, run.id, runDb, 'capability_unavailable');
            throw error.refusal;
          }
          const keptBy = durableRunKeepingTurn(error, agentTurnKeptBy);
          if (keptBy) {
            logger.error(
              { error, userId, requestId: processed.requestId, runId: run.id },
              'Durable agent turn still owns the turn; not running it request-scoped',
            );
            return durableTurnUnreachableResponse(request, processed, run, keptBy);
          }
          // Degrade, do not fail: the inline path below produces the same SSE
          // wire and the same journal. The turn is merely no longer detachable.
          // A turn with no reservation at all is an ordinary, expected miss, not
          // an incident, so it is not logged at error.
          const unreserved = error instanceof CloudAgentWorkflowBillingUnavailableError;
          const overBudget = error instanceof DurableStreamStalledError && error.budgetExceeded;
          const details = { error, userId, requestId: processed.requestId, runId: run.id };
          if (unreserved) {
            logger.debug(details, 'Agent turn carries no reservation; running request-scoped');
          } else if (overBudget) {
            logger.warn(
              {
                ...details,
                event: DURABLE_FIRST_EVENT_BUDGET_EVENT,
                budgetMs: durableFirstEventBudgetMs,
              },
              'Durable transport missed the chat first-byte budget; serving this turn request-scoped',
            );
          } else {
            logger.error(
              details,
              'Durable initial agent turn could not start; falling back to the request-scoped stream',
            );
          }
        }
      }

      const stopped = await closeStoppedRun(startedRun);
      if (stopped) return stopped;

      // Approval mode:
      //   - Built-in platform tools only: 'auto', E2B tools run in an isolated sandbox,
      //     url_fetch is read-only + SSRF-guarded, and web_search uses the configured
      //     server-owned search backend. These tools fail closed with an explicit result
      //     if their backend is unavailable, so the model can recover inside the loop.
      //   - MCP tools present (with or without E2B/url_fetch): 'manual', keep the existing
      //     fail-closed approval gate. If both MCP + E2B tools are present, MCP's manual
      //     gate takes precedence; E2B tool calls in that mix stall on approval (acceptable;
      //     mixed MCP+E2B is an edge case and the operator can enable the resume endpoint).
      // Build the agentic SSE stream from the tool-loop generator. The connector
      // executor is bound to the authenticated userId (only meaningful when the
      // user actually connected connectors; a no-op otherwise).
      const connectorExecutor =
        connectorTools.length > 0
          ? makeUserConnectorExecutor(userId, processed.organizationId)
          : undefined;
      const toolLoopUsage = createObservedProviderUsage();
      let approvalCheckpointSaved = false;
      // The tool loop can rotate to a managed-failover candidate mid-run; keep
      // the serving view for settlement/attribution.
      let toolLoopServing: ProcessedRequest = processed;
      const toolLoopCancellation = new AbortController();
      // A page that reloads or closes does not end the turn: the journal replays
      // it and the next page re-attaches. Only a recorded cancel stops it.
      const readerCanReattach = REATTACHING_CHAT_SURFACES.has(processed.chatSurface);
      const toolLoopSignal = readerCanReattach
        ? toolLoopCancellation.signal
        : AbortSignal.any([request.signal, toolLoopCancellation.signal]);
      let releaseTurnLifetime: () => void = () => undefined;
      if (readerCanReattach) {
        after(
          new Promise<void>((resolve) => {
            releaseTurnLifetime = resolve;
          }),
        );
      }
      const toolLoopFailover = createFailoverPlan(processed, {
        signal: toolLoopSignal,
        isProviderDispatchable: (candidate) => Boolean(ADAPTER_PROVIDERS[candidate]),
        modelPolicy: processed.modelPolicy ?? null,
        ...breakers,
        onResilienceObservation: recordResilienceObservation,
        ...(processed.freeLane ? { onAttemptFailure: observeFreeLaneAttemptFailure } : {}),
      });
      const permissionGate = createCloudAgentToolPermissionGate(requestDb, {
        userId,
        organizationId: processed.organizationId ?? null,
        connectorToolNames: connectorToolNames(mcpTools),
        conversationId: processed.conversationId,
        temporary: processed.conversationIsTemporary === true,
        disabledConnectorIds: processed.chatRequest.disabled_connector_ids,
      });
      let toolLoopSafetyDeclined = false;
      let toolLoopProviderFault = false;
      const toolLoopGen = runToolLoop(processed, {
        onSafetyDeclined: () => {
          toolLoopSafetyDeclined = true;
        },
        onProviderFault: (fault) => {
          toolLoopProviderFault = fault;
        },
        mcpTools,
        approvalMode: loopInputs.approvalMode,
        userId,
        agentRunId: run.id,
        connectorExecutor,
        usage: toolLoopUsage,
        // Server-side enforcement of the user's saved verdicts,
        // layered with this turn's per-conversation connector opt-out.
        connectorPermissions: turnConnectorPermissions,
        sessionGrantRefusal: (name, risk) => permissionGate.refusalFor(name, risk),
        toolApprovalPolicy,
        // A client cancel aborts the in-flight provider call instead of
        // billing a full agentic turn nobody sees.
        signal: toolLoopSignal,
        failover: {
          next: (error, context) => {
            const attempt = toolLoopFailover.next(error, context);
            if (attempt) toolLoopServing = attempt.processed;
            return attempt;
          },
        },
        isCancellationRequested: async () => {
          const requested = await isCloudAgentRunCancellationRequested(runDb, {
            userId,
            runId: run.id,
          });
          if (requested) toolLoopCancellation.abort();
          return requested;
        },
        ...(processed.replacingQuestion
          ? {
              giveUpEarlierTurn: async () => {
                const ended = await giveUpEarlierTurn({
                  db: runDb,
                  userId,
                  runId: run.id,
                  processed,
                });
                if (ended) toolLoopCancellation.abort();
                return ended;
              },
            }
          : {}),
        takeSteerMessages: () =>
          takeCloudAgentRunSteers(runDb, {
            userId,
            organizationId: processed.organizationId ?? null,
            runId: run.id,
          }),
        onCallerToolCheckpoint: async (checkpoint) => {
          const saved = await saveCloudAgentCallerCheckpoint(runDb, {
            userId,
            organizationId: processed.organizationId ?? null,
            runId: run.id,
            sessionId: checkpoint.sessionId,
            turnId: checkpoint.turnId,
            nextEventSequence: checkpoint.nextEventSequence,
            completedSteps: checkpoint.completedSteps,
            request: buildApprovalCheckpointRequest(
              processed.chatRequest,
              processed.callerToolFields,
              processed.turnAttachments,
              processed.modelSelection,
              processed.turnToolProhibition,
              checkpoint.toolSchemaState,
              processed.contextPolicySnapshot,
              processed.largeFileTurn,
              checkpoint.turnTrust ?? processed.untrustedContextPresent,
              processed.llmRequest.turnContext,
              processed.assistantContinuationSeed,
            ),
            messages: checkpoint.messages,
            pendingToolCalls: checkpoint.pendingToolCalls,
            events: checkpoint.events,
          });
          approvalCheckpointSaved = true;
          return saved;
        },
        onApprovalCheckpoint: async (checkpoint) => {
          await saveCloudAgentApprovalCheckpoint(runDb, {
            userId,
            runId: run.id,
            sessionId: checkpoint.sessionId,
            turnId: checkpoint.turnId,
            nextEventSequence: checkpoint.nextEventSequence,
            completedSteps: checkpoint.completedSteps,
            request: buildApprovalCheckpointRequest(
              processed.chatRequest,
              processed.callerToolFields,
              processed.turnAttachments,
              processed.modelSelection,
              processed.turnToolProhibition,
              checkpoint.toolSchemaState,
              processed.contextPolicySnapshot,
              processed.largeFileTurn,
              checkpoint.turnTrust ?? processed.untrustedContextPresent,
              processed.llmRequest.turnContext,
              processed.assistantContinuationSeed,
            ),
            messages: checkpoint.messages,
            pendingToolCalls: checkpoint.pendingToolCalls,
            events: checkpoint.events,
          });
          approvalCheckpointSaved = true;
        },
        // An MCP `input_required` pause is a NON-TERMINAL exit: the loop parks the
        // run in `awaiting_input`, streams [DONE], and returns. Without this write
        // it parked with nothing recorded, `resume-input/` had no checkpoint to
        // claim, so the run was unresumable and the work already done was lost.
        // The durable transport has always written it; the inline one now does too.
        onInputCheckpoint: async (checkpoint) => {
          await saveCloudAgentInputCheckpoint(runDb, {
            userId,
            runId: run.id,
            sessionId: checkpoint.sessionId,
            turnId: checkpoint.turnId,
            nextEventSequence: checkpoint.nextEventSequence,
            completedSteps: checkpoint.completedSteps,
            request: buildApprovalCheckpointRequest(
              processed.chatRequest,
              processed.callerToolFields,
              processed.turnAttachments,
              processed.modelSelection,
              processed.turnToolProhibition,
              checkpoint.toolSchemaState,
              processed.contextPolicySnapshot,
              processed.largeFileTurn,
              checkpoint.turnTrust ?? processed.untrustedContextPresent,
              processed.llmRequest.turnContext,
              processed.assistantContinuationSeed,
            ),
            messages: checkpoint.messages,
            pendingToolCalls: checkpoint.pendingToolCalls,
            inputRequests: checkpoint.inputRequests,
            requestState: checkpoint.requestState,
            events: checkpoint.events,
          });
          approvalCheckpointSaved = true;
        },
        onDeviceCheckpoint: async (checkpoint) => {
          await saveCloudAgentDeviceCheckpoint(runDb, {
            userId,
            runId: run.id,
            sessionId: checkpoint.sessionId,
            turnId: checkpoint.turnId,
            nextEventSequence: checkpoint.nextEventSequence,
            completedSteps: checkpoint.completedSteps,
            request: buildApprovalCheckpointRequest(
              processed.chatRequest,
              processed.callerToolFields,
              processed.turnAttachments,
              processed.modelSelection,
              processed.turnToolProhibition,
              checkpoint.toolSchemaState,
              processed.contextPolicySnapshot,
              processed.largeFileTurn,
              checkpoint.turnTrust ?? processed.untrustedContextPresent,
              processed.llmRequest.turnContext,
              processed.assistantContinuationSeed,
            ),
            messages: checkpoint.messages,
            pendingToolCalls: checkpoint.pendingToolCalls,
            deviceStep: checkpoint.deviceStep,
            events: checkpoint.events,
          });
          approvalCheckpointSaved = true;
        },
      });

      const agentStream = buildManagedAgentStream({
        generator: withCloudAgentRunCancellation(toolLoopGen, {
          db: runDb,
          userId,
          runId: run.id,
          controller: toolLoopCancellation,
          ...(readerCanReattach && !isAgiWorkTurn
            ? {
                unread: {
                  requestId: processed.requestId,
                  silenceMs: unreadSilenceMs({
                    model: processed.llmRequest.model,
                    effort: processed.llmRequest.effort,
                    usesTools,
                  }),
                },
              }
            : {}),
        }),
        processed,
        usage: toolLoopUsage,
        userId,
        getServingRequest: () => toolLoopServing,
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
        runJournal: { db: runDb, userId, runId: run.id },
        safetyDeclined: () => toolLoopSafetyDeclined,
        providerFault: () => toolLoopProviderFault,
        // A turn the provider blocked starts no auto-memory call: nothing is
        // extracted or saved from a prompt the safety layer refused.
        onTerminal: (outcome, details) =>
          (details?.safetyDeclined
            ? Promise.resolve()
            : recordManagedAutoMemoryTurn({
                db: runDb,
                userId,
                processed,
                outcome,
              })
          ).finally(releaseTurnLifetime),
        preserveAwaitingInputOnCancel: () => approvalCheckpointSaved,
        ...(readerCanReattach
          ? {
              survivesReaderDisconnect: (drain: Promise<void>) => {
                void drain.finally(releaseTurnLifetime);
              },
            }
          : {}),
      });

      const streamHeaders = baseAgentHeaders();
      streamHeaders['X-AGI-Tool-Loop'] = 'active';

      return runReply(agentStream, streamHeaders);
    }

    // The turn without tools that nothing can follow: a temporary chat, one that replaces an
    // earlier turn, the developer API and the surfaces that do not re-attach.
    const adapterProvider = ADAPTER_PROVIDERS[processed.provider];
    if (adapterProvider) {
      const refused = await runlessTurnRefusal(
        userId,
        processed,
        requestDb,
        subscription.plan_tier,
        refusedQuestion,
      );
      if (refused) return refused;
      // Captured BEFORE startProviderStream's error-detection peek, which
      // awaits the first StreamChunk -- taking this timestamp any later
      // would measure the peek's own wait, not the real time-to-first-token.
      // See buildAdapterStreamResponse's docstring.
      const streamStartedAt = Date.now();

      // Managed failover: the rotation point is startProviderStream's
      // first-chunk peek, so a rotated attempt has BY CONSTRUCTION delivered
      // nothing to the client (the peek either throws before any chunk is
      // consumable, or the attempt is committed and later failures surface
      // mid-stream). One managed-
      // usage reservation spans all attempts; the attempt view swaps the
      // serving model so attribution and settlement follow it.
      const failover = createFailoverPlan(processed, {
        signal: request.signal,
        isProviderDispatchable: (candidate) => Boolean(ADAPTER_PROVIDERS[candidate]),
        modelPolicy: processed.modelPolicy ?? null,
        ...breakers,
        onResilienceObservation: recordResilienceObservation,
        ...(processed.freeLane ? { onAttemptFailure: observeFreeLaneAttemptFailure } : {}),
      });
      let attemptProcessed: ProcessedRequest = processed;
      let attemptAdapterProvider = adapterProvider;
      const turnFirstTokenDeadlines = firstTokenDeadlinesFor(
        processed.llmRequest.model,
        processed.llmRequest.effort,
      );
      for (;;) {
        const covered = await coveredCall(attemptProcessed);
        if (covered instanceof NextResponse) return covered;
        attemptProcessed = covered;
        let chunks: AsyncIterable<StreamChunk>;
        try {
          const adapter = attemptAdapterProvider.buildAdapter(attemptProcessed);
          const chatRequest = attemptAdapterProvider.buildChatRequest(attemptProcessed);
          chunks = await timePhase(CHAT_TURN_PHASE.providerStream, () =>
            startProviderStreamWithinTurnDeadlines(
              adapter,
              chatRequest,
              request.signal,
              attemptAdapterProvider.mapError,
              {
                firstTokenMs: firstTokenDeadlineMs(
                  Date.now() - streamStartedAt,
                  turnFirstTokenDeadlines,
                ),
                firstTokenDeadlines: turnFirstTokenDeadlines,
                streamMs: nestedDeadlineMs(
                  PROVIDER_STREAM_DEADLINE_MS,
                  CHAT_TOOL_LOOP_BUDGET_MS,
                  Date.now() - streamStartedAt,
                ),
              },
            ),
          );
        } catch (error) {
          const budgetLeft = hasFirstTokenBudgetLeft(
            Date.now() - streamStartedAt,
            turnFirstTokenDeadlines,
          );
          if (!budgetLeft) {
            logger.warn(
              {
                requestId: attemptProcessed.requestId,
                provider: attemptProcessed.provider,
                model: attemptProcessed.chatRequest.model,
                elapsedMs: Date.now() - streamStartedAt,
              },
              'First-token budget for this turn is spent; refusing to try another route',
            );
          }
          // The start above has already asked this route as often as it may be asked.
          const nextAttempt = budgetLeft
            ? failover.next(error, { step: FIRST_PROVIDER_STEP })
            : null;
          const nextAdapterProvider = nextAttempt ? ADAPTER_PROVIDERS[nextAttempt.provider] : null;
          if (nextAttempt && nextAdapterProvider) {
            attemptProcessed = nextAttempt.processed;
            attemptAdapterProvider = nextAdapterProvider;
            continue;
          }
          const classified = classifyError(error);
          if (attemptProcessed.chatSurface !== 'api' && isStructuredSafetyStop(classified)) {
            chunks = providerBlockedBeforeContent(classified.code);
          } else {
            const settled = await settleUndeliveredCall({
              processed: attemptProcessed,
              userId,
              startedAt: streamStartedAt,
              signal: request.signal,
              errorClass: classified.category,
              failure: { error },
            });
            if (!settled) {
              await refundFailedReservation(
                userId,
                attemptProcessed,
                'streaming_failure',
                classified.category,
              );
            }
            if (!replacementPending) {
              await recordFailedTurn(attemptProcessed, userId, request.signal);
            }
            return buildUpstreamErrorResponse(
              error,
              attemptProcessed.provider,
              attemptProcessed.chatRequest.model,
              attemptProcessed.requestedModel,
              userId,
              attemptProcessed.requestId,
              'streaming',
              {
                isolatedCredential: servedOnIsolatedPromotionCredential(attemptProcessed),
                zeroDataRetentionOnly: attemptProcessed.zeroDataRetentionOnly,
              },
            );
          }
        }

        const servedAttempt = attemptProcessed;
        const unreplaced = await replaceEarlierTurn(undefined, (errorClass) =>
          settleUndeliveredCall({
            processed: servedAttempt,
            userId,
            startedAt: streamStartedAt,
            signal: request.signal,
            errorClass,
            failure: {
              used: {
                ...createUsageAccumulator(),
                inputTokens: servedAttempt.estimatedPromptTokens,
              },
            },
          }),
        );
        if (unreplaced) {
          // The first chunk is already read; leaving the loop closes the provider's stream.
          for await (const _chunk of chunks) break;
          return unreplaced;
        }

        return buildAdapterStreamResponse(
          request,
          chunks,
          attemptProcessed,
          userId,
          streamStartedAt,
          attemptAdapterProvider.wireMode,
          () =>
            recordManagedAutoMemoryTurn({
              request,
              userId,
              processed: attemptProcessed,
              outcome: 'completed',
            }),
        );
      }
    }

    // A provider id outside `ADAPTER_PROVIDERS` is refunded and refused, so a
    // catalog change that produced one fails as an ordinary error response.
    await refundFailedReservation(userId, processed, 'streaming_failure', 'unsupported_provider');
    return buildUpstreamErrorResponse(
      new Error(`Provider "${processed.provider}" is not supported.`),
      processed.provider,
      processed.chatRequest.model,
      processed.requestedModel,
      userId,
      processed.requestId,
      'streaming',
    );
  }

  // Non-streaming path
  const nonStreamAdapterProvider = ADAPTER_PROVIDERS[processed.provider];
  if (nonStreamAdapterProvider) {
    const refused = await runlessTurnRefusal(
      userId,
      processed,
      requestDb,
      subscription.plan_tier,
      refusedQuestion,
    );
    if (refused) return refused;
    // Same managed-failover semantics as the streaming path. Non-streaming
    // drains the ENTIRE provider response before anything reaches the
    // client, so every failure here is pre-first-byte by construction and a
    // failed attempt's partial content is discarded with its drain.
    const failover = createFailoverPlan(processed, {
      signal: request.signal,
      isProviderDispatchable: (candidate) => Boolean(ADAPTER_PROVIDERS[candidate]),
      modelPolicy: processed.modelPolicy ?? null,
      ...breakers,
      onResilienceObservation: recordResilienceObservation,
      ...(processed.freeLane ? { onAttemptFailure: observeFreeLaneAttemptFailure } : {}),
    });
    let attemptProcessed: ProcessedRequest = processed;
    let attemptAdapterProvider = nonStreamAdapterProvider;
    const nonStreamStartedAt = Date.now();
    const nonStreamFirstTokenDeadlines = firstTokenDeadlinesFor(
      processed.llmRequest.model,
      processed.llmRequest.effort,
    );
    for (;;) {
      const covered = await coveredCall(attemptProcessed);
      if (covered instanceof NextResponse) return covered;
      attemptProcessed = covered;
      let llmResponse;
      try {
        const adapter = attemptAdapterProvider.buildAdapter(attemptProcessed);
        const chatRequest = attemptAdapterProvider.buildChatRequest(attemptProcessed);
        const elapsedMs = Date.now() - nonStreamStartedAt;
        llmResponse = await drainToLlmResponse(
          await startProviderStreamWithinTurnDeadlines(
            adapter,
            chatRequest,
            request.signal,
            attemptAdapterProvider.mapError,
            {
              firstTokenMs: firstTokenDeadlineMs(elapsedMs, nonStreamFirstTokenDeadlines),
              firstTokenDeadlines: nonStreamFirstTokenDeadlines,
              streamMs: nestedDeadlineMs(
                PROVIDER_STREAM_DEADLINE_MS,
                CHAT_TOOL_LOOP_BUDGET_MS,
                elapsedMs,
              ),
              model: chatRequest.model,
            },
          ),
          attemptProcessed.llmRequest.model,
          attemptAdapterProvider.mapError,
          attemptAdapterProvider.wireMode,
        );
      } catch (error) {
        const nextAttempt = failover.next(error, { step: FIRST_PROVIDER_STEP });
        const nextAdapterProvider = nextAttempt ? ADAPTER_PROVIDERS[nextAttempt.provider] : null;
        if (nextAttempt && nextAdapterProvider) {
          attemptProcessed = nextAttempt.processed;
          attemptAdapterProvider = nextAdapterProvider;
          continue;
        }
        const errorClass = classifyError(error).category;
        const settled = await settleUndeliveredCall({
          processed: attemptProcessed,
          userId,
          startedAt: nonStreamStartedAt,
          signal: request.signal,
          errorClass,
          failure: { error },
        });
        if (!settled) {
          await refundFailedReservation(userId, attemptProcessed, 'request_failure', errorClass);
        }
        if (!replacementPending) {
          await recordFailedTurn(attemptProcessed, userId, request.signal);
        }
        return buildUpstreamErrorResponse(
          error,
          attemptProcessed.provider,
          attemptProcessed.chatRequest.model,
          attemptProcessed.requestedModel,
          userId,
          attemptProcessed.requestId,
          'non-streaming',
          {
            isolatedCredential: servedOnIsolatedPromotionCredential(attemptProcessed),
            zeroDataRetentionOnly: attemptProcessed.zeroDataRetentionOnly,
          },
        );
      }

      const servedAttempt = attemptProcessed;
      const answer = llmResponse;
      const unreplaced = await replaceEarlierTurn(undefined, (errorClass) =>
        settleUndeliveredCall({
          processed: servedAttempt,
          userId,
          startedAt: nonStreamStartedAt,
          signal: request.signal,
          errorClass,
          failure: { used: usageOfUngivenAnswer(answer) },
        }),
      );
      if (unreplaced) return unreplaced;

      return buildNonStreamResponse(request, llmResponse, attemptProcessed, userId, () =>
        recordManagedAutoMemoryTurn({
          request,
          userId,
          processed: attemptProcessed,
          outcome: 'completed',
        }),
      );
    }
  }

  await refundFailedReservation(userId, processed, 'request_failure', 'unsupported_provider');
  return buildUpstreamErrorResponse(
    new Error(`Provider "${processed.provider}" is not supported.`),
    processed.provider,
    processed.chatRequest.model,
    processed.requestedModel,
    userId,
    processed.requestId,
    'non-streaming',
  );
}

/**
 * Bound CONCURRENT managed turns per plan, to the billing catalog's
 * `maxConcurrentTurns`. The requests-per-minute limiter (`llm-completion`) and
 * spend do not bound concurrency: 30 simultaneous 10-minute streams pass a
 * per-minute limiter cleanly, so this stands between a plan's advertised
 * ceiling and unbounded parallel provider spend.
 *
 * Acquired after the auth gate, the first point with a userId AND a plan tier.
 * The acquire-and-attach pair lives in lib/turn-slot.ts so that the approve and
 * resume-input routes, which start the same kind of turn, inherit the ceiling
 * rather than having to remember it.
 */
async function handleChatCompletions(request: NextRequest): Promise<NextResponse | Response> {
  const turnTiming = createTurnTiming();
  return runWithPhaseTimer((timer) =>
    runWithTurnTiming(turnTiming, () => {
      const timingReporter: TurnTimingReporter = createTurnTimingReporter(turnTiming, () =>
        timer.attributes(),
      );
      return withSpan(CHAT_TURN_SPAN, { kind: 'server', domain: 'model' }, async (span) => {
        try {
          return timingReporter.finish(await admitAndDispatchTurn(request));
        } finally {
          span.setAttributes(timer.attributes());
        }
      });
    }),
  );
}

async function admitAndDispatchTurn(request: NextRequest): Promise<NextResponse | Response> {
  // 1. Auth + rate-limit + CSRF + subscription gate
  const authResult = await timePhase(CHAT_TURN_PHASE.authGate, () => runAuthGate(request));
  markTurnTiming(TURN_TIMING_SEGMENT.auth);
  if (!authResult.ok) return authResult.response;

  const { userId } = authResult;
  const idempotencyKey = request.headers.get('idempotency-key')?.trim();
  const response = await timePhase(CHAT_TURN_PHASE.turnSlot, () =>
    withManagedTurnSlot(
      {
        userId,
        planTier: authResult.subscription.plan_tier,
        turnKey:
          idempotencyKey && isManagedUsageIdempotencyKey(idempotencyKey)
            ? idempotencyKey
            : undefined,
        signal: request.signal,
      },
      () => dispatchChatCompletions(request, authResult),
      (slot) => refusalNamingRunningAnswer(request, authResult, slot),
    ),
  );
  if (authResult.termsNotice) attachHeaders(response, authResult.termsNotice);
  if (authResult.billingNotice) attachHeaders(response, authResult.billingNotice);
  return response;
}

/** A response built from a fetch keeps immutable headers; the notice is advisory, so skip it there. */
function attachHeaders(response: NextResponse | Response, headers: Record<string, string>): void {
  try {
    for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
  } catch {
    // Immutable headers: the turn itself is unaffected.
  }
}

export const POST = withCorsRoute(
  withAdmittedRateLimitHeaders(withErrorHandler(handleChatCompletions)),
);

export function OPTIONS(request: NextRequest) {
  return (
    handleCorsPreflightRequest(request) ??
    new NextResponse(null, { status: 204, headers: getSecurityHeaders() })
  );
}

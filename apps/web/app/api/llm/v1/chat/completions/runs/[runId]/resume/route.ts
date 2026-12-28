import 'server-only';
import {
  CONTEXT_POLICY_SNAPSHOT_KEY,
  CONTEXT_POLICY_RESTART_CODE,
  CONTEXT_POLICY_RESTART_MESSAGE,
  ContextPolicySnapshotSchema,
  contextPolicySnapshotIsCurrent,
} from '@/lib/services/context-policy-snapshot';

import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { PausedRunResumeRequestSchema } from '@agiworkforce/cloud-contracts';
import { withErrorHandler } from '@/lib/error-handler';
import {
  handleCorsPreflightRequest,
  getSecurityHeaders,
  getCorsHeaders,
  withCorsRoute,
} from '@/lib/cors';
import { resumeCouncilRun } from '@/lib/council/actions';
import { logger } from '@/lib/logger';
import { recordAuditEvent } from '@/lib/security-audit';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { runAuthGate, type AuthGateSuccess } from '../../../lib/auth-gate';
import { withManagedTurnSlot } from '../../../lib/turn-slot';
import { resumedTurnLimitResponse } from '../../../lib/conversation-turn-admission';
import {
  CloudAgentApprovalCheckpointConflictError,
  CloudAgentApprovalCheckpointNotFoundError,
  claimCloudAgentPauseCheckpoint,
  releaseCloudAgentPauseCheckpoint,
  withdrawCloudAgentRunPauseRequest,
  type ClaimedCloudAgentPauseCheckpoint,
} from '@/lib/services/cloud-agent-run-service';
import { boundDurableTurnStream } from '@/lib/workflows/durable-stream-bounds';
import { SSE_RESPONSE_HEADERS, withSseHeartbeat } from '../../../lib/sse-heartbeat';
import { withStreamEnvelope } from '../../../lib/stream-envelope';
import { addProjectSourcesHeader } from '@/lib/chat-project-sources';
import {
  checkpointRequestForResume,
  checkpointTurnToolProhibition,
  restoreCheckpointedTurn,
} from '../../../lib/approval-checkpoint-request';
import { applySecretHandlingToTexts } from '../../../lib/secret-handling-gate';
import { gateAgentTurn, startAgentTurn } from '../../../lib/agent-turn-start';

// Same tool loop as the completions route, same limit; a literal because Next reads it statically.
export const maxDuration = 300;

type RouteContext = { params: Promise<{ runId: string }> };
const RunIdSchema = z.string().uuid();

const SECRET_IN_GUIDANCE_MESSAGE =
  'This guidance was blocked because it appears to contain a secret, such as an API key or access token. Remove it and try again.';

function jsonError(message: string, status: number, code = 'paused_run_resume_invalid') {
  return NextResponse.json(
    { error: { message, type: 'invalid_request_error', code } },
    { status, headers: getSecurityHeaders() },
  );
}

function buildSyntheticRequest(
  request: NextRequest,
  claim: ClaimedCloudAgentPauseCheckpoint,
): NextRequest {
  const headers = new Headers(request.headers);
  headers.delete('content-length');
  if (!headers.has('idempotency-key')) headers.set('idempotency-key', randomUUID());
  return new NextRequest(request.url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...checkpointRequestForResume(claim.checkpoint.request, false),
      messages: claim.checkpoint.messages.map(
        ({ __canonicalThinking: _private, ...message }) => message,
      ),
      stream: true,
    }),
  });
}

async function releaseClaim(
  db: Awaited<ReturnType<typeof getUserScopedDb>>['db'],
  userId: string,
  claim: ClaimedCloudAgentPauseCheckpoint,
): Promise<void> {
  await releaseCloudAgentPauseCheckpoint(db, {
    userId,
    runId: claim.checkpoint.runId,
    checkpointId: claim.checkpoint.id,
    leaseToken: claim.leaseToken,
  }).catch((error) => {
    logger.error(
      { error, userId, runId: claim.checkpoint.runId },
      'Paused cloud agent run lease could not be released',
    );
  });
}

async function handlePausedRunResume(
  request: NextRequest,
  authResult: AuthGateSuccess,
  runId: string,
) {
  const { userId } = authResult;
  const { db, organizationId } = await getUserScopedDb(request);

  let fields;
  try {
    const parsed = PausedRunResumeRequestSchema.safeParse(await request.json());
    if (!parsed.success) return jsonError('Invalid resume request.', 400);
    fields = parsed.data;
  } catch {
    return jsonError('Invalid JSON in resume request.', 400);
  }

  const withdrawn = await withdrawCloudAgentRunPauseRequest(db, { userId, runId });
  if (withdrawn) {
    await recordAuditEvent({
      userId,
      organizationId,
      eventType: 'agent_run_lifecycle_changed',
      request,
      detail: { resourceId: runId, status: 'pause_withdrawn' },
    });
    return NextResponse.json(
      { run: withdrawn },
      { headers: { ...getCorsHeaders(request), ...getSecurityHeaders() } },
    );
  }

  const gated = await gateAgentTurn(request, authResult);
  if (gated) return gated;

  const guidanceGate = await applySecretHandlingToTexts(userId, [fields.guidance ?? '']);
  if (guidanceGate.action === 'blocked') return jsonError(SECRET_IN_GUIDANCE_MESSAGE, 400);
  const guidance =
    guidanceGate.action === 'redacted' ? guidanceGate.texts[0] || undefined : fields.guidance;

  // A council keeps its own place and has no turn to rebuild: it is set to work again.
  const council = await resumeCouncilRun(db, {
    runId,
    userId,
    organizationId: organizationId ?? null,
    ...(guidance ? { guidance } : {}),
  });
  if (council) {
    await recordAuditEvent({
      userId,
      organizationId,
      eventType: 'agent_run_lifecycle_changed',
      request,
      detail: { resourceId: runId, status: 'resumed' },
    });
    return NextResponse.json(
      { run: council },
      { headers: { ...getCorsHeaders(request), ...getSecurityHeaders() } },
    );
  }

  let claim: ClaimedCloudAgentPauseCheckpoint;
  try {
    claim = await claimCloudAgentPauseCheckpoint(db, { userId, runId, leaseSeconds: 86_400 });
  } catch (error) {
    if (error instanceof CloudAgentApprovalCheckpointNotFoundError) {
      return jsonError('This task is not paused.', 409, 'run_not_paused');
    }
    if (error instanceof CloudAgentApprovalCheckpointConflictError) {
      return jsonError('This task is already resuming.', 409, 'run_already_resuming');
    }
    throw error;
  }
  const overTurnLimit = await resumedTurnLimitResponse(db, {
    userId,
    runId: claim.checkpoint.runId,
    planTier: authResult.subscription.plan_tier,
  });
  if (overTurnLimit) {
    await releaseClaim(db, userId, claim);
    return overTurnLimit;
  }

  // The person pressed Resume on their own run, so the turn is attended, and it
  // resumes under the same workspace controls as the turn it continues.
  const started = await startAgentTurn({
    request,
    authResult,
    db,
    attendance: 'attended',
    prepare: async () => {
      const savedContextPolicy = ContextPolicySnapshotSchema.safeParse(
        claim.checkpoint.request[CONTEXT_POLICY_SNAPSHOT_KEY],
      );
      if (
        !savedContextPolicy.success ||
        !(await contextPolicySnapshotIsCurrent(db, userId, organizationId, savedContextPolicy.data))
      ) {
        return {
          response: jsonError(CONTEXT_POLICY_RESTART_MESSAGE, 409, CONTEXT_POLICY_RESTART_CODE),
        };
      }
      return {
        request: buildSyntheticRequest(request, claim),
        options: {
          turnToolProhibition: checkpointTurnToolProhibition(claim.checkpoint.request),
          contextPolicySnapshot: savedContextPolicy.data,
          resumedCheckpoint: { guidance },
        },
      };
    },
    afterProcess: (processed) => restoreCheckpointedTurn(processed, claim.checkpoint),
    run: async () => ({ runId }),
    closeRunOnStartFailure: false,
    turn: {
      onDurableUnavailable: 'inline',
      signal: request.signal,
      completionReason: 'tool_loop_pause_resume_completed',
      cancellationReason: 'client_cancelled_tool_loop_pause_resume',
      continuation: {
        eventSessionId: claim.checkpoint.sessionId,
        eventTurnId: claim.checkpoint.turnId,
        initialEventSequence: claim.checkpoint.nextEventSequence,
        initialCompletedSteps: claim.checkpoint.completedSteps,
        invocationContinuation: true,
        resumedFromPause: guidance ? { guidance } : {},
      },
      predecessorApproval: {
        checkpointId: claim.checkpoint.id,
        leaseToken: claim.leaseToken,
      },
    },
    onRefused: () => releaseClaim(db, userId, claim),
    logContext: 'Paused run continuation',
  });
  if (!started.ok) return started.response;
  const { processed, turn } = started;
  await recordAuditEvent({
    userId,
    organizationId,
    eventType: 'agent_run_lifecycle_changed',
    request,
    detail: { resourceId: runId, status: 'resumed' },
  });

  const streamHeaders: Record<string, string> = {
    ...SSE_RESPONSE_HEADERS,
    'X-AGI-Tool-Loop': 'resume-paused',
    'X-AGI-Agent-Run-Id': runId,
    'X-AGI-Agent-Run-URL': `/api/llm/v1/chat/completions/runs/${encodeURIComponent(runId)}`,
    'X-AGI-Agent-Transport': turn.transport,
    ...getCorsHeaders(request),
    ...getSecurityHeaders(),
  };
  if (turn.workflowRunId) streamHeaders['X-AGI-Workflow-Run-Id'] = turn.workflowRunId;
  if (processed.quotaWarningHeader) streamHeaders['X-Quota-Warning'] = processed.quotaWarningHeader;
  addProjectSourcesHeader(streamHeaders, processed);

  const body =
    turn.transport === 'durable' && turn.workflowRunId
      ? boundDurableTurnStream({
          readable: turn.readable,
          db,
          userId,
          runId,
          workflowRunId: turn.workflowRunId,
          requestId: processed.requestId,
        })
      : turn.readable;

  const enveloped = withStreamEnvelope(body, {
    conversationId: processed.conversationId ?? undefined,
    turnId: processed.assistantMessageId ?? undefined,
    startSequence: claim.checkpoint.nextEventSequence,
  });

  return new NextResponse(withSseHeartbeat(enveloped), { headers: streamHeaders });
}

async function admitAndDispatchResume(
  request: NextRequest,
  context: RouteContext,
): Promise<NextResponse | Response> {
  const parsedRunId = RunIdSchema.safeParse((await context.params).runId);
  if (!parsedRunId.success) return jsonError('Cloud agent run not found', 404, 'not_found');
  const authResult = await runAuthGate(request);
  if (!authResult.ok) return authResult.response;

  return withManagedTurnSlot(
    {
      userId: authResult.userId,
      planTier: authResult.subscription.plan_tier,
      turnKey: parsedRunId.data,
      signal: request.signal,
    },
    () => handlePausedRunResume(request, authResult, parsedRunId.data),
  );
}

export const POST = withCorsRoute(withErrorHandler(admitAndDispatchResume));

export function OPTIONS(request: NextRequest) {
  return (
    handleCorsPreflightRequest(request) ??
    new NextResponse(null, { status: 204, headers: getSecurityHeaders() })
  );
}

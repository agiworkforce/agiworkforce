import { contextPolicySnapshotFixture } from '@/lib/services/__tests__/fixtures/context-policy-snapshot';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type TurnAdmissionModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/conversation-turn-admission');
const turnAdmission = vi.hoisted(() => ({
  resumedTurnLimitResponse: vi.fn(async (..._args: unknown[]): Promise<Response | null> => null),
}));
vi.mock(
  '@/app/api/llm/v1/chat/completions/lib/conversation-turn-admission',
  async (importOriginal) => ({
    ...(await importOriginal<TurnAdmissionModule>()),
    resumedTurnLimitResponse: turnAdmission.resumedTurnLimitResponse,
  }),
);
import { NextRequest, NextResponse } from 'next/server';
import { getDefaultAutoRoutingProfile } from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/cloud-agent-run-service');
type ScanModule1 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule2 = typeof import('../lib/request-processor');
type FreeTrialModule = typeof import('@/lib/services/free-trial-service');

const PRIORITY_REQUESTS = {
  priority: {
    method: 'elicitation/create',
    params: {
      mode: 'form',
      message: 'Which priority?',
      requestedSchema: {
        type: 'object',
        properties: { priority: { type: 'string', enum: ['low', 'high'] } },
        required: ['priority'],
      },
    },
  },
};
const PRIORITY_ANSWER = { priority: { action: 'accept', content: { priority: 'high' } } };

const RUN_ID = '0190a000-0000-7000-8000-000000000001';
const CHECKPOINT_ID = '0190a000-0000-7000-8000-000000000002';
const LEASE_TOKEN = '0190a000-0000-7000-8000-000000000003';
const CONVERSATION_ID = '0190a000-0000-7000-8000-000000000004';

const mockRunAuthGate = vi.fn();
vi.mock('../lib/auth-gate', () => ({
  runAuthGate: (...args: unknown[]) => mockRunAuthGate(...args),
}));

const gateMocks = vi.hoisted(() => ({
  managedCompute: vi.fn(() => null as unknown),
  orgPolicy: vi.fn(async () => null as unknown),
  spendLimit: vi.fn(async () => null as unknown),
}));

vi.mock('@/lib/managed-compute-gate', () => ({
  resolveWorkspaceControlsForRequest: async () => ({ ok: true, controls: null }),
  buildWorkspaceFeatureGateResponse: vi.fn(async () => null),
  buildManagedComputeGateResponse: gateMocks.managedCompute,
  buildOrganizationPolicyGateResponse: gateMocks.orgPolicy,
  buildModelPolicyGateResponse: async () => null,
  buildSpendLimitGateResponse: gateMocks.spendLimit,
}));

const mockProcessRequest = vi.fn();
vi.mock('../lib/request-processor', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  processRequest: (...args: unknown[]) => mockProcessRequest(...args),
  toManagedSkillFromUserSkill: vi.fn(),
  resolveNativeSearchMaxUses: () => 3,
  extractTextContent: (content: unknown) => (typeof content === 'string' ? content : ''),
}));

const mockRunToolLoop = vi.fn();
const toolMocks = vi.hoisted(() => ({
  loadOperatorTools: vi.fn(async () => []),
  loadConnectorTools: vi.fn(async () => []),
}));
vi.mock('../lib/tool-loop', () => ({
  runToolLoop: (...args: unknown[]) => mockRunToolLoop(...args),
  loadMcpToolDefs: toolMocks.loadOperatorTools,
}));

vi.mock('@/lib/user-connector-tools', () => ({
  loadUserConnectorToolDefs: toolMocks.loadConnectorTools,
  makeUserConnectorExecutor: vi.fn(),
}));

const workflowMocks = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock('@/lib/workflows/start-cloud-agent-workflow', () => ({
  runCloudAgentTurn: workflowMocks.start,
}));

const db = { query: vi.fn(), transaction: vi.fn() };
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({ db, userId: 'user-1', organizationId: null })),
}));

const checkpointMocks = vi.hoisted(() => ({
  claim: vi.fn(),
  release: vi.fn(async () => undefined),
}));

vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  claimCloudAgentInputCheckpoint: checkpointMocks.claim,
  releaseCloudAgentInputCheckpoint: checkpointMocks.release,
}));

const managedUsageMocks = vi.hoisted(() => ({
  providerStarted: vi.fn(async () => undefined),
  finalizeRequest: vi.fn(async () => ({
    requestStatus: 'released',
    operationResult: 'finalized',
    settlementStatus: 'succeeded',
    actualCostCents: 0,
  })),
}));

vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  markManagedUsageProviderStarted: managedUsageMocks.providerStarted,
  finalizeManagedUsageRequest: managedUsageMocks.finalizeRequest,
}));

const freeTrialMocks = vi.hoisted(() => ({ settle: vi.fn(async () => 0) }));
vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<FreeTrialModule>()),
  settleFreeTrialRequest: freeTrialMocks.settle,
}));

import {
  CloudAgentInputResponseError,
  CloudAgentApprovalCheckpointNotFoundError,
  CloudAgentApprovalCheckpointExpiredError,
} from '@/lib/services/cloud-agent-run-service';
import { buildApprovalCheckpointRequest } from '../lib/approval-checkpoint-request';
import type { ModelSelection } from '../lib/capability-preamble';
import type { ChatCompletionRequest } from '../lib/request-processor';
import { POST } from './route';

const suspendedMessages = [
  { role: 'user', content: 'create a task' },
  {
    role: 'assistant',
    content: '',
    tool_calls: [
      {
        id: 'call_1',
        type: 'function',
        function: { name: 'mcp__custom-abc123__create_task', arguments: '{"title":"ship it"}' },
      },
    ],
    __canonicalThinking: [{ type: 'thinking', thinking: 'private', signature: 'signed' }],
  },
];

const claimedCheckpoint = {
  checkpoint: {
    id: CHECKPOINT_ID,
    runId: RUN_ID,
    userId: 'user-1',
    version: 2,
    sessionId: CONVERSATION_ID,
    turnId: 'original-turn-1',
    nextEventSequence: 7,
    completedSteps: 1,
    request: {
      x_context_policy_snapshot: contextPolicySnapshotFixture(),
      model: 'claude-test',
      stream: true,
      conversation_id: CONVERSATION_ID,
      work_mode: 'agiwork',
    },
    messages: suspendedMessages,
    pendingToolCalls: [
      {
        id: 'call_1',
        qualifiedName: 'mcp__custom-abc123__create_task',
        args: { title: 'ship it' },
      },
    ],
    state: 'resuming',
    leaseToken: LEASE_TOKEN,
    leaseExpiresAt: '2026-07-18T00:15:00.000Z',
    resolvedAt: null,
    createdAt: '2026-07-18T00:00:00.000Z',
    updatedAt: '2026-07-18T00:00:00.000Z',
    inputRequests: { call_1: PRIORITY_REQUESTS },
    requestState: { call_1: { requestState: 'token-1', round: 0 } },
  },
  resumptions: [
    {
      toolCallId: 'call_1',
      inputResponses: PRIORITY_ANSWER,
      requestState: 'token-1',
      round: 1,
    },
  ],
  leaseToken: LEASE_TOKEN,
};

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/llm/v1/chat/completions/resume-input', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': 'agi.chat.web.tool-input.resume-1',
      'X-AGI-Origin-Surface': 'web',
    },
    body: JSON.stringify(body),
  });
}

function resumeBody(toolCallId = 'call_1') {
  return {
    run_id: RUN_ID,
    tool_inputs: [{ tool_call_id: toolCallId, input_responses: PRIORITY_ANSWER }],
  };
}

const freeTrialReservation = {
  userId: 'user-1',
  requestId: 'resume-request-1',
  reservedMicrousd: 5_000_000,
};

function freeProcessedRequest() {
  const { managedUsage: _managedUsage, ...processed } = processedRequest();
  return { ...processed, subscriptionTier: 'free', freeTrial: freeTrialReservation };
}

function processedRequest() {
  return {
    ok: true,
    requestId: 'resume-request-1',
    conversationId: CONVERSATION_ID,
    provider: 'anthropic',
    requestedModel: 'claude-test',
    subscriptionTier: 'premium',
    chatRequest: {
      model: 'claude-test',
      messages: suspendedMessages.map(({ __canonicalThinking: _p, ...message }) => message),
      stream: true,
      work_mode: 'agiwork',
    },
    llmRequest: {
      model: 'claude-test',
      messages: suspendedMessages.map(({ __canonicalThinking: _p, ...message }) => message),
      max_tokens: 4096,
      stream: true,
    },
    quotaWarningHeader: null,
    managedUsage: {
      db,
      userId: 'user-1',
      idempotencyKey: 'agi.chat.web.tool-input.resume-1',
      requestHash: 'request-hash',
      leaseToken: LEASE_TOKEN,
      estimatedCostCents: 4,
    },
  };
}

describe('POST /api/llm/v1/chat/completions/resume-input, durable MRTR boundary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gateMocks.managedCompute.mockReturnValue(null);
    gateMocks.orgPolicy.mockResolvedValue(null);
    gateMocks.spendLimit.mockResolvedValue(null);
    db.query.mockResolvedValue([]);
    mockRunAuthGate.mockResolvedValue({
      ok: true,
      userId: 'user-1',
      token: 'tok',
      subscription: { plan_tier: 'premium' },
    });
    checkpointMocks.claim.mockResolvedValue(claimedCheckpoint);
    mockProcessRequest.mockResolvedValue(processedRequest());
    workflowMocks.start.mockResolvedValue({
      transport: 'durable',
      workflowRunId: 'wrun_input_1',
      readable: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
          controller.close();
        },
      }),
    });
    mockRunToolLoop.mockReturnValue(
      (async function* () {
        yield new TextEncoder().encode('data: [DONE]\n\n');
      })(),
    );
  });

  it.each([
    [
      'a value outside the enum',
      { priority: { action: 'accept', content: { priority: 'urgent' } } },
    ],
    [
      'a field the server did not ask for',
      {
        priority: { action: 'accept', content: { priority: 'high', token: 'x' } },
      },
    ],
    ['a missing required field', { priority: { action: 'accept', content: {} } }],
    ['an answer key the server did not ask', { other: { action: 'cancel' } }],
  ])('refuses %s before any turn work and releases the lease', async (_case, answer) => {
    checkpointMocks.claim.mockResolvedValue({
      ...claimedCheckpoint,
      resumptions: [{ ...claimedCheckpoint.resumptions[0]!, inputResponses: answer }],
    });
    const response = await POST(
      makeRequest({
        run_id: RUN_ID,
        tool_inputs: [{ tool_call_id: 'call_1', input_responses: answer }],
      }),
    );
    expect(response.status).toBe(400);
    expect(checkpointMocks.release).toHaveBeenCalledTimes(1);
    expect(mockProcessRequest).not.toHaveBeenCalled();
    expect(workflowMocks.start).not.toHaveBeenCalled();
  });

  it.each(['decline', 'cancel'] as const)(
    'threads an explicit %s through to the server',
    async (action) => {
      const answer = { priority: { action } };
      checkpointMocks.claim.mockResolvedValue({
        ...claimedCheckpoint,
        resumptions: [{ ...claimedCheckpoint.resumptions[0]!, inputResponses: answer }],
      });
      const response = await POST(
        makeRequest({
          run_id: RUN_ID,
          tool_inputs: [{ tool_call_id: 'call_1', input_responses: answer }],
        }),
      );
      expect(response.status).toBe(200);
      const continuation = workflowMocks.start.mock.calls[0]?.[0] as {
        continuation: { resume: { inputResponses: Array<{ inputResponses: unknown }> } };
      };
      expect(continuation.continuation.resume.inputResponses[0]?.inputResponses).toEqual(answer);
    },
  );

  it.each([
    undefined,
    { ...contextPolicySnapshotFixture(), version: 2 },
    contextPolicySnapshotFixture('other-user'),
    contextPolicySnapshotFixture('user-1', 'other-org'),
    {
      ...contextPolicySnapshotFixture(),
      policy: { ...contextPolicySnapshotFixture().policy, allowMemory: false },
    },
  ])(
    'releases the claim before processing an invalid or changed policy snapshot: %j',
    async (snapshot) => {
      const original = claimedCheckpoint;
      checkpointMocks.claim.mockResolvedValue({
        ...original,
        checkpoint: {
          ...original.checkpoint,
          request: { ...original.checkpoint.request, x_context_policy_snapshot: snapshot },
        },
      });
      const response = await POST(makeRequest(resumeBody()));
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({
        error: { code: 'context_policy_restart_required' },
      });
      expect(checkpointMocks.release).toHaveBeenCalledOnce();
      expect(mockProcessRequest).not.toHaveBeenCalled();
      expect(workflowMocks.start).not.toHaveBeenCalled();
    },
  );

  it('refuses an input request that is not a renderable elicitation', async () => {
    checkpointMocks.claim.mockResolvedValue({
      ...claimedCheckpoint,
      checkpoint: {
        ...claimedCheckpoint.checkpoint,
        inputRequests: { call_1: { priority: { method: 'sampling/createMessage', params: {} } } },
      },
    });
    const response = await POST(makeRequest(resumeBody()));
    expect(response.status).toBe(400);
    expect(checkpointMocks.release).toHaveBeenCalledTimes(1);
    expect(workflowMocks.start).not.toHaveBeenCalled();
  });

  it('keeps current Google-data routing refusal ahead of provider execution', async () => {
    mockProcessRequest.mockResolvedValue({
      ok: false,
      response: NextResponse.json(
        {
          error: { code: 'no_training_model_unavailable' },
        },
        { status: 503 },
      ),
    });
    const response = await POST(makeRequest(resumeBody()));
    expect(response.status).toBe(503);
    expect(checkpointMocks.release).toHaveBeenCalledOnce();
    expect(managedUsageMocks.providerStarted).not.toHaveBeenCalled();
    expect(workflowMocks.start).not.toHaveBeenCalled();
  });

  it('rejects a malformed body before claiming a checkpoint', async () => {
    const response = await POST(makeRequest({ tool_inputs: [] }));

    expect(response.status).toBe(400);
    expect(checkpointMocks.claim).not.toHaveBeenCalled();
    expect(mockProcessRequest).not.toHaveBeenCalled();
  });

  it('rejects a forged tool call id against the server-owned pending set', async () => {
    checkpointMocks.claim.mockRejectedValue(new CloudAgentInputResponseError());

    const response = await POST(makeRequest(resumeBody('call_forged')));

    expect(response.status).toBe(400);
    expect(mockProcessRequest).not.toHaveBeenCalled();
    expect(workflowMocks.start).not.toHaveBeenCalled();
  });

  it('does not disclose a run without a tenant-owned pending input checkpoint', async () => {
    checkpointMocks.claim.mockRejectedValue(new CloudAgentApprovalCheckpointNotFoundError());

    const response = await POST(makeRequest(resumeBody()));

    expect(response.status).toBe(404);
    expect(mockProcessRequest).not.toHaveBeenCalled();
  });

  it('rejects an expired input checkpoint with 410', async () => {
    checkpointMocks.claim.mockRejectedValue(new CloudAgentApprovalCheckpointExpiredError());

    const response = await POST(makeRequest(resumeBody()));

    expect(response.status).toBe(410);
    expect(workflowMocks.start).not.toHaveBeenCalled();
  });

  it('moderates the resumed transcript as a resume, with the guidance it carries', async () => {
    const response = await POST(makeRequest({ ...resumeBody(), guidance: 'Use the short form.' }));
    await response.text();

    expect(mockProcessRequest.mock.calls[0]![2]).toMatchObject({
      resumedCheckpoint: { guidance: 'Use the short form.' },
    });
  });

  it('keeps the email a paused send was approved for', async () => {
    const [call] = claimedCheckpoint.checkpoint.pendingToolCalls;
    checkpointMocks.claim.mockResolvedValue({
      ...claimedCheckpoint,
      checkpoint: {
        ...claimedCheckpoint.checkpoint,
        pendingToolCalls: [{ ...call, shownContentHash: 'c'.repeat(64) }],
      },
    });
    await (await POST(makeRequest(resumeBody()))).text();
    expect(workflowMocks.start).toHaveBeenCalledWith(
      expect.objectContaining({
        continuation: expect.objectContaining({
          resume: expect.objectContaining({ shownContentHashes: { call_1: 'c'.repeat(64) } }),
        }),
      }),
    );
  });

  it('rebuilds validation from trusted state and threads the collected responses into the continuation', async () => {
    const response = await POST(makeRequest(resumeBody()));
    await response.text();

    const syntheticRequest = mockProcessRequest.mock.calls[0]![0] as NextRequest;
    const syntheticBody = (await syntheticRequest.json()) as Record<string, unknown>;
    expect(syntheticBody).toMatchObject({ model: 'claude-test', conversation_id: CONVERSATION_ID });
    expect(syntheticBody).not.toHaveProperty('run_id');
    expect(syntheticBody).not.toHaveProperty('tool_inputs');
    expect(JSON.stringify(syntheticBody)).not.toContain('__canonicalThinking');
    // The user's raw responses never leak back into request validation.
    expect(JSON.stringify(syntheticBody)).not.toContain('input_responses');

    expect(checkpointMocks.claim).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        runId: RUN_ID,
        inputs: [{ toolCallId: 'call_1', inputResponses: PRIORITY_ANSWER }],
        leaseSeconds: 86_400,
      }),
    );
    expect(workflowMocks.start).toHaveBeenCalledWith(
      expect.objectContaining({
        db,
        runId: RUN_ID,
        userId: 'user-1',
        continuation: {
          eventSessionId: CONVERSATION_ID,
          eventTurnId: 'original-turn-1',
          initialEventSequence: 7,
          initialCompletedSteps: 1,
          invocationContinuation: false,
          resume: {
            inputResponses: [
              {
                toolCallId: 'call_1',
                inputResponses: PRIORITY_ANSWER,
                requestState: 'token-1',
                round: 1,
              },
            ],
          },
        },
        predecessorApproval: { checkpointId: CHECKPOINT_ID, leaseToken: LEASE_TOKEN },
      }),
    );
    expect(response.headers.get('X-AGI-Agent-Run-Id')).toBe(RUN_ID);
    expect(response.headers.get('X-AGI-Workflow-Run-Id')).toBe('wrun_input_1');
    expect(response.headers.get('X-AGI-Tool-Loop')).toBe('resume-input');
  });

  it('resumes the run under the model selection its transcript was rendered for', async () => {
    const autoSelection: ModelSelection = {
      kind: 'picked',
      modelId: getDefaultAutoRoutingProfile().id,
    };
    checkpointMocks.claim.mockResolvedValue({
      ...claimedCheckpoint,
      checkpoint: {
        ...claimedCheckpoint.checkpoint,
        request: buildApprovalCheckpointRequest(
          claimedCheckpoint.checkpoint.request as unknown as ChatCompletionRequest,
          {},
          [],
          autoSelection,
          undefined,
          undefined,
          contextPolicySnapshotFixture(),
        ),
      },
    });

    await (await POST(makeRequest(resumeBody()))).text();

    expect(workflowMocks.start).toHaveBeenCalledWith(
      expect.objectContaining({
        processed: expect.objectContaining({ modelSelection: autoSelection }),
      }),
    );
  });

  it('resumes under the refusal the turn began with, outside the replayed request (PC-F04)', async () => {
    const refusedCode = { allTools: false, codeExecution: true, webSearch: false };
    checkpointMocks.claim.mockResolvedValue({
      ...claimedCheckpoint,
      checkpoint: {
        ...claimedCheckpoint.checkpoint,
        request: buildApprovalCheckpointRequest(
          claimedCheckpoint.checkpoint.request as unknown as ChatCompletionRequest,
          {},
          [],
          undefined,
          refusedCode,
          undefined,
          contextPolicySnapshotFixture(),
        ),
      },
    });

    await (await POST(makeRequest(resumeBody()))).text();

    const [synthetic, , options] = mockProcessRequest.mock.calls[0]!;
    expect(options).toMatchObject({ turnToolProhibition: refusedCode });
    expect(await (synthetic as NextRequest).json()).not.toHaveProperty('x_turn_tool_prohibition');
  });

  it('refuses an input resume over the plan ceiling with 429 and releases the lease, before any turn work (S-F80)', async () => {
    turnAdmission.resumedTurnLimitResponse.mockResolvedValueOnce(
      NextResponse.json({ error: { code: 'concurrent_turn_limit_reached' } }, { status: 429 }),
    );

    const response = await POST(makeRequest(resumeBody()));

    expect(response.status).toBe(429);
    expect(turnAdmission.resumedTurnLimitResponse).toHaveBeenCalledWith(db, {
      userId: 'user-1',
      runId: RUN_ID,
      planTier: expect.any(String),
    });
    expect(checkpointMocks.release).toHaveBeenCalledWith(db, {
      userId: 'user-1',
      runId: RUN_ID,
      checkpointId: CHECKPOINT_ID,
      leaseToken: LEASE_TOKEN,
    });
    expect(mockProcessRequest).not.toHaveBeenCalled();
  });

  it('releases the checkpoint lease when current request validation cannot proceed', async () => {
    mockProcessRequest.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'quota changed' }, { status: 402 }),
    });

    const response = await POST(makeRequest(resumeBody()));

    expect(response.status).toBe(402);
    expect(checkpointMocks.release).toHaveBeenCalledWith(db, {
      userId: 'user-1',
      runId: RUN_ID,
      checkpointId: CHECKPOINT_ID,
      leaseToken: LEASE_TOKEN,
    });
  });

  it('settles the Free reservation and releases the lease when neither transport can start the turn', async () => {
    mockProcessRequest.mockResolvedValue(freeProcessedRequest());
    workflowMocks.start.mockRejectedValueOnce(new Error('workflow service unavailable'));

    const response = await POST(makeRequest(resumeBody()));

    expect(response.status).toBe(503);
    expect(freeTrialMocks.settle).toHaveBeenCalledExactlyOnceWith({
      reservation: freeTrialReservation,
      outcome: 'failed',
      attempt: { outcome: 'failed', errorClass: 'workflow_start_failed' },
    });
    expect(managedUsageMocks.finalizeRequest).not.toHaveBeenCalled();
    expect(checkpointMocks.release).toHaveBeenCalledOnce();
  });

  it('settles the Free reservation when tool discovery fails before execution', async () => {
    mockProcessRequest.mockResolvedValue(freeProcessedRequest());
    toolMocks.loadOperatorTools.mockRejectedValueOnce(new Error('tool registry unavailable'));

    const response = await POST(makeRequest(resumeBody()));

    expect(response.status).toBe(500);
    expect(freeTrialMocks.settle).toHaveBeenCalledExactlyOnceWith({
      reservation: freeTrialReservation,
      outcome: 'failed',
      attempt: { outcome: 'failed', errorClass: 'tool_discovery_failed' },
    });
    expect(checkpointMocks.release).toHaveBeenCalledOnce();
  });

  it('leaves the Free reservation to the resumed turn once the workflow has started', async () => {
    mockProcessRequest.mockResolvedValue(freeProcessedRequest());

    const response = await POST(makeRequest(resumeBody()));

    expect(response.status).toBe(200);
    await response.text();
    expect(freeTrialMocks.settle).not.toHaveBeenCalled();
  });

  /**
   * AGI-39, the MRTR half. This route had the same unconditional durable start
   * as `approve/`, so an outage or an engaged kill-switch failed an authorized
   * input resume permanently.
   */
  describe('degraded transport still serves an authorized input resume', () => {
    beforeEach(() => {
      workflowMocks.start.mockResolvedValue({
        transport: 'inline',
        workflowRunId: null,
        degradedReason: 'kill_switch',
        readable: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
            controller.close();
          },
        }),
      });
    });

    it('answers 200 with the resumed stream rather than 503', async () => {
      const response = await POST(makeRequest(resumeBody()));

      expect(response.status).toBe(200);
      expect(response.headers.get('X-AGI-Tool-Loop')).toBe('resume-input');
      expect(response.headers.get('X-AGI-Agent-Run-Id')).toBe(RUN_ID);
      await expect(response.text()).resolves.toContain('[DONE]');
    });

    it('advertises no workflow run to reattach to, and names the transport', async () => {
      const response = await POST(makeRequest(resumeBody()));
      await response.text();

      expect(response.headers.get('X-AGI-Workflow-Run-Id')).toBeNull();
      expect(response.headers.get('X-AGI-Agent-Transport')).toBe('inline');
    });

    it('asks the transport for the inline fallback, not durable-only', async () => {
      await (await POST(makeRequest(resumeBody()))).text();

      expect(workflowMocks.start).toHaveBeenCalledWith(
        expect.objectContaining({ onDurableUnavailable: 'inline' }),
      );
    });

    it('keeps the checkpoint lease claimed, because the resume really ran', async () => {
      await (await POST(makeRequest(resumeBody()))).text();

      expect(checkpointMocks.release).not.toHaveBeenCalled();
    });
  });

  /** Degrading the TRANSPORT must never degrade AUTHORIZATION. */
  describe('authorization gates still refuse, whichever transport would serve', () => {
    it('refuses an unauthenticated caller before claiming anything', async () => {
      mockRunAuthGate.mockResolvedValue({
        ok: false,
        response: NextResponse.json({ error: 'unauthenticated' }, { status: 401 }),
      });

      const response = await POST(makeRequest(resumeBody()));

      expect(response.status).toBe(401);
      expect(checkpointMocks.claim).not.toHaveBeenCalled();
      expect(workflowMocks.start).not.toHaveBeenCalled();
    });

    it('refuses when managed compute is unavailable to this caller', async () => {
      gateMocks.managedCompute.mockReturnValue(
        NextResponse.json({ error: 'managed compute disabled' }, { status: 403 }),
      );

      const response = await POST(makeRequest(resumeBody()));

      expect(response.status).toBe(403);
      expect(checkpointMocks.claim).not.toHaveBeenCalled();
      expect(workflowMocks.start).not.toHaveBeenCalled();
    });

    it('refuses when workspace policy forbids the turn', async () => {
      gateMocks.orgPolicy.mockResolvedValue(
        NextResponse.json({ error: 'blocked by policy' }, { status: 403 }),
      );

      const response = await POST(makeRequest(resumeBody()));

      expect(response.status).toBe(403);
      expect(checkpointMocks.claim).not.toHaveBeenCalled();
      expect(workflowMocks.start).not.toHaveBeenCalled();
    });

    it('refuses when the workspace spend cap is reached', async () => {
      gateMocks.spendLimit.mockResolvedValue(
        NextResponse.json({ error: 'spend limit reached' }, { status: 402 }),
      );

      const response = await POST(makeRequest(resumeBody()));

      expect(response.status).toBe(402);
      expect(checkpointMocks.claim).not.toHaveBeenCalled();
      expect(workflowMocks.start).not.toHaveBeenCalled();
    });
  });
});

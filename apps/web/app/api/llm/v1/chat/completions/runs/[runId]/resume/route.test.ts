import { contextPolicySnapshotFixture } from '@/lib/services/__tests__/fixtures/context-policy-snapshot';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type TurnAdmissionModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/conversation-turn-admission');
const turnAdmission = vi.hoisted(() => ({
  resumedTurnLimitResponse: vi.fn(async (..._args: unknown[]): Promise<Response | null> => null),
}));
type CouncilActionsModule = typeof import('@/lib/council/actions');

vi.mock(
  '@/app/api/llm/v1/chat/completions/lib/conversation-turn-admission',
  async (importOriginal) => ({
    ...(await importOriginal<TurnAdmissionModule>()),
    resumedTurnLimitResponse: turnAdmission.resumedTurnLimitResponse,
  }),
);
import { NextRequest, NextResponse } from 'next/server';
import { getDefaultAutoRoutingProfile } from '@agiworkforce/types';
type ScanModule0 = typeof import('../../../lib/request-processor');
type ScanModule1 = typeof import('../../../lib/tool-loop');
type ScanModule2 = typeof import('@/lib/user-connector-tools');
type ScanModule3 = typeof import('../../../lib/connector-tool-permissions');
type ScanModule4 = typeof import('../../../lib/tool-approval-policy');
type ScanModule5 = typeof import('@/lib/services/cloud-agent-run-service');
type ScanModule6 = typeof import('@/lib/services/managed-usage-request-service');
type FreeTrialModule = typeof import('@/lib/services/free-trial-service');
type SecurityAuditModule = typeof import('@/lib/security-audit');

const RUN_ID = '0190a000-0000-7000-8000-000000000001';
const CHECKPOINT_ID = '0190a000-0000-7000-8000-000000000002';
const LEASE_TOKEN = '0190a000-0000-7000-8000-000000000003';
const CONVERSATION_ID = '0190a000-0000-7000-8000-000000000004';

const mockRunAuthGate = vi.fn();
vi.mock('../../../lib/auth-gate', async (importOriginal) => ({
  ...(await importOriginal<AuthGateModule>()),
  runAuthGate: (...args: unknown[]) => mockRunAuthGate(...args),
}));

vi.mock('../../../lib/turn-slot', async (importOriginal) => ({
  ...(await importOriginal<TurnSlotModule>()),
  withManagedTurnSlot: (_slot: unknown, run: () => Promise<Response>) => run(),
}));

const workspaceControls = vi.hoisted(() =>
  vi.fn(async (..._args: unknown[]) => ({ ok: true, controls: null }) as unknown),
);

vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<ManagedComputeGateModule>()),
  resolveWorkspaceControlsForRequest: (...args: unknown[]) => workspaceControls(...args),
  buildWorkspaceFeatureGateResponse: vi.fn(async () => null),
  buildManagedComputeGateResponse: vi.fn(() => null),
  buildOrganizationPolicyGateResponse: vi.fn(async () => null),
  buildModelPolicyGateResponse: async () => null,
  buildSpendLimitGateResponse: vi.fn(async () => null),
}));

const mockProcessRequest = vi.fn();
vi.mock('../../../lib/request-processor', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  processRequest: (...args: unknown[]) => mockProcessRequest(...args),
}));

vi.mock('../../../lib/tool-loop', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  loadMcpToolDefs: vi.fn(async () => []),
}));

vi.mock('@/lib/user-connector-tools', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  loadUserConnectorToolDefs: vi.fn(async () => []),
  makeUserConnectorExecutor: vi.fn(),
}));

vi.mock('../../../lib/connector-tool-permissions', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  loadConnectorToolPermissions: vi.fn(async () => ({
    isDenied: () => false,
    isConnectorToolDenied: () => false,
  })),
}));

vi.mock('../../../lib/tool-approval-policy', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  loadToolApprovalPolicy: vi.fn(async () => 'ask'),
}));

const secretGate = vi.hoisted(() => ({
  apply: vi.fn(async (_userId: string, texts: string[]) => ({ action: 'allowed', texts })),
}));
vi.mock('../../../lib/secret-handling-gate', async (importOriginal) => ({
  ...(await importOriginal<SecretHandlingGateModule>()),
  applySecretHandlingToTexts: secretGate.apply,
}));

const workflowMocks = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock('@/lib/workflows/start-cloud-agent-workflow', async (importOriginal) => ({
  ...(await importOriginal<StartCloudAgentWorkflowModule>()),
  runCloudAgentTurn: workflowMocks.start,
}));

const db = { query: vi.fn(), transaction: vi.fn() };
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({ db, userId: 'user-1', organizationId: null })),
}));

const runMocks = vi.hoisted(() => ({
  withdraw: vi.fn(),
  claim: vi.fn(),
  release: vi.fn(async () => undefined),
}));
const councilMocks = vi.hoisted(() => ({ resume: vi.fn(async (): Promise<unknown> => null) }));
vi.mock('@/lib/council/actions', async (importOriginal) => ({
  ...(await importOriginal<CouncilActionsModule>()),
  resumeCouncilRun: councilMocks.resume,
}));

vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  withdrawCloudAgentRunPauseRequest: runMocks.withdraw,
  claimCloudAgentPauseCheckpoint: runMocks.claim,
  releaseCloudAgentPauseCheckpoint: runMocks.release,
}));

vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule6>()),
  markManagedUsageProviderStarted: vi.fn(async () => undefined),
  finalizeManagedUsageRequest: vi.fn(async () => ({ actualCostCents: 0 })),
}));

const auditMocks = vi.hoisted(() => ({ record: vi.fn(async () => undefined) }));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: auditMocks.record,
}));

const freeTrialMocks = vi.hoisted(() => ({ settle: vi.fn(async () => 0) }));
vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<FreeTrialModule>()),
  settleFreeTrialRequest: freeTrialMocks.settle,
}));

import {
  CloudAgentApprovalCheckpointConflictError,
  CloudAgentApprovalCheckpointNotFoundError,
} from '@/lib/services/cloud-agent-run-service';
import { buildApprovalCheckpointRequest } from '../../../lib/approval-checkpoint-request';
import type { ModelSelection } from '../../../lib/capability-preamble';
import type { ChatCompletionRequest } from '../../../lib/request-processor';
import { loadMcpToolDefs } from '../../../lib/tool-loop';
import { POST } from './route';

type AuthGateModule = typeof import('../../../lib/auth-gate');
type TurnSlotModule = typeof import('../../../lib/turn-slot');
type ManagedComputeGateModule = typeof import('@/lib/managed-compute-gate');
type SecretHandlingGateModule = typeof import('../../../lib/secret-handling-gate');
type StartCloudAgentWorkflowModule = typeof import('@/lib/workflows/start-cloud-agent-workflow');
type RlsDbModule = typeof import('@/lib/server/rls-db');

const pausedMessages = [
  { role: 'user', content: 'research the market' },
  {
    role: 'assistant',
    content: 'Found three competitors.',
    __canonicalThinking: [{ type: 'thinking', thinking: 'private', signature: 'signed' }],
  },
];

const claim = {
  checkpoint: {
    id: CHECKPOINT_ID,
    runId: RUN_ID,
    userId: 'user-1',
    version: 1,
    sessionId: CONVERSATION_ID,
    turnId: 'original-turn-1',
    nextEventSequence: 9,
    completedSteps: 3,
    request: {
      model: 'claude-test',
      stream: true,
      work_mode: 'agiwork',
      x_context_policy_snapshot: contextPolicySnapshotFixture(),
    },
    messages: pausedMessages,
    pendingToolCalls: [],
    state: 'resuming',
    leaseToken: LEASE_TOKEN,
    leaseExpiresAt: '2026-09-17T00:15:00.000Z',
    resolvedAt: null,
    createdAt: '2026-09-16T23:00:00.000Z',
    updatedAt: '2026-09-16T23:00:00.000Z',
  },
  leaseToken: LEASE_TOKEN,
};

const context = { params: Promise.resolve({ runId: RUN_ID }) };

const freeTrialReservation = {
  userId: 'user-1',
  requestId: 'resume-request-1',
  reservedMicrousd: 5_000_000,
};

function freeProcessedRequest() {
  return {
    ok: true,
    requestId: 'resume-request-1',
    provider: 'anthropic',
    subscriptionTier: 'free',
    chatRequest: { model: 'claude-test', messages: [], stream: true },
    llmRequest: { model: 'claude-test', messages: [], max_tokens: 4096, stream: true },
    quotaWarningHeader: null,
    freeTrial: freeTrialReservation,
  };
}

function makeRequest(body: unknown): NextRequest {
  return new NextRequest(`http://localhost/api/llm/v1/chat/completions/runs/${RUN_ID}/resume`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-AGI-Origin-Surface': 'web' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/llm/v1/chat/completions/runs/[runId]/resume', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRunAuthGate.mockResolvedValue({
      ok: true,
      userId: 'user-1',
      token: 'tok',
      subscription: { plan_tier: 'premium' },
    });
    runMocks.withdraw.mockResolvedValue(null);
    runMocks.claim.mockResolvedValue(claim);
    mockProcessRequest.mockResolvedValue({
      ok: true,
      requestId: 'resume-request-1',
      provider: 'anthropic',
      subscriptionTier: 'premium',
      chatRequest: { model: 'claude-test', messages: [], stream: true },
      llmRequest: { model: 'claude-test', messages: [], max_tokens: 4096, stream: true },
      quotaWarningHeader: null,
    });
    workflowMocks.start.mockResolvedValue({
      transport: 'durable',
      workflowRunId: 'wrun_pause_1',
      readable: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
          controller.close();
        },
      }),
    });
  });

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
      const original = claim;
      runMocks.claim.mockResolvedValue({
        ...original,
        checkpoint: {
          ...original.checkpoint,
          request: { ...original.checkpoint.request, x_context_policy_snapshot: snapshot },
        },
      });
      const response = await POST(makeRequest({}), context);
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({
        error: { code: 'context_policy_restart_required' },
      });
      expect(runMocks.release).toHaveBeenCalledOnce();
      expect(mockProcessRequest).not.toHaveBeenCalled();
      expect(workflowMocks.start).not.toHaveBeenCalled();
    },
  );

  it('withdraws a pause the run has not reached instead of starting it again', async () => {
    runMocks.withdraw.mockResolvedValue({ id: RUN_ID, state: 'running', pauseRequestedAt: null });

    const response = await POST(makeRequest({}), context);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ run: { state: 'running' } });
    expect(runMocks.claim).not.toHaveBeenCalled();
    expect(workflowMocks.start).not.toHaveBeenCalled();
    expect(auditMocks.record).toHaveBeenCalledOnce();
    expect(auditMocks.record).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        eventType: 'agent_run_lifecycle_changed',
        detail: { resourceId: RUN_ID, status: 'pause_withdrawn' },
      }),
    );
  });

  it('records the resume once the continued turn has started', async () => {
    const response = await POST(makeRequest({}), context);
    await response.text();

    expect(response.status).toBe(200);
    expect(auditMocks.record).toHaveBeenCalledOnce();
    expect(auditMocks.record).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        eventType: 'agent_run_lifecycle_changed',
        detail: { resourceId: RUN_ID, status: 'resumed' },
      }),
    );
  });

  it('sets a council to work again without a checkpoint to claim', async () => {
    const council = { id: RUN_ID, state: 'running' };
    councilMocks.resume.mockResolvedValueOnce(council);

    const response = await POST(makeRequest({ guidance: 'Assume ten users.' }), context);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ run: council });
    expect(councilMocks.resume).toHaveBeenCalledWith(db, {
      runId: RUN_ID,
      userId: 'user-1',
      organizationId: null,
      guidance: 'Assume ten users.',
    });
    expect(runMocks.claim).not.toHaveBeenCalled();
    expect(workflowMocks.start).not.toHaveBeenCalled();
    expect(auditMocks.record).toHaveBeenCalledOnce();
  });

  it('refuses a run that is not paused', async () => {
    runMocks.claim.mockRejectedValue(new CloudAgentApprovalCheckpointNotFoundError());

    const response = await POST(makeRequest({}), context);

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: { code: 'run_not_paused' } });
    expect(workflowMocks.start).not.toHaveBeenCalled();
    expect(auditMocks.record).not.toHaveBeenCalled();
  });

  it('refuses a second resume of the same pause', async () => {
    runMocks.claim.mockRejectedValue(new CloudAgentApprovalCheckpointConflictError());

    const response = await POST(makeRequest({}), context);

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'run_already_resuming' },
    });
  });

  it('rejects guidance that would carry an unknown field', async () => {
    const response = await POST(makeRequest({ guidance: 'go', run_id: RUN_ID }), context);

    expect(response.status).toBe(400);
    expect(runMocks.claim).not.toHaveBeenCalled();
  });

  it('resumes an agent-bound run at the strictest of the agent and account levels', async () => {
    mockProcessRequest.mockResolvedValue({
      ok: true,
      requestId: 'resume-request-1',
      provider: 'anthropic',
      subscriptionTier: 'premium',
      chatRequest: { model: 'claude-test', messages: [], stream: true },
      llmRequest: { model: 'claude-test', messages: [], max_tokens: 4096, stream: true },
      quotaWarningHeader: null,
      toolApprovalPolicy: 'autonomous',
      agentTurn: {
        agentId: '0190a000-0000-7000-8000-0000000000a1',
        config: { name: 'Inbox helper' },
        files: [],
        approvalPolicy: 'ask_every_time',
      },
    });

    const response = await POST(makeRequest({}), context);
    await response.text();

    expect(workflowMocks.start).toHaveBeenCalledWith(
      expect.objectContaining({ toolApprovalPolicy: 'ask_every_time' }),
    );
  });

  it('continues from the paused transcript and cursor with the user guidance', async () => {
    const response = await POST(makeRequest({ guidance: 'Focus on pricing.' }), context);
    await response.text();

    const synthetic = mockProcessRequest.mock.calls[0]![0] as NextRequest;
    expect(mockProcessRequest.mock.calls[0]![2]).toMatchObject({
      resumedCheckpoint: { guidance: 'Focus on pricing.' },
    });
    expect(synthetic.headers.get('idempotency-key')).toMatch(/^[0-9a-f-]{36}$/);
    const syntheticBody = (await synthetic.json()) as Record<string, unknown>;
    expect(JSON.stringify(syntheticBody)).not.toContain('__canonicalThinking');
    expect(workflowMocks.start).toHaveBeenCalledWith(
      expect.objectContaining({
        runId: RUN_ID,
        userId: 'user-1',
        approvalMode: 'manual',
        onDurableUnavailable: 'inline',
        continuation: {
          eventSessionId: CONVERSATION_ID,
          eventTurnId: 'original-turn-1',
          initialEventSequence: 9,
          initialCompletedSteps: 3,
          invocationContinuation: true,
          resumedFromPause: { guidance: 'Focus on pricing.' },
        },
        predecessorApproval: { checkpointId: CHECKPOINT_ID, leaseToken: LEASE_TOKEN },
      }),
    );
    expect(response.headers.get('X-AGI-Tool-Loop')).toBe('resume-paused');
    expect(response.headers.get('X-AGI-Workflow-Run-Id')).toBe('wrun_pause_1');
  });

  it('resumes the run under the model selection its transcript was rendered for', async () => {
    const autoSelection: ModelSelection = {
      kind: 'picked',
      modelId: getDefaultAutoRoutingProfile().id,
    };
    runMocks.claim.mockResolvedValue({
      ...claim,
      checkpoint: {
        ...claim.checkpoint,
        request: buildApprovalCheckpointRequest(
          claim.checkpoint.request as unknown as ChatCompletionRequest,
          {},
          [],
          autoSelection,
          undefined,
          undefined,
          contextPolicySnapshotFixture(),
        ),
      },
    });

    await (await POST(makeRequest({}), context)).text();

    expect(workflowMocks.start).toHaveBeenCalledWith(
      expect.objectContaining({
        processed: expect.objectContaining({ modelSelection: autoSelection }),
      }),
    );
  });

  it('resumes under the refusal the turn began with, outside the replayed request (PC-F04)', async () => {
    const refusedCode = { allTools: false, codeExecution: true, webSearch: false };
    runMocks.claim.mockResolvedValue({
      ...claim,
      checkpoint: {
        ...claim.checkpoint,
        request: buildApprovalCheckpointRequest(
          claim.checkpoint.request as unknown as ChatCompletionRequest,
          {},
          [],
          undefined,
          refusedCode,
          undefined,
          contextPolicySnapshotFixture(),
        ),
      },
    });

    await (await POST(makeRequest({}), context)).text();

    const [synthetic, , options] = mockProcessRequest.mock.calls[0]!;
    expect(options).toMatchObject({ turnToolProhibition: refusedCode });
    expect(await (synthetic as NextRequest).json()).not.toHaveProperty('x_turn_tool_prohibition');
  });

  it('refuses a resume over the plan ceiling with 429 and returns the pause, before any turn work (S-F80)', async () => {
    turnAdmission.resumedTurnLimitResponse.mockResolvedValueOnce(
      NextResponse.json({ error: { code: 'concurrent_turn_limit_reached' } }, { status: 429 }),
    );

    const response = await POST(makeRequest({}), context);

    expect(response.status).toBe(429);
    expect(turnAdmission.resumedTurnLimitResponse).toHaveBeenCalledWith(db, {
      userId: 'user-1',
      runId: RUN_ID,
      planTier: expect.any(String),
    });
    expect(runMocks.release).toHaveBeenCalledWith(db, {
      userId: 'user-1',
      runId: RUN_ID,
      checkpointId: CHECKPOINT_ID,
      leaseToken: LEASE_TOKEN,
    });
    expect(mockProcessRequest).not.toHaveBeenCalled();
    expect(workflowMocks.start).not.toHaveBeenCalled();
  });

  it('returns the pause to the user when the turn cannot be validated', async () => {
    mockProcessRequest.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'quota changed' }, { status: 402 }),
    });

    const response = await POST(makeRequest({}), context);

    expect(response.status).toBe(402);
    expect(runMocks.release).toHaveBeenCalledWith(db, {
      userId: 'user-1',
      runId: RUN_ID,
      checkpointId: CHECKPOINT_ID,
      leaseToken: LEASE_TOKEN,
    });
    expect(workflowMocks.start).not.toHaveBeenCalled();
  });

  it('settles the Free reservation and returns the pause when neither transport can start the turn', async () => {
    mockProcessRequest.mockResolvedValue(freeProcessedRequest());
    workflowMocks.start.mockRejectedValueOnce(new Error('workflow service unavailable'));

    const response = await POST(makeRequest({}), context);

    expect(response.status).toBe(503);
    expect(freeTrialMocks.settle).toHaveBeenCalledExactlyOnceWith({
      reservation: freeTrialReservation,
      outcome: 'failed',
      attempt: { outcome: 'failed', errorClass: 'workflow_start_failed' },
    });
    expect(runMocks.release).toHaveBeenCalledOnce();
  });

  it('settles the Free reservation when tool discovery fails before execution', async () => {
    mockProcessRequest.mockResolvedValue(freeProcessedRequest());
    vi.mocked(loadMcpToolDefs).mockRejectedValueOnce(new Error('tool registry unavailable'));

    const response = await POST(makeRequest({}), context);

    expect(response.status).toBe(500);
    expect(freeTrialMocks.settle).toHaveBeenCalledExactlyOnceWith({
      reservation: freeTrialReservation,
      outcome: 'failed',
      attempt: { outcome: 'failed', errorClass: 'tool_discovery_failed' },
    });
    expect(runMocks.release).toHaveBeenCalledOnce();
  });

  it('leaves the Free reservation to the resumed turn once the workflow has started', async () => {
    mockProcessRequest.mockResolvedValue(freeProcessedRequest());

    const response = await POST(makeRequest({}), context);

    expect(response.status).toBe(200);
    await response.text();
    expect(freeTrialMocks.settle).not.toHaveBeenCalled();
  });

  it('revalidates the resumed turn under the workspace controls', async () => {
    const controls = { featureAccess: { 'computer.use': false } };
    workspaceControls.mockResolvedValueOnce({ ok: true, controls });

    const response = await POST(makeRequest({}), context);
    await response.text();

    expect(mockProcessRequest.mock.calls[0]![2]).toEqual({
      workspaceControls: controls,
      turnToolProhibition: undefined,
      contextPolicySnapshot: contextPolicySnapshotFixture(),
      resumedCheckpoint: {},
    });
  });

  it('returns the pause to the user when the workspace controls refuse the resume', async () => {
    workspaceControls.mockResolvedValueOnce({
      ok: false,
      response: new Response(null, { status: 403 }),
    });

    const response = await POST(makeRequest({}), context);

    expect(response.status).toBe(403);
    expect(mockProcessRequest).not.toHaveBeenCalled();
    expect(runMocks.release).toHaveBeenCalled();
  });

  it('blocks guidance that carries a secret before claiming the pause', async () => {
    secretGate.apply.mockResolvedValueOnce({ action: 'blocked', texts: [] });

    const response = await POST(makeRequest({ guidance: 'sk-live-key' }), context);

    expect(response.status).toBe(400);
    expect(runMocks.claim).not.toHaveBeenCalled();
  });
});

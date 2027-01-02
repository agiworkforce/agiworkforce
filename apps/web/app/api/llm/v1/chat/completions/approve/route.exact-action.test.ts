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
import { NextRequest } from 'next/server';
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<TypesModule>()),
  connectorsReleased: () => true,
  connectorReleased: () => true,
  hasReleasedConnectors: () => true,
}));

type ScanModule0 = typeof import('@/lib/services/cloud-agent-run-service');
type ScanModule1 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule2 = typeof import('@/lib/services/managed-usage-accounting-service');
type RequestProcessorModule = typeof import('../lib/request-processor');
type FreeTrialModule = typeof import('@/lib/services/free-trial-service');

const RUN_ID = '0190a000-0000-7000-8000-000000000001';
const CHECKPOINT_ID = '0190a000-0000-7000-8000-000000000002';
const LEASE_TOKEN = '0190a000-0000-7000-8000-000000000003';
const CONVERSATION_ID = '0190a000-0000-7000-8000-000000000004';

const mockRunAuthGate = vi.fn();
vi.mock('../lib/auth-gate', async (importOriginal) => ({
  ...(await importOriginal<AuthGateModule>()),
  runAuthGate: (...args: unknown[]) => mockRunAuthGate(...args),
}));

const gateMocks = vi.hoisted(() => ({
  managedCompute: vi.fn(() => null as unknown),
  orgPolicy: vi.fn(async () => null as unknown),
  spendLimit: vi.fn(async () => null as unknown),
}));

vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<ManagedComputeGateModule>()),
  resolveWorkspaceControlsForRequest: async () => ({ ok: true, controls: null }),
  buildWorkspaceFeatureGateResponse: vi.fn(async () => null),
  buildManagedComputeGateResponse: gateMocks.managedCompute,
  buildOrganizationPolicyGateResponse: gateMocks.orgPolicy,
  buildModelPolicyGateResponse: async () => null,
  buildSpendLimitGateResponse: gateMocks.spendLimit,
}));

const mockProcessRequest = vi.fn();
vi.mock('../lib/request-processor', async (importOriginal) => ({
  ...(await importOriginal<RequestProcessorModule>()),
  processRequest: (...args: unknown[]) => mockProcessRequest(...args),
  toManagedSkillFromUserSkill: vi.fn(),
  resolveNativeSearchMaxUses: () => 3,
  extractTextContent: (content: unknown) => (typeof content === 'string' ? content : ''),
}));

const mockRunToolLoop = vi.fn();
const toolMocks = vi.hoisted(() => ({
  loadOperatorTools: vi.fn(async (): Promise<unknown[]> => []),
  loadConnectorTools: vi.fn(async (): Promise<unknown[]> => []),
}));
vi.mock('../lib/tool-loop', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopModule>()),
  runToolLoop: (...args: unknown[]) => mockRunToolLoop(...args),
  loadMcpToolDefs: toolMocks.loadOperatorTools,
}));

vi.mock('@/lib/user-connector-tools', async (importOriginal) => ({
  ...(await importOriginal<UserConnectorToolsModule>()),
  loadUserConnectorToolDefs: toolMocks.loadConnectorTools,
  makeUserConnectorExecutor: vi.fn(),
}));

const workflowMocks = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock('@/lib/workflows/start-cloud-agent-workflow', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  runCloudAgentTurn: workflowMocks.start,
}));

const db = { query: vi.fn(), transaction: vi.fn() };
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({ db, userId: 'user-1', organizationId: null })),
}));

const checkpointMocks = vi.hoisted(() => ({
  claim: vi.fn(),
  save: vi.fn(async () => undefined),
  complete: vi.fn(async () => undefined),
  release: vi.fn(async () => undefined),
  isCancelled: vi.fn(async () => false),
}));

vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  claimCloudAgentApprovalCheckpoint: checkpointMocks.claim,
  saveCloudAgentApprovalCheckpoint: checkpointMocks.save,
  completeCloudAgentApprovalCheckpoint: checkpointMocks.complete,
  releaseCloudAgentApprovalCheckpoint: checkpointMocks.release,
  isCloudAgentRunCancellationRequested: checkpointMocks.isCancelled,
  appendCloudAgentEvent: vi.fn(async () => ({ state: 'running' })),
  transitionCloudAgentRun: vi.fn(async () => ({ state: 'running' })),
}));

const managedUsageMocks = vi.hoisted(() => ({
  providerStarted: vi.fn(async () => undefined),
  finalizeRequest: vi.fn(async () => ({
    requestStatus: 'released',
    operationResult: 'finalized',
    settlementStatus: 'succeeded',
    actualCostCents: 0,
  })),
  finalizeObserved: vi.fn(async () => ({
    requestStatus: 'completed',
    operationResult: 'finalized',
    settlementStatus: 'succeeded',
    actualCostCents: 3,
  })),
  delivered: vi.fn(async () => undefined),
}));

vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  markManagedUsageProviderStarted: managedUsageMocks.providerStarted,
  markManagedUsageClientDelivered: managedUsageMocks.delivered,
  finalizeManagedUsageRequest: managedUsageMocks.finalizeRequest,
}));

const freeTrialMocks = vi.hoisted(() => ({ settle: vi.fn(async () => 0) }));
vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<FreeTrialModule>()),
  settleFreeTrialRequest: freeTrialMocks.settle,
}));

vi.mock('@/lib/services/managed-usage-accounting-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  finalizeObservedManagedUsage: managedUsageMocks.finalizeObserved,
}));

import {
  CloudAgentApprovalCheckpointConflictError,
  CloudAgentApprovalCheckpointNotFoundError,
} from '@/lib/services/cloud-agent-run-service';
import { toolApprovalActionHash } from '../lib/tool-approval-action';
import { POST } from './route';

type AuthGateModule = typeof import('../lib/auth-gate');
type ManagedComputeGateModule = typeof import('@/lib/managed-compute-gate');
type ToolLoopModule = typeof import('../lib/tool-loop');
type UserConnectorToolsModule = typeof import('@/lib/user-connector-tools');
type RlsDbModule = typeof import('@/lib/server/rls-db');

type TypesModule = typeof import('@agiworkforce/types');

const suspendedMessages = [
  { role: 'user', content: 'summarize PR 7' },
  {
    role: 'assistant',
    content: '',
    tool_calls: [
      {
        id: 'call_1',
        type: 'function',
        function: { name: 'mcp__github__get_pull_request_diff', arguments: '{}' },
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
    version: 1,
    sessionId: CONVERSATION_ID,
    turnId: 'original-turn-1',
    nextEventSequence: 6,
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
        qualifiedName: 'mcp__github__get_pull_request_diff',
        args: {},
      },
    ],
    state: 'resuming',
    leaseToken: LEASE_TOKEN,
    leaseExpiresAt: '2026-07-18T00:15:00.000Z',
    resolvedAt: null,
    createdAt: '2026-07-18T00:00:00.000Z',
    updatedAt: '2026-07-18T00:00:00.000Z',
  },
  approvals: [{ toolCallId: 'call_1', decision: 'approved' as const }],
  leaseToken: LEASE_TOKEN,
};

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/llm/v1/chat/completions/approve', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': 'agi.chat.web.tool-resume.resume-1',
      'X-AGI-Origin-Surface': 'web',
    },
    body: JSON.stringify(body),
  });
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
      messages: suspendedMessages.map(({ __canonicalThinking: _private, ...message }) => message),
      stream: true,
      work_mode: 'agiwork',
      thinking_mode: true,
      thinking: { type: 'enabled' },
    },
    llmRequest: {
      model: 'claude-test',
      messages: suspendedMessages.map(({ __canonicalThinking: _private, ...message }) => message),
      max_tokens: 4096,
      stream: true,
      thinking_mode: true,
      thinking: { type: 'enabled', budget_tokens: 1024 },
      effort: 'high',
    },
    quotaWarningHeader: null,
    managedUsage: {
      db,
      userId: 'user-1',
      idempotencyKey: 'agi.chat.web.tool-resume.resume-1',
      requestHash: 'request-hash',
      leaseToken: LEASE_TOKEN,
      estimatedCostCents: 4,
    },
  };
}

const SEND_CALL = {
  id: 'call_1',
  qualifiedName: 'mcp__gmail__send_email',
  args: {
    to: ['ana@example.com', 'ben@example.com', 'carla@example.com'],
    subject: 'Numbers',
    body: 'The full body.',
  },
};

const sendCheckpoint = {
  ...claimedCheckpoint,
  checkpoint: { ...claimedCheckpoint.checkpoint, pendingToolCalls: [SEND_CALL] },
};

const SEND_HASH = toolApprovalActionHash(sendCheckpoint.checkpoint, SEND_CALL);

function decide(actionHash?: string, decision = 'approved') {
  return {
    run_id: RUN_ID,
    tool_approvals: [
      { tool_call_id: 'call_1', decision, ...(actionHash ? { action_hash: actionHash } : {}) },
    ],
  };
}

function agentProcessed(approvalPolicy: string | null) {
  return {
    ...processedRequest(),
    toolApprovalPolicy: 'autonomous',
    agentTurn: {
      agentId: '0190a000-0000-7000-8000-0000000000a1',
      config: { name: 'Inbox helper', approvalPolicy },
      files: [],
      approvalPolicy,
    },
  };
}

describe('POST /approve accepts consent only for the exact action from the run owner', () => {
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
    checkpointMocks.claim.mockResolvedValue(sendCheckpoint);
    mockProcessRequest.mockResolvedValue(processedRequest());
    workflowMocks.start.mockResolvedValue({
      transport: 'durable',
      workflowRunId: 'wrun_resume_1',
      readable: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
          controller.close();
        },
      }),
    });
  });

  it("claims as the signed-in person, so another user's approval finds no checkpoint", async () => {
    mockRunAuthGate.mockResolvedValue({
      ok: true,
      userId: 'user-2',
      token: 'tok',
      subscription: { plan_tier: 'premium' },
    });
    checkpointMocks.claim.mockRejectedValue(new CloudAgentApprovalCheckpointNotFoundError());

    const response = await POST(makeRequest({ ...decide(SEND_HASH), user_id: 'user-1' }));

    expect(response.status).toBe(404);
    expect(checkpointMocks.claim).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ userId: 'user-2', runId: RUN_ID }),
    );
    expect(workflowMocks.start).not.toHaveBeenCalled();
  });

  it('refuses an approval for a different action and puts the checkpoint back', async () => {
    const otherAction = toolApprovalActionHash(sendCheckpoint.checkpoint, {
      ...SEND_CALL,
      args: { ...SEND_CALL.args, to: ['eve@example.com'] },
    });

    const response = await POST(makeRequest(decide(otherAction)));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: { code: 'tool_approval_action_mismatch' },
    });
    expect(checkpointMocks.release).toHaveBeenCalledOnce();
    expect(mockProcessRequest).not.toHaveBeenCalled();
    expect(workflowMocks.start).not.toHaveBeenCalled();
  });

  it('refuses an approval shown for an earlier pause of the same call', async () => {
    const earlier = toolApprovalActionHash(
      { ...sendCheckpoint.checkpoint, completedSteps: 0 },
      SEND_CALL,
    );

    const response = await POST(makeRequest(decide(earlier)));

    expect(response.status).toBe(409);
    expect(workflowMocks.start).not.toHaveBeenCalled();
  });

  it('resumes an approval whose hash matches the paused call', async () => {
    const response = await POST(makeRequest(decide(SEND_HASH)));

    expect(response.status).toBe(200);
    await response.text();
    expect(workflowMocks.start).toHaveBeenCalledOnce();
  });

  it('binds an approved cloud computer step to the class its page read as when it asked', async () => {
    const CLICK = { id: 'call_1', qualifiedName: 'device_click', args: { x: 200, y: 212 } };
    const clickCheckpoint = {
      ...claimedCheckpoint,
      checkpoint: {
        ...claimedCheckpoint.checkpoint,
        pendingToolCalls: [{ ...CLICK, cloudComputerAction: 'send' as const }],
      },
    };
    checkpointMocks.claim.mockResolvedValue(clickCheckpoint);

    const response = await POST(
      makeRequest(decide(toolApprovalActionHash(clickCheckpoint.checkpoint, CLICK))),
    );
    await response.text();

    expect(workflowMocks.start).toHaveBeenCalledWith(
      expect.objectContaining({
        continuation: expect.objectContaining({
          resume: expect.objectContaining({ cloudComputerActions: { call_1: 'send' } }),
        }),
      }),
    );
  });

  it('takes an approval only for the email that was shown, and hands that email on', async () => {
    const DRAFT = {
      id: 'call_1',
      qualifiedName: 'mcp__gmail__send_draft',
      args: { draft_id: 'r567' },
      shownContentHash: 'c'.repeat(64),
    };
    const draftCheckpoint = {
      ...claimedCheckpoint,
      checkpoint: { ...claimedCheckpoint.checkpoint, pendingToolCalls: [DRAFT] },
    };
    checkpointMocks.claim.mockResolvedValue(draftCheckpoint);

    const { shownContentHash: _shown, ...withoutEmail } = DRAFT;
    const refused = await POST(
      makeRequest(decide(toolApprovalActionHash(draftCheckpoint.checkpoint, withoutEmail))),
    );
    expect(refused.status).toBe(409);
    expect(workflowMocks.start).not.toHaveBeenCalled();

    const decision = decide(toolApprovalActionHash(draftCheckpoint.checkpoint, DRAFT));
    await (await POST(makeRequest(decision))).text();
    expect(JSON.stringify(workflowMocks.start.mock.calls)).not.toContain('shownContentHashes');

    workflowMocks.start.mockClear();
    const [named] = decision.tool_approvals;
    const response = await POST(
      makeRequest({ ...decision, tool_approvals: [{ ...named, mail_hash: 'c'.repeat(64) }] }),
    );
    await response.text();
    expect(workflowMocks.start).toHaveBeenCalledWith(
      expect.objectContaining({
        continuation: expect.objectContaining({
          resume: expect.objectContaining({ shownContentHashes: { call_1: 'c'.repeat(64) } }),
        }),
      }),
    );
  });

  it('clears only the site the checkpoint kept for an approved typing step', async () => {
    const TYPE = { id: 'call_1', qualifiedName: 'device_type', args: { text: 'Ada' } };
    const typeCheckpoint = {
      ...claimedCheckpoint,
      checkpoint: {
        ...claimedCheckpoint.checkpoint,
        pendingToolCalls: [
          {
            ...TYPE,
            cloudComputerAction: 'interact' as const,
            cloudComputerSite: 'https://forms.example.com',
          },
        ],
      },
    };
    checkpointMocks.claim.mockResolvedValue(typeCheckpoint);

    const response = await POST(
      makeRequest(decide(toolApprovalActionHash(typeCheckpoint.checkpoint, TYPE))),
    );
    await response.text();

    expect(workflowMocks.start).toHaveBeenCalledWith(
      expect.objectContaining({
        continuation: expect.objectContaining({
          resume: expect.objectContaining({
            cloudComputerActions: { call_1: 'interact' },
            cloudComputerSites: { call_1: 'https://forms.example.com' },
          }),
        }),
      }),
    );
  });

  it('still accepts a decision without a hash on a run with no agent', async () => {
    const response = await POST(makeRequest(decide()));

    expect(response.status).toBe(200);
    await response.text();
    expect(workflowMocks.start).toHaveBeenCalledOnce();
  });

  it('refuses a replayed approval once the checkpoint was answered', async () => {
    checkpointMocks.claim.mockRejectedValue(
      new CloudAgentApprovalCheckpointConflictError(
        'This approval was already answered on another device',
      ),
    );

    const response = await POST(makeRequest(decide(SEND_HASH)));

    expect(response.status).toBe(409);
    expect(workflowMocks.start).not.toHaveBeenCalled();
  });

  it('refuses an agent-bound approval that does not name the action', async () => {
    mockProcessRequest.mockResolvedValue(agentProcessed(null));

    const response = await POST(makeRequest(decide()));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { code: 'tool_approval_action_required' },
    });
    expect(checkpointMocks.release).toHaveBeenCalledOnce();
    expect(managedUsageMocks.finalizeRequest).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failed' }),
    );
    expect(workflowMocks.start).not.toHaveBeenCalled();
  });

  it('accepts a Deny without a hash on an agent-bound run', async () => {
    mockProcessRequest.mockResolvedValue(agentProcessed(null));

    const response = await POST(makeRequest(decide(undefined, 'rejected')));

    expect(response.status).toBe(200);
    await response.text();
    expect(workflowMocks.start).toHaveBeenCalledOnce();
  });

  it('continues an agent-bound run at the strictest of the agent and account levels', async () => {
    mockProcessRequest.mockResolvedValue(agentProcessed('ask_every_time'));

    const response = await POST(makeRequest(decide(SEND_HASH)));

    expect(response.status).toBe(200);
    await response.text();
    expect(workflowMocks.start).toHaveBeenCalledWith(
      expect.objectContaining({ toolApprovalPolicy: 'ask_every_time' }),
    );
  });

  it('remembers Allow for this task on the run and lets the resumed leg run that tool', async () => {
    db.query.mockImplementation(async (sql: string) =>
      sql.includes('task_tool_grants') ? [{ task_tool_grants: [SEND_CALL.qualifiedName] }] : [],
    );

    const response = await POST(makeRequest(decide(SEND_HASH, 'approved-for-task')));

    expect(response.status).toBe(200);
    await response.text();
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('set task_tool_grants'),
      expect.arrayContaining([RUN_ID, 'user-1', [SEND_CALL.qualifiedName]]),
    );
    const [turn] = workflowMocks.start.mock.calls[0]!;
    expect(turn.connectorPermissions.levelFor(SEND_CALL.qualifiedName)).toBe('allow');
    expect(turn.taskToolGrants).toEqual([SEND_CALL.qualifiedName]);
  });

  it('refuses Allow for this task when the agent-capped level is Ask every time', async () => {
    mockProcessRequest.mockResolvedValue(agentProcessed('ask_every_time'));

    const response = await POST(makeRequest(decide(SEND_HASH, 'approved-for-task')));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { code: 'tool_approval_scope_refused' },
    });
    expect(checkpointMocks.release).toHaveBeenCalledOnce();
    expect(workflowMocks.start).not.toHaveBeenCalled();
  });

  it('refuses Allow for this task for a tool that spends money', async () => {
    const purchase = { ...SEND_CALL, qualifiedName: 'mcp__shop__purchase_item' };
    const checkpoint = {
      ...claimedCheckpoint,
      checkpoint: { ...claimedCheckpoint.checkpoint, pendingToolCalls: [purchase] },
    };
    checkpointMocks.claim.mockResolvedValue(checkpoint);

    const response = await POST(
      makeRequest(
        decide(toolApprovalActionHash(checkpoint.checkpoint, purchase), 'approved-for-task'),
      ),
    );

    expect(response.status).toBe(400);
    expect(workflowMocks.start).not.toHaveBeenCalled();
  });

  it('refuses Allow for this task once the run has ended', async () => {
    const response = await POST(makeRequest(decide(SEND_HASH, 'approved-for-task')));

    expect(response.status).toBe(409);
    expect(workflowMocks.start).not.toHaveBeenCalled();
  });
});

type ImportedModule0 = typeof import('@/lib/workflows/start-cloud-agent-workflow');

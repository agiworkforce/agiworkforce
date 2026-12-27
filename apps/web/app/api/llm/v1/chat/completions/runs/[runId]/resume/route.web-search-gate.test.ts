import { contextPolicySnapshotFixture } from '@/lib/services/__tests__/fixtures/context-policy-snapshot';
import { CONTEXT_POLICY_SNAPSHOT_KEY } from '@/lib/services/context-policy-snapshot';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
type ScanModule0 = typeof import('../../../lib/request-processor');
type ScanModule1 = typeof import('../../../lib/tool-loop');
type ScanModule2 = typeof import('@/lib/user-connector-tools');
type ScanModule3 = typeof import('../../../lib/connector-tool-permissions');
type ScanModule4 = typeof import('../../../lib/tool-approval-policy');
type ScanModule5 = typeof import('@/lib/services/cloud-agent-run-service');
type ScanModule6 = typeof import('@/lib/services/managed-usage-request-service');

const RUN_ID = '0190a000-0000-7000-8000-000000000001';
const CHECKPOINT_ID = '0190a000-0000-7000-8000-000000000002';
const LEASE_TOKEN = '0190a000-0000-7000-8000-000000000003';
const CONVERSATION_ID = '0190a000-0000-7000-8000-000000000004';

const mockRunAuthGate = vi.fn();
vi.mock('../../../lib/auth-gate', () => ({
  runAuthGate: (...args: unknown[]) => mockRunAuthGate(...args),
}));

vi.mock('../../../lib/turn-slot', async (importOriginal) => ({
  ...(await importOriginal<TurnSlotModule>()),
  withManagedTurnSlot: (_slot: unknown, run: () => Promise<Response>) => run(),
}));

const workspaceControls = vi.hoisted(() =>
  vi.fn(async (..._args: unknown[]) => ({ ok: true, controls: null }) as unknown),
);

vi.mock('@/lib/managed-compute-gate', () => ({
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

const policyMocks = vi.hoisted(() => ({ load: vi.fn(async () => 'ask_every_time') }));
vi.mock('../../../lib/tool-approval-policy', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  loadToolApprovalPolicy: policyMocks.load,
}));

vi.mock('../../../lib/secret-handling-gate', () => ({
  applySecretHandlingToTexts: vi.fn(async (_userId: string, texts: string[]) => ({
    action: 'allowed',
    texts,
  })),
}));

const workflowMocks = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock('@/lib/workflows/start-cloud-agent-workflow', () => ({
  runCloudAgentTurn: workflowMocks.start,
}));

const db = { query: vi.fn(), transaction: vi.fn() };
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    organizationId: null,
    db,
    userId: 'user-1',
  })),
}));

const runMocks = vi.hoisted(() => ({
  withdraw: vi.fn(),
  claim: vi.fn(),
  release: vi.fn(async () => undefined),
}));
vi.mock('@/lib/council/actions', async (importOriginal) => ({
  ...(await importOriginal<CouncilActionsModule>()),
  resumeCouncilRun: vi.fn(async () => null),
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

import { POST } from './route';
type CouncilActionsModule = typeof import('@/lib/council/actions');
type TurnSlotModule = typeof import('../../../lib/turn-slot');

const NATIVE_SEARCH_TOOL = { type: 'web_search_20260209', name: 'web_search', max_uses: 5 };
const UNRELATED_TOOL = {
  type: 'function',
  function: { name: 'get_weather', parameters: { type: 'object' } },
};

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
      [CONTEXT_POLICY_SNAPSHOT_KEY]: contextPolicySnapshotFixture(),
      model: 'claude-test',
      stream: true,
      tools: [NATIVE_SEARCH_TOOL],
    },
    messages: [{ role: 'user', content: 'what shipped today' }],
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

function makeRequest(): NextRequest {
  return new NextRequest(`http://localhost/api/llm/v1/chat/completions/runs/${RUN_ID}/resume`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-AGI-Origin-Surface': 'web' },
    body: JSON.stringify({}),
  });
}

function resumedTools(): unknown[] | undefined {
  const call = workflowMocks.start.mock.calls[0]?.[0] as
    { processed: { llmRequest: { tools?: unknown[] } } } | undefined;
  return call?.processed.llmRequest.tools;
}

describe('resume route, provider-native search under an approval policy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    policyMocks.load.mockResolvedValue('ask_every_time');
    mockRunAuthGate.mockResolvedValue({
      ok: true,
      userId: 'user-1',
      token: 'tok',
      subscription: { plan_tier: 'premium' },
    });
    runMocks.withdraw.mockResolvedValue(null);
    runMocks.claim.mockResolvedValue(claim);
    mockProcessRequest.mockImplementation(async () => ({
      ok: true,
      requestId: 'resume-request-1',
      provider: 'anthropic',
      subscriptionTier: 'premium',
      chatRequest: { model: 'claude-test', messages: [], stream: true },
      llmRequest: {
        model: 'claude-test',
        messages: [],
        max_tokens: 4096,
        stream: true,
        tools: [UNRELATED_TOOL, NATIVE_SEARCH_TOOL],
      },
      quotaWarningHeader: null,
    }));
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

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('withdraws the native search the checkpoint carried and offers the gated one', async () => {
    vi.stubEnv('PERPLEXITY_API_KEY', 'pplx-test-key');

    const response = await POST(makeRequest(), context);
    await response.text();

    const tools = resumedTools();
    expect(tools).toBeDefined();
    expect(tools).toContainEqual(UNRELATED_TOOL);
    expect(tools).not.toContainEqual(NATIVE_SEARCH_TOOL);
    expect(
      tools?.some(
        (tool) =>
          (tool as { function?: { name?: string } }).function?.name === 'web_search' &&
          (tool as { type?: string }).type === 'function',
      ),
    ).toBe(true);
  });

  it('withdraws it with no replacement when the gated backend is unconfigured', async () => {
    vi.stubEnv('PERPLEXITY_API_KEY', '');

    const response = await POST(makeRequest(), context);
    await response.text();

    expect(resumedTools()).toEqual([UNRELATED_TOOL]);
  });

  it('leaves the tool list alone when the policy auto-approves a search', async () => {
    policyMocks.load.mockResolvedValue('autonomous');
    vi.stubEnv('PERPLEXITY_API_KEY', 'pplx-test-key');

    const response = await POST(makeRequest(), context);
    await response.text();

    expect(resumedTools()).toEqual([UNRELATED_TOOL, NATIVE_SEARCH_TOOL]);
  });
});

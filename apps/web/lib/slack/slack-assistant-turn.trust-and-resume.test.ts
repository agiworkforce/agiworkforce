import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDefaultModelFor } from '@agiworkforce/types';

type RateLimitModule = typeof import('@/lib/rate-limit');
type ExecutorModule = typeof import('@/lib/services/scheduled-agent-executor');

const mocks = vi.hoisted(() => ({
  classify: vi.fn((..._args: unknown[]) => ({ shouldRun: true, approvalMode: 'auto' })),
  buildPlan: vi.fn(),
  resolveAutoRoute: vi.fn(),
  reserve: vi.fn(),
  loop: vi.fn(),
  resumedRoute: vi.fn(),
  acquire: vi.fn(),
}));

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  acquireManagedTurnSlot: (...args: unknown[]) => mocks.acquire(...args),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/adapter-providers', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ADAPTER_PROVIDERS: { openai: {} },
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop-routing', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  classifyToolLoopInputs: mocks.classify,
}));
vi.mock('@/lib/services/scheduled-agent-executor', async (importOriginal) => ({
  ...(await importOriginal<ExecutorModule>()),
  approvalToolCalls: vi.fn(() => []),
  buildScheduledToolPlan: mocks.buildPlan,
  resumedRoute: mocks.resumedRoute,
  runScheduledCompletion: vi.fn(),
  runScheduledToolLoop: mocks.loop,
  withheldToolsDirective: vi.fn(() => null),
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveEntitlementBundle: vi.fn(async () => ({ plan: 'premium', subscription: null })),
}));
vi.mock('@/lib/services/managed-compute-access', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  evaluateManagedComputeAccess: vi.fn(async () => ({ allowed: true })),
}));
vi.mock('@/lib/services/aggregator-routing', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  dispatchProviderForSelectedRoute: vi.fn(() => 'openai'),
}));
vi.mock('@/lib/server/provider-training-opt-out', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  modelKeepsInputsOutOfTraining: vi.fn(() => true),
}));
vi.mock('@/lib/server/side-call-training-policy', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  sideCallTrainingOptOut: vi.fn(async () => false),
}));
vi.mock('@/lib/services/managed-content-safety-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  enforceManagedContentSafetyPreference: vi.fn(async () => ({ enabled: false, allowed: true })),
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  reserveManagedUsageRequest: mocks.reserve,
  markManagedUsageProviderStarted: vi.fn(async () => undefined),
  finalizeManagedUsageRequest: vi.fn(async () => undefined),
}));
vi.mock('@agiworkforce/routing', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  evaluateModelAccess: vi.fn(() => ({ allowed: true })),
  resolveAutoRoute: mocks.resolveAutoRoute,
}));

import type { ScheduledRunApprovalCheckpoint } from '@/lib/services/schedule-service';

const { runSlackAssistantTurn } = await import('./slack-assistant-turn');
const { UnattendedPolicyUnreadableError } = await import('@/lib/services/scheduled-agent-executor');
const { MODEL_POLICY_UNAVAILABLE } = await import('@agiworkforce/routing');

const MODEL = getDefaultModelFor('premium', 'chat');
const ROUTE = {
  provider: 'openai',
  providerModelId: 'provider-model',
  modelKey: MODEL,
  routeId: 'route-1',
};
const DB = { query: vi.fn(async () => []) };

function slackTurn(resume?: Parameters<typeof runSlackAssistantTurn>[0]['resume']) {
  return runSlackAssistantTurn({
    db: DB as never,
    userId: 'user-1',
    organizationId: null,
    runId: 'run-1',
    surface: 'channel',
    mode: 'answer',
    channelTools: null,
    conversation: [{ role: 'user', content: 'Summarise the thread.' }],
    channelContext: null,
    timeZone: null,
    signal: new AbortController().signal,
    ...(resume ? { resume } : {}),
  });
}

function pausedCheckpoint(route = ROUTE): ScheduledRunApprovalCheckpoint {
  return {
    sessionId: 'session-1',
    turnId: 'turn-1',
    nextEventSequence: 4,
    completedSteps: 1,
    messages: [{ role: 'user' as const, content: 'Summarise the thread.' }],
    pendingToolCalls: [
      { id: 'call-1', qualifiedName: 'mcp__docs__lookup', args: {}, approvalScopes: [] },
    ],
    route,
    sensitiveContextPresent: false,
  };
}

const TRUST = { untrusted: true, shownUrls: ['https://person.example/'] };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.acquire.mockResolvedValue({
    admitted: true,
    limit: 3,
    active: 1,
    slot: { release: vi.fn(async () => undefined) },
  });
  mocks.resolveAutoRoute.mockReturnValue({
    status: 'selected',
    harnessId: 'openai/chat',
    ...ROUTE,
  });
  mocks.buildPlan.mockResolvedValue({
    tools: [],
    mcpTools: [
      {
        serverId: 'docs',
        toolName: 'lookup',
        qualifiedName: 'mcp__docs__lookup',
        origin: 'operator',
      },
    ],
    connectorPermissions: {},
    toolApprovalPolicy: 'auto_approve_read_only',
    webSearch: false,
    webFetch: false,
    codeExecution: false,
    withheldTools: [],
  });
  mocks.reserve.mockResolvedValue({
    db: {},
    userId: 'user-1',
    idempotencyKey: 'slack-run:run-1',
    requestHash: 'request-hash',
    leaseToken: 'lease-1',
    estimatedCostMicrousd: 0,
  });
  mocks.loop.mockResolvedValue({
    text: '',
    costMicrousd: 0,
    promptTokens: 1,
    completionTokens: 1,
    totalTokens: 2,
    toolsUsed: [],
    approval: { ...pausedCheckpoint(), events: [], turnTrust: TRUST },
  });
});

describe('the Slack answer and the turn trust state', () => {
  it('saves the loop trust state on the approval checkpoint', async () => {
    const outcome = await slackTurn();

    expect(outcome.kind).toBe('awaiting_approval');
    if (outcome.kind !== 'awaiting_approval') return;
    expect(outcome.approval.checkpoint.turnTrust).toEqual(TRUST);
  });

  it('gives the loop a kill-switch subject for the account', async () => {
    await slackTurn();

    const [{ processed }] = mocks.loop.mock.calls[0]! as [{ processed: Record<string, unknown> }];
    expect(processed['killSwitchSubject']).toMatchObject({
      userId: 'user-1',
      workspaceId: null,
      plan: 'premium',
      country: null,
      clientVersion: null,
    });
  });
});

describe('the Slack resume and the plan', () => {
  it('continues on the route the plan allows now, not the one saved at the pause', async () => {
    const onPlan = { ...ROUTE, providerModelId: 'auto-provider-model', routeId: 'route-auto' };
    mocks.resumedRoute.mockResolvedValue(onPlan);

    const outcome = await slackTurn({ checkpoint: pausedCheckpoint(), decision: 'approved' });

    expect(mocks.resumedRoute).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', organizationId: null }),
      ROUTE,
      expect.any(String),
      'premium',
      false,
    );
    expect(outcome.kind).toBe('awaiting_approval');
    if (outcome.kind !== 'awaiting_approval') return;
    expect(outcome.approval.checkpoint.route).toEqual(onPlan);
  });

  it('refuses the resume when the plan cannot be read', async () => {
    mocks.resumedRoute.mockRejectedValue(new UnattendedPolicyUnreadableError());

    const outcome = await slackTurn({ checkpoint: pausedCheckpoint(), decision: 'approved' });

    expect(outcome).toMatchObject({ kind: 'refused', code: MODEL_POLICY_UNAVAILABLE.code });
    expect(mocks.loop).not.toHaveBeenCalled();
  });
});

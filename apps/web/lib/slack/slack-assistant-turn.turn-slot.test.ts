import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDefaultModelFor } from '@agiworkforce/types';

type PreambleModule = typeof import('@/app/api/llm/v1/chat/completions/lib/capability-preamble');
type RateLimitModule = typeof import('@/lib/rate-limit');

const mocks = vi.hoisted(() => ({
  classify: vi.fn((..._args: unknown[]) => ({ shouldRun: false, approvalMode: 'auto' })),
  buildPlan: vi.fn(),
  resolveAutoRoute: vi.fn(),
  reserve: vi.fn(),
  complete: vi.fn(),
  acquire: vi.fn(),
  release: vi.fn(async () => undefined),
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
vi.mock('@/app/api/llm/v1/chat/completions/lib/capability-preamble', async (importOriginal) => {
  const actual = await importOriginal<PreambleModule>();
  return { ...actual, buildCapabilityPreamble: vi.fn(actual.buildCapabilityPreamble) };
});
vi.mock('@/app/api/llm/v1/chat/completions/lib/adapter-providers', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ADAPTER_PROVIDERS: { openai: {} },
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop-routing', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  classifyToolLoopInputs: mocks.classify,
}));
vi.mock('@/lib/services/scheduled-agent-executor', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  buildScheduledToolPlan: mocks.buildPlan,
  runScheduledCompletion: mocks.complete,
  runScheduledToolLoop: vi.fn(),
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

const { runSlackAssistantTurn } = await import('./slack-assistant-turn');

const MODEL = getDefaultModelFor('premium', 'chat');

const OPERATOR_TOOL = {
  serverId: 'docs',
  toolName: 'lookup',
  qualifiedName: 'mcp__docs__lookup',
  origin: 'operator',
};

function slackTurn(channelTools: readonly ('web' | 'code' | 'apps')[] | null) {
  return runSlackAssistantTurn({
    db: { query: vi.fn(async () => []) } as never,
    userId: 'user-1',
    organizationId: null,
    runId: 'run-1',
    surface: 'channel',
    mode: 'answer',
    channelTools,
    conversation: [{ role: 'user', content: 'Summarise the thread.' }],
    channelContext: null,
    timeZone: null,
    signal: new AbortController().signal,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.acquire.mockResolvedValue({
    admitted: true,
    limit: 3,
    active: 1,
    slot: { release: mocks.release },
  });
  mocks.resolveAutoRoute.mockReturnValue({
    status: 'selected',
    harnessId: 'openai/chat',
    provider: 'openai',
    providerModelId: 'provider-model',
    modelKey: MODEL,
    routeId: 'route-1',
  });
  mocks.buildPlan.mockResolvedValue({
    tools: [],
    mcpTools: [OPERATOR_TOOL],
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
  mocks.complete.mockResolvedValue({
    text: 'An answer.',
    costMicrousd: 0,
    promptTokens: 1,
    completionTokens: 1,
    totalTokens: 2,
    toolsUsed: [],
  });
});

describe('the Slack answer and the plan concurrency ceiling', () => {
  it('takes the same plan turn slot as chat and releases it when the answer is done', async () => {
    const outcome = await slackTurn(null);

    expect(outcome.kind).toBe('answered');
    expect(mocks.acquire).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', turnId: 'slack-run:run-1' }),
    );
    expect(mocks.acquire.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.reserve.mock.invocationCallOrder[0]!,
    );
    expect(mocks.release).toHaveBeenCalledTimes(1);
  });

  it('refuses the answer and reserves nothing while the plan ceiling is full', async () => {
    mocks.acquire.mockResolvedValue({
      admitted: false,
      limit: 1,
      active: 1,
      slot: null,
      denial: 'ceiling-reached',
    });

    const outcome = await slackTurn(null);

    expect(outcome).toMatchObject({ kind: 'refused', code: 'concurrent_turn_limit_reached' });
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it('releases the slot when the answer fails', async () => {
    mocks.complete.mockRejectedValue(new Error('provider down'));

    await expect(slackTurn(null)).rejects.toThrow('provider down');
    expect(mocks.release).toHaveBeenCalledTimes(1);
  });
});

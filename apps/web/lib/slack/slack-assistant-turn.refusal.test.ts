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
  entitlement: vi.fn(),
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
  resolveEntitlementBundle: (...args: unknown[]) => mocks.entitlement(...args),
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
const { finalizeManagedUsageRequest, ManagedUsageRequestError } =
  await import('@/lib/services/managed-usage-request-service');

const MODEL = getDefaultModelFor('premium', 'chat');

const TEAM_SEAT = {
  plan: 'team',
  subscription: {
    plan_tier: 'team',
    status: 'active',
    stripe_subscription_id: 'owner-stripe-sub',
    seat_source: { organizationId: 'org-1', ownerUserId: 'owner-1' },
  },
};

function slackTurn() {
  return runSlackAssistantTurn({
    db: { query: vi.fn(async () => []) } as never,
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
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.entitlement.mockResolvedValue(TEAM_SEAT);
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
    mcpTools: [],
    connectorPermissions: {},
    toolApprovalPolicy: 'auto_approve_read_only',
    webSearch: false,
    webFetch: false,
    codeExecution: false,
    withheldTools: [],
  });
});

describe('a Slack answer the usage ledger refuses', () => {
  it('offers a Team seat member no credits only its organization can buy', async () => {
    mocks.reserve.mockRejectedValue(
      new ManagedUsageRequestError(
        'Plan usage is used up. Wait for the reset.',
        402,
        'insufficient_credits',
      ),
    );

    const outcome = await slackTurn();

    expect(outcome).toEqual({
      kind: 'refused',
      code: 'insufficient_credits',
      message: 'Plan usage is used up. Wait for the reset or ask whoever manages your plan.',
      link: { label: 'View usage', path: '/settings/usage' },
    });
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it('offers a Team seat member on a rolling window no purchase either', async () => {
    mocks.reserve.mockRejectedValue(
      new ManagedUsageRequestError(
        'Weekly limit reached. Wait for the reset.',
        429,
        'rolling_weekly_limit_reached',
      ),
    );

    const outcome = await slackTurn();

    expect(outcome).toMatchObject({
      kind: 'refused',
      message: 'Weekly limit reached. Wait for the reset or ask whoever manages your plan.',
      link: { label: 'View usage', path: '/settings/usage' },
    });
  });
});

describe('a Slack answer with nothing in it', () => {
  it('charges nothing, and books what it cost', async () => {
    mocks.reserve.mockResolvedValue({ userId: 'user-1', idempotencyKey: 'key-1' });
    mocks.complete.mockResolvedValue({
      text: '',
      promptTokens: 4_000,
      completionTokens: 600,
      totalTokens: 4_600,
      costMicrousd: 9_000,
      toolsUsed: [],
    });

    await slackTurn().catch(() => undefined);

    expect(finalizeManagedUsageRequest).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outcome: 'failed',
        actualCostMicrousd: 0,
        absorbedProviderCostMicrousd: 9_000,
      }),
    );
  });
});

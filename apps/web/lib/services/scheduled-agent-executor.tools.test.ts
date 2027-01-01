import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import {
  listCanonicalModels,
  listManagedRoutesForModel,
  type ModelMetadata,
} from '@agiworkforce/types';
type ScanModule0 = typeof import('@/app/api/llm/v1/chat/completions/lib/tool-loop');
type ScanModule1 =
  typeof import('@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions');
type ScanModule2 = typeof import('@/lib/user-connector-tools');
type ScanModule3 = typeof import('@agiworkforce/routing');
type ScanModule4 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule5 = typeof import('@/lib/services/llm-cost-calculator');
type OriginalModule5 = typeof import('@/app/api/llm/v1/chat/completions/lib/tool-loop-anthropic');
type OriginalModule4 = typeof import('@/lib/e2b/runtime');
type OriginalModule3 = typeof import('@/lib/server/generated-file-persist');
type OriginalModule2 = typeof import('@/lib/services/spend-limit-service');
type OriginalModule1 = typeof import('@/lib/services/provider-adapter-service');

vi.mock('server-only', () => ({}));
type OrganizationPolicyGateModule = typeof import('@/lib/services/organization-policy-gate');
// Admission reads a workspace member's inference restrictions on the owner
// connection, which this file does not wire; route access has its own suite
// (admission.route-access.test.ts), so here the member carries none.
vi.mock('@/lib/services/organization-policy-gate', async (importOriginal) => ({
  ...(await importOriginal<OrganizationPolicyGateModule>()),
  readMemberInferenceRestrictions: async () => null,
}));

const mockBuildToolLoopStream = vi.fn();
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule5>()),
  buildToolLoopStream: (...args: unknown[]) => mockBuildToolLoopStream(...args),
  buildServingRouteId: vi.fn(() => 'route-id'),
}));
vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule4>()),
  getE2BExecutor: vi.fn(async () => null),
  pauseE2BSession: vi.fn(),
}));
vi.mock('@/lib/server/generated-file-persist', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule3>()),
  persistGeneratedFileBytes: vi.fn(),
}));

const mockLoadMcpToolDefs = vi.fn(async () => [] as unknown[]);
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return { ...actual, loadMcpToolDefs: () => mockLoadMcpToolDefs() };
});

const mockLoadConnectorToolPermissions = vi.fn();
vi.mock(
  '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions',
  async (importOriginal) => {
    const actual = await importOriginal<ScanModule1>();
    return {
      ...actual,
      loadConnectorToolPermissions: (...args: unknown[]) =>
        mockLoadConnectorToolPermissions(...args),
    };
  },
);

const mockLoadUserConnectorToolCatalog = vi.fn();
const mockConnectorsAllowed = vi.fn();
vi.mock('@/lib/connectors/connector-capability', async (importOriginal) => ({
  ...(await importOriginal<ConnectorCapabilityModule>()),
  connectorsAllowedWithoutRequest: (...args: unknown[]) => mockConnectorsAllowed(...args),
}));
vi.mock('@/lib/user-connector-tools', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  loadUserConnectorToolCatalog: (...args: unknown[]) => mockLoadUserConnectorToolCatalog(...args),
  makeUserConnectorExecutor: vi.fn(() => vi.fn()),
}));

vi.mock('@agiworkforce/routing', async (importOriginal) => {
  const actual = await importOriginal<ScanModule3>();
  return {
    ...actual,
    classifyTaskLocally: vi.fn(() => ({ type: 'general', confidence: 0.8 })),
    resolveAutoRoute: vi.fn(),
  };
});
// 6048b47b6d made the pre-turn spend gate refuse a turn whose organization
// spend state cannot be read; these tests cover tools, so spend is within limit.
vi.mock('@/lib/services/spend-limit-service', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule2>()),
  evaluateSpendLimit: vi.fn(async () => ({
    allowed: true,
    code: 'allowed',
    reason: 'Within the workspace spend limit.',
    state: null,
  })),
}));
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: { getSubscription: vi.fn() },
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  usageCreditsEnabled: vi.fn(async () => false),
  estimateMicrousdOf: (source: { estimatedCostMicrousd?: number; estimatedCostCents: number }) =>
    source.estimatedCostMicrousd ?? Math.round(source.estimatedCostCents) * 10_000,

  UPGRADE_HREF: '/pricing',
  fingerprintManagedUsageRequest: vi.fn(() => 'request-hash'),
  reserveManagedUsageRequest: vi.fn(),
  markManagedUsageProviderStarted: vi.fn(),
  coverManagedUsageStep: vi.fn(async () => ({
    operationResult: 'covered',
    estimatedCostCents: 2,
  })),
  finalizeManagedUsageRequest: vi.fn(),
  MANAGED_CHAT_CONTRACT_VERSION: '2026-07-15',
  ManagedUsageRequestError: class ManagedUsageRequestError extends Error {},
  createManagedUsageErrorBody: vi.fn(),
  markManagedUsageClientDelivered: vi.fn(),
  parseManagedUsageIdempotencyKey: vi.fn(),
  resolveManagedQuotaRecovery: vi.fn(),
}));
vi.mock('@/lib/services/llm-cost-calculator', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  LLMCostCalculator: {
    calculateListCost: vi.fn(() => null),
    calculateListCostMicrousd: vi.fn(() => null),
    estimateListCost: vi.fn(() => null),
    estimateListCostMicrousd: vi.fn(() => null),
    estimateCost: vi.fn(() => 2),
    estimateCostMicrousd: vi.fn(() => 20_000),
    calculateCost: vi.fn(() => 3),
    calculateCostMicrousd: vi.fn(() => 30_000),
    calculateCostDollars: vi.fn(() => 0.02),
  },
}));
vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule1>()),
  buildServerProviderAdapter: vi.fn(),
  toGenericUpstreamError: vi.fn(),
  buildProtocolRouteAdapter: vi.fn(),
  listAvailableManagedProviderIds: vi.fn(() => new Set()),
  resolveProviderFromModel: vi.fn(() => 'anthropic'),
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/adapter-response', () => ({
  partialCallOf: () => undefined,
  drainToLlmResponse: vi.fn(),
}));

import { resolveAutoRoute } from '@agiworkforce/routing';
import { PROVIDER_FIRST_TOKEN_DEADLINE_MS } from '@/lib/deadline-policy';
import { SubscriptionService } from '@/lib/services/subscription-service';
import {
  finalizeManagedUsageRequest,
  markManagedUsageProviderStarted,
  reserveManagedUsageRequest,
} from '@/lib/services/managed-usage-request-service';
import { buildServerProviderAdapter } from '@/lib/services/provider-adapter-service';
import {
  accumulateObservedProviderUsage,
  type ObservedProviderUsage,
} from '@/lib/services/managed-usage-accounting-service';
import { drainToLlmResponse } from '@/app/api/llm/v1/chat/completions/lib/adapter-response';
import { connectorToolPermissionsFromEntries } from '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions';
import { executeScheduledAgent } from './scheduled-agent-executor';
import type { ScheduleTask } from './schedule-service';
import { createWorkspaceMemberDatabaseFake } from '@/test/database-adapter-fake';
import { canAccessModel } from '@/lib/model-tiers';
import { readInferenceKillSwitches } from '@/lib/feature-flags/inference-kill-switches';

type ConnectorCapabilityModule = typeof import('@/lib/connectors/connector-capability');

function requireCatalogModel(predicate: (model: ModelMetadata) => boolean): ModelMetadata {
  const model = listCanonicalModels().find(predicate);
  if (!model) throw new Error('Scheduled tool-access fixture is missing from the model catalog');
  return model;
}

const TOOL_CAPABLE_MODEL = requireCatalogModel(
  (model) => model.provider === 'qwen' && model.capabilities.tools === true,
);
const TOOL_INCAPABLE_MODEL = requireCatalogModel((model) => model.capabilities.tools === false);
const FALLBACK_TOOL_MODEL = requireCatalogModel(
  (model) =>
    model.id !== TOOL_CAPABLE_MODEL.id &&
    model.provider === TOOL_CAPABLE_MODEL.provider &&
    model.capabilities.tools === true &&
    canAccessModel(model.id, 'premium') &&
    listManagedRoutesForModel(model.id).length > 0,
);
// A real managed route, so each failover hop is judged by the routing owner's
// own admission rules rather than waved through.
const FALLBACK_ROUTE = listManagedRoutesForModel(FALLBACK_TOOL_MODEL.id)[0]!;

function sseStreamFrom(lines: string[]): ReadableStream {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const line of lines) controller.enqueue(encoder.encode(line));
      controller.close();
    },
  });
}

function chunk(delta: Record<string, unknown>, finishReason: string | null = null): string {
  return `data: ${JSON.stringify({
    choices: [{ index: 0, delta, finish_reason: finishReason }],
    model: 'fixture-model',
  })}\n\n`;
}

function toolNames(call: unknown): string[] {
  const request = call as { tools?: Array<{ function?: { name?: string } }> };
  return (request.tools ?? [])
    .map((tool) => tool.function?.name)
    .filter((name): name is string => Boolean(name));
}

const task: ScheduleTask = {
  id: 'task-1',
  userId: 'user-1',
  name: 'Morning briefing',
  description: null,
  scheduleType: 'cron',
  cronExpression: '0 9 * * *',
  executeAt: null,
  intervalMs: null,
  timezone: 'UTC',
  isEnabled: true,
  expiresAt: null,
  maxExecutions: null,
  executionCount: 1,
  actionType: 'agent',
  actionConfig: null,
  prompt: 'Search the web for todays AI news and summarise it',
  model: 'auto-balanced',
  status: 'active',
  lastExecutedAt: null,
  nextExecutionAt: null,
  lastError: null,
  metadata: null,
  createdAt: '2026-07-01T00:00:00.000Z',
  updatedAt: '2026-07-01T00:00:00.000Z',
};

const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const executionScope = {
  db: createWorkspaceMemberDatabaseFake(ORGANIZATION_ID),
  userId: 'user-1',
  organizationId: ORGANIZATION_ID,
  budgetMs: 40_000,
};

const CONNECTOR_TOOL = {
  qualifiedName: 'mcp__github__list_issues',
  serverId: 'github',
  toolName: 'list_issues',
  description: 'List issues',
  origin: 'connector' as const,
  inputSchema: { type: 'object', properties: {} },
};

function permissions(level?: 'allow' | 'ask' | 'deny') {
  return connectorToolPermissionsFromEntries(
    level
      ? [{ connectorId: CONNECTOR_TOOL.serverId, toolName: CONNECTOR_TOOL.toolName, level }]
      : [],
  );
}

function routeTo(model: ModelMetadata) {
  vi.mocked(resolveAutoRoute).mockReturnValue({
    status: 'selected',
    requestedSelection: 'auto-balanced',
    requestedProfile: 'balanced',
    effectiveProfile: 'balanced',
    taskType: 'general',
    modelKey: model.id,
    provider: model.provider,
    providerModelId: model.id,
    routeId: 'route-1',
    harnessId: 'managed/chat',
    fallbacks: [],
    reason: 'preferred_slot',
  } as never);
}

/** Admission picks the tool-capable model and ranks a real managed route behind it. */
function routeWithFallback(): void {
  vi.mocked(resolveAutoRoute).mockReturnValue({
    status: 'selected',
    requestedSelection: 'auto-balanced',
    requestedProfile: 'balanced',
    effectiveProfile: 'balanced',
    taskType: 'general',
    modelKey: TOOL_CAPABLE_MODEL.id,
    provider: TOOL_CAPABLE_MODEL.provider,
    providerModelId: TOOL_CAPABLE_MODEL.id,
    routeId: 'route-1',
    harnessId: 'managed/chat',
    fallbacks: [
      {
        modelKey: FALLBACK_TOOL_MODEL.id,
        provider: FALLBACK_ROUTE.provider,
        providerModelId: FALLBACK_ROUTE.providerModelId,
        routeId: FALLBACK_ROUTE.routeId,
        harnessId: 'managed/chat',
      },
    ],
    reason: 'preferred_slot',
  } as never);
}

/** The admitted route fails before it answers; any other route answers. */
function failFirstRoute(): void {
  mockBuildToolLoopStream.mockImplementation(
    async (_provider: string, _processed: unknown, request: { model: string }) => {
      if (request.model === TOOL_CAPABLE_MODEL.id) {
        throw Object.assign(new Error('Service unavailable'), { status: 503 });
      }
      return sseStreamFrom([chunk({ content: 'Answered elsewhere.' }), chunk({}, 'stop')]);
    },
  );
}

describe('scheduled agent tool access', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('PERPLEXITY_API_KEY', 'test-search-key');
    vi.mocked(SubscriptionService.getSubscription).mockResolvedValue({
      plan_tier: 'premium',
      status: 'active',
    } as never);
    routeTo(TOOL_CAPABLE_MODEL);
    mockLoadMcpToolDefs.mockResolvedValue([]);
    mockLoadUserConnectorToolCatalog.mockResolvedValue({ tools: [], dropped: [], limit: null });
    mockConnectorsAllowed.mockResolvedValue(true);
    mockLoadConnectorToolPermissions.mockResolvedValue(permissions());
    vi.mocked(reserveManagedUsageRequest).mockResolvedValue({
      db: { query: vi.fn() },
      userId: 'user-1',
      idempotencyKey: 'schedule-run:run-1',
      requestHash: 'request-hash',
      leaseToken: 'lease-1',
      estimatedCostMicrousd: 20_000,
    } as never);
    vi.mocked(markManagedUsageProviderStarted).mockResolvedValue();
    vi.mocked(finalizeManagedUsageRequest).mockResolvedValue({
      requestStatus: 'completed',
      operationResult: 'finalized',
      settlementStatus: 'succeeded',
      actualCostCents: 3,
      actualCostMicrousd: 30_000,
    });
    mockBuildToolLoopStream.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('does not deliver a partial scheduled result after the worker signal was aborted', async () => {
    const controller = new AbortController();
    const reason = new Error('Scheduled worker stopped');
    mockBuildToolLoopStream.mockImplementationOnce(
      async () =>
        new ReadableStream({
          start(stream) {
            stream.enqueue(new TextEncoder().encode(chunk({ content: 'Partial result' })));
            setTimeout(() => {
              controller.abort(reason);
              stream.error(reason);
            }, 0);
          },
        }),
    );
    await expect(
      executeScheduledAgent(task, controller.signal, 'run-stop', executionScope),
    ).rejects.toBe(reason);
  });

  it('offers a scheduled run the platform web tools and runs the tool it calls', async () => {
    mockBuildToolLoopStream
      .mockResolvedValueOnce(
        sseStreamFrom([
          chunk({
            tool_calls: [
              {
                index: 0,
                id: 'call_1',
                function: { name: 'url_fetch', arguments: JSON.stringify({ url: 'x' }) },
              },
            ],
          }),
          chunk({}, 'tool_calls'),
        ]),
      )
      .mockResolvedValueOnce(
        sseStreamFrom([chunk({ content: 'Here is the news.' }), chunk({}, 'stop')]),
      );

    const result = await executeScheduledAgent(
      task,
      new AbortController().signal,
      'run-1',
      executionScope,
    );

    expect(mockBuildToolLoopStream).toHaveBeenCalled();
    const firstRequest = mockBuildToolLoopStream.mock.calls[0]?.[2];
    expect(toolNames(firstRequest)).toEqual(expect.arrayContaining(['web_search', 'url_fetch']));
    expect(result.text).toBe('Here is the news.');
    expect(result.toolsUsed).toContain('url_fetch');
    expect(drainToLlmResponse).not.toHaveBeenCalled();
  });

  describe('a run that ends with no answer', () => {
    const SPENT = { inputTokens: 4_000, outputTokens: 600 };
    const answersWith = (...steps: string[][]) => {
      for (const lines of steps) {
        mockBuildToolLoopStream.mockImplementationOnce(
          async (
            _provider: string,
            _processed: unknown,
            _request: unknown,
            _model: string,
            sink: { usage?: ObservedProviderUsage },
          ) => {
            if (sink.usage) accumulateObservedProviderUsage(sink.usage, SPENT);
            return sseStreamFrom(lines);
          },
        );
      }
    };
    const settled = () => vi.mocked(finalizeManagedUsageRequest).mock.calls[0]?.[0];
    const runTask = () =>
      executeScheduledAgent(task, new AbortController().signal, 'run-empty', executionScope);

    it('charges nothing when no tool ran, and books what it cost', async () => {
      answersWith([chunk({}, 'stop')]);
      await expect(runTask()).rejects.toThrow();

      expect(finalizeManagedUsageRequest).toHaveBeenCalledTimes(1);
      expect(settled()).toMatchObject({ outcome: 'failed', actualCostMicrousd: 0 });
      expect(settled()?.absorbedProviderCostMicrousd).toBeGreaterThan(0);
    });

    it('charges what its tools used when one ran', async () => {
      const call = {
        index: 0,
        id: 'call_1',
        function: { name: 'url_fetch', arguments: JSON.stringify({ url: 'x' }) },
      };
      answersWith([chunk({ tool_calls: [call] }), chunk({}, 'tool_calls')], [chunk({}, 'stop')]);
      await expect(runTask()).rejects.toThrow();

      expect(settled()).toMatchObject({ outcome: 'completed' });
      expect(settled()?.actualCostMicrousd).toBeGreaterThan(0);
    });
  });

  // WEB-SCHEDULE-RUN-DEADLINE-01: a step whose route fails before it answers
  // moves to the next route admission ranked, instead of ending the run.
  it('answers from the next admitted route when the first one is unavailable', async () => {
    routeWithFallback();
    failFirstRoute();

    const result = await executeScheduledAgent(
      task,
      new AbortController().signal,
      'run-failover',
      executionScope,
    );

    const models = mockBuildToolLoopStream.mock.calls.map(
      (call) => (call[2] as { model: string }).model,
    );
    expect(models[0]).toBe(TOOL_CAPABLE_MODEL.id);
    expect(models.at(-1)).toBe(FALLBACK_TOOL_MODEL.id);
    expect(result.text).toBe('Answered elsewhere.');
    expect(result.model).toBe(FALLBACK_TOOL_MODEL.id);
    expect(vi.mocked(finalizeManagedUsageRequest).mock.calls.at(-1)?.[0]).toMatchObject({
      outcome: 'completed',
      usage: { model: FALLBACK_TOOL_MODEL.id },
    });
  });

  it('waits for a step that is silent for longer than a reader would', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      routeTo(TOOL_CAPABLE_MODEL);
      const encoder = new TextEncoder();
      mockBuildToolLoopStream.mockResolvedValueOnce(
        new ReadableStream({
          start(controller) {
            setTimeout(() => {
              controller.enqueue(encoder.encode(chunk({ content: 'The long report.' })));
              controller.enqueue(encoder.encode(chunk({}, 'stop')));
              controller.close();
            }, PROVIDER_FIRST_TOKEN_DEADLINE_MS * 3);
          },
        }),
      );

      const run = executeScheduledAgent(
        task,
        new AbortController().signal,
        'run-silent',
        executionScope,
      );
      const settled = run.catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(PROVIDER_FIRST_TOKEN_DEADLINE_MS * 4);

      expect(await settled).toMatchObject({ text: 'The long report.' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('never moves to a route that was switched off for the account when the run was admitted', async () => {
    // The routing owner already leaves a switched-off route out of the ranking;
    // this is the hop's own check, which must hold if a ranking ever carries one.
    vi.mocked(readInferenceKillSwitches).mockResolvedValueOnce({
      status: 'read',
      switchedOff: { modelKeys: [], providers: [], routeIds: [FALLBACK_ROUTE.routeId] },
    });
    routeWithFallback();
    failFirstRoute();

    await expect(
      executeScheduledAgent(task, new AbortController().signal, 'run-switched-off', executionScope),
    ).rejects.toThrow();

    const models = mockBuildToolLoopStream.mock.calls.map(
      (call) => (call[2] as { model: string }).model,
    );
    expect(models).not.toContain(FALLBACK_TOOL_MODEL.id);
  });

  it('stores a paused run on its route alone, without the failover inputs of the run that paused', async () => {
    mockLoadUserConnectorToolCatalog.mockResolvedValue({
      tools: [CONNECTOR_TOOL],
      dropped: [],
      limit: null,
    });
    mockBuildToolLoopStream.mockResolvedValueOnce(
      sseStreamFrom([
        chunk({
          tool_calls: [
            {
              index: 0,
              id: 'call_ask',
              function: { name: CONNECTOR_TOOL.qualifiedName, arguments: '{}' },
            },
          ],
        }),
        chunk({}, 'tool_calls'),
      ]),
    );

    const result = await executeScheduledAgent(
      task,
      new AbortController().signal,
      'run-paused',
      executionScope,
    );

    expect(result.approval?.checkpoint.route).toEqual({
      provider: TOOL_CAPABLE_MODEL.provider,
      providerModelId: TOOL_CAPABLE_MODEL.id,
      modelKey: TOOL_CAPABLE_MODEL.id,
      routeId: 'route-1',
    });
  });

  it('stores only the answer when the model reasons before it', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(
      sseStreamFrom([
        chunk({ content: '<thinking>' }),
        chunk({ content: '**Creating a haiku** I need to write a haiku.' }),
        chunk({ content: '</thinking>' }),
        chunk({ content: 'Petals on the wind' }),
        chunk({}, 'stop'),
      ]),
    );

    const result = await executeScheduledAgent(
      task,
      new AbortController().signal,
      'run-reasoning',
      executionScope,
    );

    expect(result.text).toBe('Petals on the wind');
  });

  it('offers a connector tool with no saved verdict, since calling it pauses the run for approval', async () => {
    mockLoadUserConnectorToolCatalog.mockResolvedValue({
      tools: [CONNECTOR_TOOL],
      dropped: [],
      limit: null,
    });
    mockBuildToolLoopStream.mockResolvedValue(
      sseStreamFrom([chunk({ content: 'done' }), chunk({}, 'stop')]),
    );

    await executeScheduledAgent(task, new AbortController().signal, 'run-2', executionScope);

    expect(toolNames(mockBuildToolLoopStream.mock.calls[0]?.[2])).toContain(
      CONNECTOR_TOOL.qualifiedName,
    );
  });

  it('offers a connector tool the user already pre-approved', async () => {
    mockLoadConnectorToolPermissions.mockResolvedValue(permissions('allow'));
    mockLoadUserConnectorToolCatalog.mockResolvedValue({
      tools: [CONNECTOR_TOOL],
      dropped: [],
      limit: null,
    });
    mockBuildToolLoopStream.mockResolvedValue(
      sseStreamFrom([chunk({ content: 'done' }), chunk({}, 'stop')]),
    );

    await executeScheduledAgent(task, new AbortController().signal, 'run-3', executionScope);

    expect(toolNames(mockBuildToolLoopStream.mock.calls[0]?.[2])).toContain(
      CONNECTOR_TOOL.qualifiedName,
    );
  });

  it('offers no connector tool when the connector decision is closed', async () => {
    mockConnectorsAllowed.mockResolvedValue(false);
    mockLoadUserConnectorToolCatalog.mockResolvedValue({
      tools: [CONNECTOR_TOOL],
      dropped: [],
      limit: null,
    });
    mockBuildToolLoopStream.mockResolvedValue(
      sseStreamFrom([chunk({ content: 'done' }), chunk({}, 'stop')]),
    );

    await executeScheduledAgent(task, new AbortController().signal, 'run-4', executionScope);

    expect(mockLoadUserConnectorToolCatalog).not.toHaveBeenCalled();
    expect(toolNames(mockBuildToolLoopStream.mock.calls[0]?.[2])).not.toContain(
      CONNECTOR_TOOL.qualifiedName,
    );
  });

  it('falls back to a single completion when the routed model cannot call tools', async () => {
    routeTo(TOOL_INCAPABLE_MODEL);
    vi.mocked(buildServerProviderAdapter).mockReturnValue({
      stream: vi.fn(() => ({}) as never),
    } as never);
    vi.mocked(drainToLlmResponse).mockResolvedValue({
      providerElapsedMs: 0,
      model: TOOL_INCAPABLE_MODEL.id,
      content: 'Plain answer',
      promptTokens: 10,
      completionTokens: 5,
      totalTokens: 15,
    });

    const result = await executeScheduledAgent(
      task,
      new AbortController().signal,
      'run-4',
      executionScope,
    );

    expect(mockBuildToolLoopStream).not.toHaveBeenCalled();
    expect(result.text).toBe('Plain answer');
    expect(result.toolsUsed).toBeUndefined();
  });
});

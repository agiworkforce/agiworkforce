import { beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/lib/logger';
import { dispatchProviderForSelectedRoute } from '@/lib/services/aggregator-routing';
import {
  getRegistryRoute,
  getModelEffortOptions,
  listCanonicalModels,
  listManagedRoutesForModel,
} from '@agiworkforce/types';
type ScanModule0 = typeof import('next/server');
type AdmissionModule = typeof import('@/lib/server/managed-cloud-routing/admission');
type ScanModule2 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule3 = typeof import('@/lib/services/entitlement-resolution');
type ScanModule4 = typeof import('@/lib/services/free-trial-service');
type OriginalModule4 = typeof import('@/lib/logger');
type OriginalModule3 = typeof import('@/lib/services/cogs-ledger-service');
type OriginalModule2 = typeof import('@/lib/services/provider-adapter-service');
type OriginalModule1 = typeof import('@/lib/server/key-value');

vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return { ...actual, after: (fn: Promise<unknown>) => fn };
});

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule4>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

const SELECTED_ROUTE = {
  status: 'selected' as const,
  requestedSelection: 'auto',
  requestedProfile: null,
  effectiveProfile: 'balanced',
  taskType: 'simple_chat',
  modelKey: 'test.model',
  provider: 'anthropic',
  providerModelId: 'test-provider-model-id',
  routeId: 'test-route',
  harnessId: 'test/chat',
  fallbacks: [],
  reason: 'preferred_slot',
};

const admittedRouteMock = vi.fn(() => SELECTED_ROUTE);
const admissionCalls: unknown[] = [];
let refuseAdmission = false;
async function admitManagedCloudRouteMock(call: unknown) {
  admissionCalls.push(call);
  if (refuseAdmission)
    return { status: 'refused' as const, reason: 'policy_unreadable', code: null };
  const route = admittedRouteMock();
  return {
    status: 'admitted' as const,
    route,
    dispatchProvider: dispatchProviderForSelectedRoute(route),
  };
}
vi.mock('@/lib/server/managed-cloud-routing/admission', async (importOriginal) => ({
  ...(await importOriginal<AdmissionModule>()),
  admitManagedCloudRoute: (call: unknown) => admitManagedCloudRouteMock(call),
}));

const drainToLlmResponseMock = vi.fn();
vi.mock('@/app/api/llm/v1/chat/completions/lib/adapter-response', () => ({
  partialCallOf: () => undefined,
  drainToLlmResponse: (...args: unknown[]) => drainToLlmResponseMock(...args),
}));

const streamedRequests: unknown[] = [];
const buildServerProviderAdapterMock = vi.fn((_provider: string) => ({
  stream: (request: unknown) => {
    streamedRequests.push(structuredClone(request));
    return (async function* () {})();
  },
}));

const recordSettledProviderCostMock = vi.fn(async (..._args: unknown[]) => {});
vi.mock('@/lib/services/cogs-ledger-service', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule3>()),
  recordSettledProviderCost: (...args: unknown[]) => recordSettledProviderCostMock(...args),
  getOrganizationMonthToDateSpendCents: vi.fn(async () => 0),
}));

const reserveMock = vi.fn(async (..._args: unknown[]) => ({
  db: {},
  userId: 'user_1',
  idempotencyKey: 'title:conv_1',
  requestHash: 'hash',
  leaseToken: 'lease',
  estimatedCostMicrousd: 200,
  estimatedCostCents: 1,
  quotaFeature: 'conversation_title',
}));
const finalizeMock = vi.fn(async (..._args: unknown[]) => ({
  requestStatus: 'completed',
  operationResult: 'finalized',
  settlementStatus: 'succeeded',
  actualCostCents: 1,
}));
const markStartedMock = vi.fn(async (..._args: unknown[]) => {});
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  reserveManagedUsageRequest: (...args: unknown[]) => reserveMock(...args),
  finalizeManagedUsageRequest: (...args: unknown[]) => finalizeMock(...args),
  markManagedUsageProviderStarted: (...args: unknown[]) => markStartedMock(...args),
  fingerprintManagedUsageRequest: () => 'hash',
}));

const resolveEntitledPlanTierMock = vi.fn(async (..._args: unknown[]) => 'premium');
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  resolveEntitledPlanTier: (...args: unknown[]) => resolveEntitledPlanTierMock(...args),
}));

const beginFreeTrialRequestMock = vi.fn();
const settleFreeTrialRequestMock = vi.fn(async (..._args: unknown[]) => undefined);
vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  beginFreeTrialRequest: (...args: unknown[]) => beginFreeTrialRequestMock(...args),
  settleFreeTrialRequest: (...args: unknown[]) => settleFreeTrialRequestMock(...args),
}));

vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule2>()),
  listAvailableManagedProviderIds: vi.fn(() => new Set<string>()),
  buildServerProviderAdapter: (provider: string) => buildServerProviderAdapterMock(provider),
  toGenericUpstreamError: (provider: string) => new Error(`upstream ${provider}`),
  buildProtocolRouteAdapter: vi.fn(),
}));

class FakeRedis {
  store = new Map<string, unknown>();
  async get<T>(key: string): Promise<T | null> {
    return (this.store.get(key) as T | undefined) ?? null;
  }
  async set(key: string, value: unknown): Promise<'OK'> {
    this.store.set(key, value);
    return 'OK';
  }
}

let redisClient: FakeRedis | null = null;
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule1>()),
  getKeyValueStore: () =>
    redisClient ? createUpstashKeyValueStore(redisClient as unknown as UpstashRedisLike) : null,
}));

import { createUpstashKeyValueStore, type UpstashRedisLike } from '@agiworkforce/key-value';

import {
  scheduleConversationTitleGeneration,
  type ScheduleTitleGenerationInput,
} from './generate-title';

const CONVERSATION_ID = 'conv_1';
const USER_ID = 'user_1';

function fakeDb(overrides: { isTemporary?: boolean } = {}) {
  const executed: unknown[][] = [];
  return {
    query: vi.fn(async () => [{ is_temporary: overrides.isTemporary ?? false }]),
    execute: vi.fn(async (_sql: string, params?: unknown[]) => {
      executed.push(params ?? []);
      return 1;
    }),
    executed,
  };
}

function scheduleInput(
  db: ReturnType<typeof fakeDb>,
  overrides: Partial<ScheduleTitleGenerationInput> = {},
): ScheduleTitleGenerationInput {
  return {
    db: db as unknown as ScheduleTitleGenerationInput['db'],
    conversationId: CONVERSATION_ID,
    userId: USER_ID,
    organizationId: null,
    content: 'help me refactor the authentication module please',
    expectedCurrentTitle: 'help me refactor the authentication module pl...',
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  streamedRequests.length = 0;
  redisClient = new FakeRedis();
  resolveEntitledPlanTierMock.mockResolvedValue('premium');
  admittedRouteMock.mockReturnValue(SELECTED_ROUTE);
  admissionCalls.length = 0;
  refuseAdmission = false;
  drainToLlmResponseMock.mockResolvedValue({
    model: 'test.model',
    content: 'Refactor auth module',
    promptTokens: 12,
    completionTokens: 4,
    totalTokens: 16,
  });
});

describe('routing', () => {
  it('asks for a utility route on behalf of the conversation the title belongs to', async () => {
    scheduleConversationTitleGeneration(scheduleInput(fakeDb()));
    await new Promise((resolve) => setImmediate(resolve));

    expect(admissionCalls).toEqual([
      {
        kind: 'utility',
        account: expect.objectContaining({
          userId: USER_ID,
          organizationId: null,
          conversationId: CONVERSATION_ID,
        }),
      },
    ]);
  });

  it('keeps the truncated title and never calls the provider when admission refuses', async () => {
    refuseAdmission = true;
    const db = fakeDb();

    scheduleConversationTitleGeneration(scheduleInput(db));
    await new Promise((resolve) => setImmediate(resolve));

    expect(drainToLlmResponseMock).not.toHaveBeenCalled();
    expect(reserveMock).not.toHaveBeenCalled();
    expect(db.execute).not.toHaveBeenCalled();
  });
});

describe('attachments', () => {
  it('gives the titler the attached file names beside the message', async () => {
    scheduleConversationTitleGeneration(
      scheduleInput(fakeDb(), { attachmentNames: ['q3-budget.xlsx', 'notes.pdf'] }),
    );
    await new Promise((resolve) => setImmediate(resolve));

    const sent = JSON.stringify(streamedRequests[0]);
    expect(sent).toContain('Attached files: q3-budget.xlsx, notes.pdf');
  });

  it('titles a message that is only attachments', async () => {
    scheduleConversationTitleGeneration(
      scheduleInput(fakeDb(), { content: '', attachmentNames: ['q3-budget.xlsx'] }),
    );
    await new Promise((resolve) => setImmediate(resolve));

    expect(drainToLlmResponseMock).toHaveBeenCalledTimes(1);
  });
});

describe('a titler that answers the message', () => {
  it('sends the message as text to name, not as a request', async () => {
    scheduleConversationTitleGeneration(scheduleInput(fakeDb()));
    await new Promise((resolve) => setImmediate(resolve));

    const sent = JSON.stringify(streamedRequests[0]);
    expect(sent).toContain('<message>\\nhelp me refactor the authentication module please');
  });

  it.each([
    'Herons stand still in shallow water. They watch for fish without moving',
    'Please attach the route brief so I can identify the station you mean',
  ])('keeps the truncated title when the reply is an answer: %s', async (answer) => {
    drainToLlmResponseMock.mockResolvedValue({
      model: 'test.model',
      content: answer,
      promptTokens: 12,
      completionTokens: 24,
      totalTokens: 36,
    });
    const db = fakeDb();

    scheduleConversationTitleGeneration(
      scheduleInput(db, {
        content: 'Write a three-line note about herons and save it as heron-note.md',
      }),
    );
    await new Promise((resolve) => setImmediate(resolve));

    expect(drainToLlmResponseMock).toHaveBeenCalledTimes(1);
    expect(db.execute).not.toHaveBeenCalled();
  });
});

describe('a title with abbreviations', () => {
  it.each(['Node.js vs. Deno for scripts', 'U.S. tax filing deadlines'])(
    'keeps %s',
    async (title) => {
      drainToLlmResponseMock.mockResolvedValue({
        model: 'test.model',
        content: title,
        promptTokens: 12,
        completionTokens: 6,
        totalTokens: 18,
      });
      const db = fakeDb();

      scheduleConversationTitleGeneration(scheduleInput(db));
      await new Promise((resolve) => setImmediate(resolve));

      expect(db.executed[0]?.[0]).toBe(title);
      expect(db.execute.mock.calls[0]?.[0]).not.toContain('updated_at');
    },
  );
});

describe('exact-response cache integration', () => {
  it('leaves the tiny title budget for text when the selected route admits none effort', async () => {
    const model = listCanonicalModels().find(
      (candidate) =>
        getModelEffortOptions(candidate.id).includes('none') &&
        listManagedRoutesForModel(candidate.id).some((route) => route.provider === 'openai'),
    );
    if (!model) throw new Error('Catalog fixture with none effort is unavailable');
    const route = listManagedRoutesForModel(model.id).find(
      (candidate) => candidate.provider === 'openai',
    )!;
    const registry = getRegistryRoute(route.routeId)!;
    admittedRouteMock.mockReturnValueOnce({
      ...SELECTED_ROUTE,
      modelKey: registry.modelKey,
      provider: registry.provider,
      providerModelId: registry.providerModelId,
      routeId: route.routeId,
      harnessId: registry.harnessId,
    });
    scheduleConversationTitleGeneration(scheduleInput(fakeDb()));
    await new Promise((resolve) => setImmediate(resolve));
    expect(streamedRequests[0]).toMatchObject({ effort: 'none', maxOutputTokens: 24 });
  });

  it('does not force an unregistered effort onto a route without that capability', async () => {
    scheduleConversationTitleGeneration(scheduleInput(fakeDb()));
    await new Promise((resolve) => setImmediate(resolve));
    expect(streamedRequests[0]).not.toHaveProperty('effort');
  });

  it.each(['', '   \n '])(
    'does not cache unusable title text %j while still settling provider usage',
    async (content) => {
      drainToLlmResponseMock.mockResolvedValueOnce({
        content,
        model: 'test.model',
        promptTokens: 64,
        completionTokens: 24,
        totalTokens: 88,
        reasoningOutputTokens: 24,
      });
      const db = fakeDb();
      scheduleConversationTitleGeneration(scheduleInput(db));
      await new Promise((resolve) => setImmediate(resolve));
      expect(redisClient!.store.size).toBe(0);
      expect(db.executed).toHaveLength(0);
      expect(finalizeMock).toHaveBeenCalledTimes(1);
      expect(finalizeMock.mock.calls[0]?.[0]).toMatchObject({ outcome: 'completed' });
      const warning = vi.mocked(logger.warn).mock.calls.find((call) => {
        const fields: unknown = call[0];
        return (
          typeof fields === 'object' &&
          fields !== null &&
          'event' in fields &&
          fields.event === 'conversation_title_unusable'
        );
      });
      expect(warning?.[0]).toMatchObject({
        conversationId: CONVERSATION_ID,
        requestId: `title:${CONVERSATION_ID}`,
      });
      expect(JSON.stringify(warning)).not.toContain(scheduleInput(db).content);
    },
  );

  it('recovers a new conversation from an old empty cached result', async () => {
    scheduleConversationTitleGeneration(scheduleInput(fakeDb()));
    await new Promise((resolve) => setImmediate(resolve));
    const cached = [...redisClient!.store.entries()][0];
    if (!cached || typeof cached[1] !== 'object' || cached[1] === null)
      throw new Error('Expected the actual stored cache record');
    redisClient!.store.set(cached[0], { ...cached[1], content: '' });
    const db = fakeDb();
    drainToLlmResponseMock.mockResolvedValueOnce({
      content: 'Recovered title',
      model: 'test.model',
      promptTokens: 64,
      completionTokens: 3,
      totalTokens: 67,
    });
    scheduleConversationTitleGeneration(scheduleInput(db, { conversationId: 'conv_2' }));
    await new Promise((resolve) => setImmediate(resolve));
    expect(drainToLlmResponseMock).toHaveBeenCalledTimes(2);
    expect(db.executed.some((params) => params[0] === 'Recovered title')).toBe(true);
  });

  it('maps a selected OpenRouter route to the dispatch adapter key', async () => {
    const managedOpenRouterRoute = listCanonicalModels()
      .flatMap((model) => listManagedRoutesForModel(model.id))
      .find((route) => route.provider === 'open_router');
    if (!managedOpenRouterRoute) throw new Error('Managed OpenRouter route fixture is missing');
    const registryRoute = getRegistryRoute(managedOpenRouterRoute.routeId);
    if (!registryRoute) throw new Error('Managed OpenRouter registry route fixture is missing');

    admittedRouteMock.mockReturnValueOnce({
      ...SELECTED_ROUTE,
      modelKey: registryRoute.modelKey,
      provider: registryRoute.provider,
      providerModelId: registryRoute.providerModelId,
      routeId: managedOpenRouterRoute.routeId,
      harnessId: registryRoute.harnessId,
    });

    scheduleConversationTitleGeneration(scheduleInput(fakeDb()));
    await new Promise((resolve) => setImmediate(resolve));

    expect(buildServerProviderAdapterMock).toHaveBeenCalledWith('openrouter');
  });

  it('calls the provider on the first request and reuses the cached title on an identical second request', async () => {
    const dbFirst = fakeDb();
    scheduleConversationTitleGeneration(scheduleInput(dbFirst));
    await new Promise((resolve) => setImmediate(resolve));
    expect(drainToLlmResponseMock).toHaveBeenCalledTimes(1);
    expect(dbFirst.executed[0]?.[0]).toBe('Refactor auth module');

    const dbSecond = fakeDb();
    scheduleConversationTitleGeneration(scheduleInput(dbSecond));
    await new Promise((resolve) => setImmediate(resolve));
    expect(drainToLlmResponseMock).toHaveBeenCalledTimes(1);
    expect(dbSecond.executed[0]?.[0]).toBe('Refactor auth module');
  });

  it('reserves and finalizes exactly once on a cache miss and spends nothing on the cache hit', async () => {
    const dbFirst = fakeDb();
    scheduleConversationTitleGeneration(scheduleInput(dbFirst));
    await new Promise((resolve) => setImmediate(resolve));
    expect(reserveMock).toHaveBeenCalledTimes(1);
    expect(reserveMock.mock.calls[0]?.[0]).toMatchObject({
      userId: USER_ID,
      idempotencyKey: `title:${CONVERSATION_ID}`,
      quotaFeature: 'conversation_title',
      planTier: 'premium',
      isFlagship: false,
    });
    expect(finalizeMock).toHaveBeenCalledTimes(1);
    expect(finalizeMock.mock.calls[0]?.[0]).toMatchObject({ outcome: 'completed' });
    expect(recordSettledProviderCostMock).not.toHaveBeenCalled();

    const dbSecond = fakeDb();
    scheduleConversationTitleGeneration(scheduleInput(dbSecond));
    await new Promise((resolve) => setImmediate(resolve));
    expect(reserveMock).toHaveBeenCalledTimes(1);
    expect(finalizeMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the truncated title and never calls the provider when the reservation is refused', async () => {
    reserveMock.mockRejectedValueOnce(new Error('Usage budget exhausted'));
    const db = fakeDb();
    scheduleConversationTitleGeneration(scheduleInput(db));
    await new Promise((resolve) => setImmediate(resolve));

    expect(drainToLlmResponseMock).not.toHaveBeenCalled();
    expect(finalizeMock).not.toHaveBeenCalled();
    expect(db.executed).toHaveLength(0);
  });

  it('releases the reservation when the provider call fails', async () => {
    drainToLlmResponseMock.mockRejectedValueOnce(new Error('upstream anthropic'));
    const db = fakeDb();
    scheduleConversationTitleGeneration(scheduleInput(db));
    await new Promise((resolve) => setImmediate(resolve));

    expect(reserveMock).toHaveBeenCalledTimes(1);
    expect(finalizeMock).toHaveBeenCalledTimes(1);
    expect(finalizeMock.mock.calls[0]?.[0]).toMatchObject({
      outcome: 'failed',
      actualCostCents: 0,
    });
    expect(db.executed).toHaveLength(0);
  });

  it('bypasses the cache for a temporary conversation and never reads or writes a cached entry', async () => {
    const db = fakeDb({ isTemporary: true });
    scheduleConversationTitleGeneration(scheduleInput(db));
    await new Promise((resolve) => setImmediate(resolve));
    expect(drainToLlmResponseMock).toHaveBeenCalledTimes(1);
    expect(redisClient!.store.size).toBe(0);

    const dbSecond = fakeDb({ isTemporary: true });
    scheduleConversationTitleGeneration(scheduleInput(dbSecond));
    await new Promise((resolve) => setImmediate(resolve));
    expect(drainToLlmResponseMock).toHaveBeenCalledTimes(2);
  });

  it('keeps two different users on two different first messages from colliding', async () => {
    const dbUserOne = fakeDb();
    scheduleConversationTitleGeneration(scheduleInput(dbUserOne, { userId: 'user_a' }));
    await new Promise((resolve) => setImmediate(resolve));
    expect(drainToLlmResponseMock).toHaveBeenCalledTimes(1);

    const dbUserTwo = fakeDb();
    scheduleConversationTitleGeneration(scheduleInput(dbUserTwo, { userId: 'user_b' }));
    await new Promise((resolve) => setImmediate(resolve));
    expect(drainToLlmResponseMock).toHaveBeenCalledTimes(2);
  });
});

describe('free accounts on the Free usage windows', () => {
  const FREE_RESERVATION = {
    kind: 'free_trial' as const,
    userId: USER_ID,
    requestId: `title:${CONVERSATION_ID}`,
    reservedMicrousd: 4_000,
  };

  beforeEach(() => {
    resolveEntitledPlanTierMock.mockResolvedValue('free');
  });

  it('reserves the call on the Free windows and settles its measured cost there', async () => {
    beginFreeTrialRequestMock.mockResolvedValue({ ok: true, reservation: FREE_RESERVATION });
    const db = fakeDb();

    scheduleConversationTitleGeneration(scheduleInput(db));
    await new Promise((resolve) => setImmediate(resolve));

    expect(reserveMock).not.toHaveBeenCalled();
    expect(beginFreeTrialRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        requestId: `title:${CONVERSATION_ID}`,
        leaseSeconds: 60,
        provider: SELECTED_ROUTE.provider,
        model: SELECTED_ROUTE.modelKey,
        estimatedMicrousd: expect.any(Number),
      }),
    );
    expect(settleFreeTrialRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        reservation: FREE_RESERVATION,
        outcome: 'completed',
        provider: SELECTED_ROUTE.provider,
        model: SELECTED_ROUTE.modelKey,
        cost: { tokenMicrousd: expect.any(Number), toolMicrousd: 0 },
      }),
    );
    expect(finalizeMock).not.toHaveBeenCalled();
    expect(db.executed[0]?.[0]).toBe('Refactor auth module');
  });

  it('keeps the truncated title and never calls the provider when the Free windows are spent', async () => {
    beginFreeTrialRequestMock.mockResolvedValue({
      ok: false,
      code: 'budget_reached',
      resetAt: '2026-09-27T15:00:00.000Z',
    });
    const db = fakeDb();

    scheduleConversationTitleGeneration(scheduleInput(db));
    await new Promise((resolve) => setImmediate(resolve));

    expect(drainToLlmResponseMock).not.toHaveBeenCalled();
    expect(settleFreeTrialRequestMock).not.toHaveBeenCalled();
    expect(db.executed).toHaveLength(0);
  });

  it('releases the Free reservation at no charge when the provider call fails', async () => {
    beginFreeTrialRequestMock.mockResolvedValue({ ok: true, reservation: FREE_RESERVATION });
    drainToLlmResponseMock.mockRejectedValueOnce(new Error('upstream anthropic'));
    const db = fakeDb();

    scheduleConversationTitleGeneration(scheduleInput(db));
    await new Promise((resolve) => setImmediate(resolve));

    expect(settleFreeTrialRequestMock).toHaveBeenCalledTimes(1);
    // The call is charged nothing; its admission estimate is booked as absorbed cost
    // because the provider had started and reported no usage.
    expect(settleFreeTrialRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        reservation: FREE_RESERVATION,
        outcome: 'failed',
        cost: { tokenMicrousd: 0, toolMicrousd: 0, absorbedMicrousd: expect.any(Number) },
      }),
    );
    expect(db.executed).toHaveLength(0);
  });
});

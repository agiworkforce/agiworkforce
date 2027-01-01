import { SELECTED_ROUTE } from './fixtures/model-mocks';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@agiworkforce/routing');

type LoggerModule = typeof import('@/lib/logger');
type HostingModule = typeof import('@/lib/server/hosting');
type ProviderAdapterServiceModule = typeof import('@/lib/services/provider-adapter-service');
type CogsLedgerServiceModule = typeof import('@/lib/services/cogs-ledger-service');
type KeyValueModule = typeof import('@/lib/server/key-value');
vi.mock('@/lib/server/managed-cloud-routing/policy-source', async () => {
  const { supportPolicySource } = await import('./fixtures/model-mocks');
  return { productionPolicySource: supportPolicySource };
});

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/hosting', async (importOriginal) => ({
  ...(await importOriginal<HostingModule>()),
  deployEnvironment: vi.fn(() => undefined),
  deployRegion: vi.fn(() => undefined),
  releaseSha: () => 'release-sha',
}));

vi.mock('@agiworkforce/routing', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return { ...actual, resolveAutoRoute: () => SELECTED_ROUTE };
});

const streamedRequests: unknown[] = [];
const drainToLlmResponseMock = vi.fn();
vi.mock('@/app/api/llm/v1/chat/completions/lib/adapter-response', () => ({
  partialCallOf: () => undefined,
  drainToLlmResponse: (...args: unknown[]) => drainToLlmResponseMock(...args),
}));

vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<ProviderAdapterServiceModule>()),
  listAvailableManagedProviderIds: vi.fn(() => new Set<string>()),
  buildServerProviderAdapter: () => ({
    stream: (request: unknown) => {
      streamedRequests.push(request);
      return (async function* () {})();
    },
  }),
  buildProtocolRouteAdapter: vi.fn(),
  toGenericUpstreamError: (provider: string) => new Error(`upstream ${provider}`),
}));

const recordSettledProviderCostMock = vi.fn(async (..._args: unknown[]) => {});
const recordCacheHitCostEventMock = vi.fn(async (..._args: unknown[]) => {});
vi.mock('@/lib/services/cogs-ledger-service', async (importOriginal) => ({
  ...(await importOriginal<CogsLedgerServiceModule>()),
  recordSettledProviderCost: (...args: unknown[]) => recordSettledProviderCostMock(...args),
  recordCacheHitCostEvent: (...args: unknown[]) => recordCacheHitCostEventMock(...args),
}));

const store = new Map<string, unknown>();
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: () => ({
    get: async (key: string) => store.get(key) ?? null,
    set: async (key: string, value: unknown) => {
      store.set(key, value);
    },
  }),
}));

import { callSupportModel } from '../answer/model-route';
import { MAX_TURN_ANSWER_CHARS } from '../turn/schema';

const originalEnabled = process.env['SUPPORT_AGENT_ENABLED'];

beforeEach(() => {
  vi.clearAllMocks();
  store.clear();
  streamedRequests.length = 0;
  process.env['SUPPORT_AGENT_ENABLED'] = 'true';
  drainToLlmResponseMock.mockResolvedValue({
    model: SELECTED_ROUTE.modelKey,
    content: 'Here is how to reset your password.',
    promptTokens: 120,
    completionTokens: 40,
    totalTokens: 160,
  });
});

afterEach(() => {
  delete process.env['AGI_SEMANTIC_RESPONSE_CACHE_ENABLED'];
  if (originalEnabled === undefined) delete process.env['SUPPORT_AGENT_ENABLED'];
  else process.env['SUPPORT_AGENT_ENABLED'] = originalEnabled;
});

const ASK = {
  userMessage: 'how do I reset my password',
  personal: false,
  promptId: 'support.turn',
  maxOutputTokens: 1000,
  admitModelCall: async () => true,
  userId: 'user_42',
  surface: 'app',
} as const;

describe('support answers and the semantic cache', () => {
  it('stamps the prompt manifest version on the cost row for the answer', async () => {
    await callSupportModel({ ...ASK });
    expect(recordSettledProviderCostMock).toHaveBeenCalledWith(
      expect.objectContaining({ promptIds: ['support.turn@1'] }),
    );
  });

  it('serves an identical repeat from cache and never calls the provider again', async () => {
    const first = await callSupportModel({ ...ASK });
    expect(first.status).toBe('ok');
    expect(drainToLlmResponseMock).toHaveBeenCalledTimes(1);

    const repeat = await callSupportModel({ ...ASK, userMessage: '  how do I reset my password ' });
    expect(repeat).toEqual(first);
    expect(drainToLlmResponseMock).toHaveBeenCalledTimes(1);
    expect(recordSettledProviderCostMock).toHaveBeenCalledTimes(1);
  });

  it('accounts for the hit rather than leaving the saving as an absent row', async () => {
    await callSupportModel({ ...ASK });
    await callSupportModel({ ...ASK });
    expect(recordCacheHitCostEventMock).toHaveBeenCalledTimes(1);
    expect(recordCacheHitCostEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        mechanism: 'agi_semantic_response_cache',
        promptIds: ['support.turn@1'],
        sourceRef: expect.stringContaining('support-cache:'),
      }),
    );
  });

  it('never serves one account an answer produced for another', async () => {
    await callSupportModel({ ...ASK });
    await callSupportModel({ ...ASK, userId: 'user_43' });
    expect(drainToLlmResponseMock).toHaveBeenCalledTimes(2);
  });

  it('never stores or serves an answer built from account context or tool output', async () => {
    const personal = {
      ...ASK,
      personal: true,
      userMessage: 'ACCOUNT CHECKS: plan_tier: pro\nCUSTOMER: why was I charged',
    } as const;
    await callSupportModel(personal);
    await callSupportModel(personal);
    await callSupportModel({ ...personal, userId: 'user_43' });
    await callSupportModel({ ...personal, userId: null });

    expect(drainToLlmResponseMock).toHaveBeenCalledTimes(4);
    expect(store.size).toBe(0);
    expect(recordCacheHitCostEventMock).not.toHaveBeenCalled();
  });

  it('never serves a signed-out asker a personal answer stored under the shared bucket', async () => {
    await callSupportModel({ ...ASK, userId: null, personal: true });
    await callSupportModel({ ...ASK, userId: null, personal: false });
    expect(drainToLlmResponseMock).toHaveBeenCalledTimes(2);
  });

  it('runs a support turn on its own prompt with a larger bounded budget', async () => {
    await callSupportModel({
      ...ASK,
      personal: true,
      promptId: 'support.turn',
      maxOutputTokens: 700,
    });
    const request = streamedRequests[0] as { maxOutputTokens?: number };
    expect(request.maxOutputTokens).toBe(700);
    expect(recordSettledProviderCostMock).toHaveBeenCalledWith(
      expect.objectContaining({ promptIds: ['support.turn@1'] }),
    );
  });

  it('goes back to the provider when the deployment disables the cache', async () => {
    process.env['AGI_SEMANTIC_RESPONSE_CACHE_ENABLED'] = 'off';
    await callSupportModel({ ...ASK });
    await callSupportModel({ ...ASK });
    expect(drainToLlmResponseMock).toHaveBeenCalledTimes(2);
    expect(recordCacheHitCostEventMock).not.toHaveBeenCalled();
  });

  it('spends no model-call budget on a repeat served from cache', async () => {
    const admitModelCall = vi.fn(async () => true);

    await callSupportModel({ ...ASK, admitModelCall });
    await callSupportModel({ ...ASK, admitModelCall });

    expect(drainToLlmResponseMock).toHaveBeenCalledTimes(1);
    expect(admitModelCall).toHaveBeenCalledTimes(1);
  });

  it('caches nothing when the model call is refused at the ceiling', async () => {
    const refused = await callSupportModel({ ...ASK, admitModelCall: async () => false });
    expect(refused).toEqual({
      status: 'unavailable',
      reason: 'limit_reached',
      route: { provider: SELECTED_ROUTE.provider, modelKey: SELECTED_ROUTE.modelKey },
    });
    expect(drainToLlmResponseMock).not.toHaveBeenCalled();
    expect(store.size).toBe(0);

    const admitted = await callSupportModel({ ...ASK });
    expect(admitted.status).toBe('ok');
    expect(drainToLlmResponseMock).toHaveBeenCalledTimes(1);
  });

  it('sends a bounded output budget sized for one short JSON answer', async () => {
    await callSupportModel({ ...ASK });

    expect(streamedRequests).toHaveLength(1);
    const request = streamedRequests[0] as { maxOutputTokens?: number; temperature?: number };
    expect(request.maxOutputTokens).toBeGreaterThanOrEqual(MAX_TURN_ANSWER_CHARS / 4);
    expect(request.maxOutputTokens).toBeLessThanOrEqual(1000);
    expect(request.temperature).toBe(0);
  });
});

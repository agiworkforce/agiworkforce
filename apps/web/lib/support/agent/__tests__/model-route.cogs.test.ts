import { SELECTED_ROUTE } from './fixtures/model-mocks';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@agiworkforce/routing');

type LoggerModule = typeof import('@/lib/logger');
type ProviderAdapterServiceModule = typeof import('@/lib/services/provider-adapter-service');
type CogsLedgerServiceModule = typeof import('@/lib/services/cogs-ledger-service');
vi.mock('@/lib/server/managed-cloud-routing/policy-source', async () => {
  const { supportPolicySource } = await import('./fixtures/model-mocks');
  return { productionPolicySource: supportPolicySource };
});

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

const resolveAutoRouteMock = vi.fn(() => SELECTED_ROUTE);
vi.mock('@agiworkforce/routing', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return { ...actual, resolveAutoRoute: () => resolveAutoRouteMock() };
});

const drainToLlmResponseMock = vi.fn();
vi.mock('@/app/api/llm/v1/chat/completions/lib/adapter-response', () => ({
  partialCallOf: () => undefined,
  drainToLlmResponse: (...args: unknown[]) => drainToLlmResponseMock(...args),
}));

vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<ProviderAdapterServiceModule>()),
  listAvailableManagedProviderIds: vi.fn(() => new Set<string>()),
  buildServerProviderAdapter: () => ({ stream: () => (async function* () {})() }),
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

import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';
import { callSupportModel } from '../answer/model-route';

const originalEnabled = process.env['SUPPORT_AGENT_ENABLED'];

beforeEach(() => {
  vi.clearAllMocks();
  process.env['SUPPORT_AGENT_ENABLED'] = 'true';
  resolveAutoRouteMock.mockReturnValue(SELECTED_ROUTE);
  drainToLlmResponseMock.mockResolvedValue({
    model: SELECTED_ROUTE.modelKey,
    content: 'Here is how to reset your password.',
    promptTokens: 120,
    completionTokens: 40,
    totalTokens: 160,
  });
});

afterEach(() => {
  if (originalEnabled === undefined) delete process.env['SUPPORT_AGENT_ENABLED'];
  else process.env['SUPPORT_AGENT_ENABLED'] = originalEnabled;
});

describe('support agent COGS recording', () => {
  it('records a zero-charge COGS event for a signed-in caller', async () => {
    const result = await callSupportModel({
      userMessage: 'how do I reset my password',
      personal: false,
      promptId: 'support.turn',
      maxOutputTokens: 1000,
      admitModelCall: async () => true,
      userId: 'user_42',
      surface: 'app',
    });

    expect(result.status).toBe('ok');
    expect(recordSettledProviderCostMock).toHaveBeenCalledTimes(1);
    expect(recordSettledProviderCostMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user_42',
        provider: SELECTED_ROUTE.provider,
        model: SELECTED_ROUTE.modelKey,
        customerCanonicalMicrousd: 0,
        surface: 'app',
        taskOutcome: 'delivered',
        sourceRef: expect.stringContaining('support:'),
      }),
    );
    const [event] = recordSettledProviderCostMock.mock.calls[0] as [
      { providerEstimatedCostMicrousd: number },
    ];
    const exactMicrousd = LLMCostCalculator.calculateCostMicrousd(
      SELECTED_ROUTE.provider,
      SELECTED_ROUTE.modelKey,
      { promptTokens: 120, completionTokens: 40, totalTokens: 160 },
      undefined,
      SELECTED_ROUTE.routeId,
    );
    expect(exactMicrousd).toBeGreaterThan(0);
    expect(exactMicrousd).toBeLessThan(10_000);
    expect(event.providerEstimatedCostMicrousd).toBe(exactMicrousd);
  });

  it('records a zero-charge COGS event for an anonymous caller', async () => {
    await callSupportModel({
      userMessage: 'what plans do you offer',
      personal: false,
      promptId: 'support.turn',
      maxOutputTokens: 1000,
      admitModelCall: async () => true,
      userId: null,
      surface: 'marketing',
    });

    expect(recordSettledProviderCostMock).toHaveBeenCalledTimes(1);
    expect(recordSettledProviderCostMock).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'anonymous', surface: 'marketing' }),
    );
  });

  it('still records the spend when the provider returns an empty response', async () => {
    drainToLlmResponseMock.mockResolvedValue({
      model: SELECTED_ROUTE.modelKey,
      content: '   ',
      promptTokens: 80,
      completionTokens: 0,
      totalTokens: 80,
    });

    const result = await callSupportModel({
      userMessage: 'hello',
      personal: false,
      promptId: 'support.turn',
      maxOutputTokens: 1000,
      admitModelCall: async () => true,
      userId: 'user_1',
      surface: 'app',
    });

    expect(result.status).toBe('unavailable');
    expect(recordSettledProviderCostMock).toHaveBeenCalledTimes(1);
  });

  it('records nothing when the provider call throws', async () => {
    drainToLlmResponseMock.mockRejectedValue(new Error('upstream boom'));

    const result = await callSupportModel({
      userMessage: 'hello',
      personal: false,
      promptId: 'support.turn',
      maxOutputTokens: 1000,
      admitModelCall: async () => true,
      userId: 'user_1',
      surface: 'app',
    });

    expect(result.status).toBe('unavailable');
    expect(recordSettledProviderCostMock).not.toHaveBeenCalled();
  });
});

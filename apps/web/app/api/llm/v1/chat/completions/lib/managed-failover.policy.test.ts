import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { listCanonicalModels } from '@agiworkforce/types';
type ScanModule0 = typeof import('./request-processor');

/**
 * The OpenRouter route-retry dispatched outside the plan and outside admission:
 * a model allow carried it through an OpenRouter block, and it checked no legal
 * exclusion, pin or cost guard (policy verification W2). It is gone; whatever
 * the workspace policy, a failure rotates onto the plan or ends the turn.
 */

const ANTHROPIC_FAILOVER_MODEL = listCanonicalModels().find(
  (model) => model.provider === 'anthropic' && !!model.openRouterSlug,
)?.id;
if (!ANTHROPIC_FAILOVER_MODEL) {
  throw new Error('Canonical Anthropic OpenRouter failover fixture is missing');
}

// These fixtures rotate synthetic candidates the registry cannot name. The hop
// admission rules are covered on registry routes by
// managed-failover.readmission.test.ts and on a real turn by
// failover-policy-plumbing.test.ts.
type RoutingRequestModule = typeof import('@/lib/server/managed-cloud-routing/routing-request');

vi.mock('@/lib/server/managed-cloud-routing/routing-request', async (importOriginal) => ({
  ...(await importOriginal<RoutingRequestModule>()),
  explainManagedHopAdmission: () => [],
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

const mockCanAccessModel = vi.fn();
vi.mock('@/lib/model-tiers', async (importOriginal) => ({
  ...(await importOriginal<ModelTiersModule>()),
  canAccessModel: (...args: unknown[]) => mockCanAccessModel(...args),
}));

const mockResolveProviderFromModel = vi.fn();
vi.mock('@/lib/services/provider-adapter-service', () => ({
  serverProviderHasEndpointOverride: () => false,
  resolveProviderFromModel: (...args: unknown[]) => mockResolveProviderFromModel(...args),
  listAvailableManagedProviderIds: () => new Set<string>(),
}));

vi.mock('./request-processor', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  resolveRequestEffort: vi.fn(() => undefined),
  buildThinkingConfig: vi.fn(() => undefined),
}));

import { createFailoverPlan } from './managed-failover';
import type { ProcessedRequest } from './request-processor';
import type { ModelAccessPolicy } from '@/lib/services/model-policy-evaluator';
type ModelTiersModule = typeof import('@/lib/model-tiers');

function httpError(status: number, message = `upstream ${status}`): Error {
  return Object.assign(new Error(message), { status });
}

function policy(overrides: Partial<ModelAccessPolicy> = {}): ModelAccessPolicy {
  return {
    allowedProviders: [],
    blockedProviders: [],
    allowedModels: [],
    blockedModels: [],
    ...overrides,
  };
}

function anthropicRequest(overrides: Partial<ProcessedRequest> = {}): ProcessedRequest {
  return {
    requestId: 'req-policy-1',
    managedUsage: {
      db: {},
      userId: 'user-1',
      idempotencyKey: 'req-policy-1',
      requestHash: 'hash',
      leaseToken: 'lease-1',
      estimatedCostCents: 5,
    } as ProcessedRequest['managedUsage'],
    chatRequest: {
      model: ANTHROPIC_FAILOVER_MODEL,
      messages: [{ role: 'user', content: 'hi' }],
    } as unknown as ProcessedRequest['chatRequest'],
    conversationId: undefined,
    requestedModel: 'auto',
    provider: 'anthropic',
    estimatedCostCents: 5,
    estimatedPromptTokens: 10,
    maxTokens: 100,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: 'auto',
    fallbackModels: ['candidate-a', 'candidate-b'],
    subscriptionTier: 'premium',
    resolvedTaskType: 'simple_chat',
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat' as ProcessedRequest['quotaFeature'],
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: { isIndic: false } as ProcessedRequest['indicResult'],
    llmRequest: {
      model: ANTHROPIC_FAILOVER_MODEL,
      messages: [{ role: 'user', content: 'hi' }],
      max_tokens: 100,
    } as unknown as ProcessedRequest['llmRequest'],
    ...overrides,
  } as ProcessedRequest;
}

function makePlan(processed: ProcessedRequest, modelPolicy?: ModelAccessPolicy | null) {
  const controller = new AbortController();
  return createFailoverPlan(processed, {
    signal: controller.signal,
    isProviderDispatchable: () => true,
    modelPolicy: modelPolicy ?? null,
  });
}

const savedKey = process.env['OPENROUTER_API_KEY'];

beforeEach(() => {
  vi.clearAllMocks();
  process.env['OPENROUTER_API_KEY'] = 'sk-or-test';
  mockCanAccessModel.mockReturnValue(true);
  mockResolveProviderFromModel.mockImplementation((model: string) =>
    model === 'candidate-a' ? 'openai' : 'google',
  );
});

afterEach(() => {
  if (savedKey === undefined) delete process.env['OPENROUTER_API_KEY'];
  else process.env['OPENROUTER_API_KEY'] = savedKey;
});

describe('no OpenRouter route-retry under any workspace model policy', () => {
  it.each([
    ['allows only Anthropic', policy({ allowedProviders: ['anthropic'] })],
    ['blocks the catalog-spelled aggregator', policy({ blockedProviders: ['open_router'] })],
    ['permits the aggregator', policy({ allowedProviders: ['anthropic', 'open_router'] })],
    [
      'allows the model by name but blocks the aggregator',
      policy({ blockedProviders: ['open_router'], allowedModels: [ANTHROPIC_FAILOVER_MODEL] }),
    ],
    ['is ungoverned', null],
  ])('rotates onto the plan when the workspace %s', (_, modelPolicy) => {
    const attempt = makePlan(anthropicRequest(), modelPolicy).next(httpError(503));

    expect(attempt?.provider).not.toBe('openrouter');
    expect(attempt?.model).toBe('candidate-a');
    expect(attempt?.processed.fallbackReason).toBe('managed_failover');
  });

  it('walks the whole plan rather than spending a hop outside it', () => {
    const plan = makePlan(anthropicRequest(), policy({ blockedProviders: ['open_router'] }));

    expect(plan.next(httpError(503))?.model).toBe('candidate-a');
    expect(plan.next(httpError(503))?.model).toBe('candidate-b');
  });

  it('fails the request when the plan is empty', () => {
    const plan = makePlan(
      anthropicRequest({ fallbackModels: [] }),
      policy({ allowedProviders: ['anthropic', 'open_router'] }),
    );

    expect(plan.next(httpError(503))).toBeNull();
  });

  it('answers a credential failure from the plan too, not from OpenRouter', () => {
    const plan = makePlan(anthropicRequest(), policy({ blockedProviders: ['open_router'] }));

    expect(plan.next(httpError(401, 'authentication error'))?.provider).not.toBe('openrouter');
  });
});

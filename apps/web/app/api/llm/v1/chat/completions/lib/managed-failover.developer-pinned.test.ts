import { beforeEach, describe, expect, it, vi } from 'vitest';
import { modelRegistry } from '@agiworkforce/model-registry';
import { resolveAutoRoute } from '@agiworkforce/routing';
import { getModelMetadataById } from '@agiworkforce/types';
type ScanModule0 = typeof import('./request-processor');
type LoggerModule = typeof import('@/lib/logger');
type ModelTiersModule = typeof import('@/lib/model-tiers');

/**
 * The developer-pinned OpenRouter routes give a model served only by its
 * developer a second admitted route (ROUTING-SINGLE-MANAGED-ROUTE-NO-FAILOVER-01),
 * and the failover rules E2E-35 and E2E-55 set for it:
 * - an exhausted account on the first route moves a named pick to that route;
 * - our own first-token deadline expiring is not a provider failure and never
 *   re-runs the request on another route;
 * - a gateway's 402 is our account running low: it rotates to another admitted
 *   route, raises an operations alert, and the copy does not blame the provider.
 */

const loggerMocks = vi.hoisted(() => ({
  info: vi.fn(),
  error: vi.fn(),
  warn: vi.fn(),
  debug: vi.fn(),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: loggerMocks,
}));
vi.mock('@/lib/model-tiers', async (importOriginal) => ({
  ...(await importOriginal<ModelTiersModule>()),
  canAccessModel: () => true,
}));
vi.mock('./request-processor', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  resolveRequestEffort: vi.fn(() => undefined),
  buildThinkingConfig: vi.fn(() => undefined),
}));

import {
  createFailoverPlan,
  isFreePostToolSameRouteRetryEligible,
  MANAGED_ACCOUNT_UNFUNDED_ALERT,
} from './managed-failover';
import { ProviderFirstTokenDeadlineError } from './provider-deadlines';
import { upstreamFailureCopy } from './upstream-error-copy';
import type { FailoverRoute } from './failover-plan';
import type { ProcessedRequest } from './request-processor';
import type { ManagedCloudPolicySnapshot } from '@/lib/server/managed-cloud-routing/admission';

type Route = (typeof modelRegistry.routes)[keyof typeof modelRegistry.routes] & {
  routeId: string;
  upstreamPin?: { endpoints?: readonly string[] };
};

const routes: Route[] = Object.entries(modelRegistry.routes).map(([routeId, route]) => ({
  routeId,
  ...route,
}));

/** A GPT model whose managed routes are its developer's API and the developer-pinned gateway route. */
function developerPinnedPair(developer: string): { direct: Route; pinned: Route } {
  for (const direct of routes) {
    if (direct.provider !== developer || !direct.isDefault) continue;
    if (getModelMetadataById(direct.modelKey)?.provider !== developer) continue;
    const pinned = routes.find(
      (route) =>
        route.modelKey === direct.modelKey &&
        route.provider === 'open_router' &&
        route.trustModes.includes('managed_cloud') &&
        route.upstreamPin?.endpoints?.length === 1 &&
        route.upstreamPin.endpoints[0] === developer,
    );
    if (pinned) return { direct, pinned };
  }
  throw new Error(`The registry must hold a developer-pinned OpenRouter route for ${developer}`);
}

const { direct: DIRECT, pinned: PINNED } = developerPinnedPair('openai');

const OPEN_POLICY: ManagedCloudPolicySnapshot = {
  noTrainingOnly: false,
  zeroDataRetentionOnly: false,
  organizationPolicy: null,
  residencyRegion: null,
  usOnly: false,
};

function planned(route: Route): FailoverRoute {
  return {
    modelKey: route.modelKey,
    provider: route.provider,
    routeId: route.routeId,
    harnessId: route.harnessId,
  };
}

function namedPick(first: Route, fallback: Route): ProcessedRequest {
  return {
    requestId: 'req-developer-pinned',
    chatRequest: {
      model: first.modelKey,
      messages: [{ role: 'user', content: 'hi' }],
    } as unknown as ProcessedRequest['chatRequest'],
    requestedModel: first.modelKey,
    originalModel: first.modelKey,
    provider: first.provider,
    servingHarnessId: first.harnessId,
    estimatedCostCents: 1,
    estimatedPromptTokens: 10,
    maxTokens: 100,
    usedFallback: false,
    fallbackReason: undefined,
    fallbackRoutes: [planned(fallback)],
    fallbackModels: [fallback.modelKey],
    subscriptionTier: 'max',
    resolvedTaskType: 'simple_chat',
    routingPolicy: OPEN_POLICY,
    switchedOff: { modelKeys: [], providers: [], routeIds: [] },
    llmRequest: {
      model: first.modelKey,
      messages: [{ role: 'user', content: 'hi' }],
      max_tokens: 100,
    } as unknown as ProcessedRequest['llmRequest'],
  } as unknown as ProcessedRequest;
}

function next(processed: ProcessedRequest, error: Error) {
  return createFailoverPlan(processed, {
    signal: new AbortController().signal,
    isProviderDispatchable: () => true,
  }).next(error);
}

const outOfFunds = () => Object.assign(new Error('insufficient_quota'), { status: 402 });
const gatewayAccountLow = () =>
  Object.assign(
    new Error(
      'This request requires more credits, or fewer max_tokens. You requested up to 73728 tokens, but can only afford 16404.',
    ),
    { status: 402 },
  );

beforeEach(() => {
  loggerMocks.error.mockClear();
});

describe('a developer-pinned gateway route', () => {
  it('is in the plan the resolver hands a named pick of the model', () => {
    const decision = resolveAutoRoute({
      selection: DIRECT.modelKey,
      taskType: 'general',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
      region: 'us',
    });
    expect(decision.status).toBe('selected');
    if (decision.status !== 'selected') return;
    expect(decision.routeId).toBe(DIRECT.routeId);
    expect(decision.fallbacks.map((route) => route.routeId)).toContain(PINNED.routeId);
  });
});

describe('E2E-35: a named GPT model whose first route is out of funds', () => {
  it('rotates to its developer-pinned OpenRouter route', () => {
    expect(next(namedPick(DIRECT, PINNED), outOfFunds())).toMatchObject({
      model: DIRECT.modelKey,
      provider: PINNED.provider,
    });
  });
});

describe('E2E-55: a gateway hop asks for what the turn reserved', () => {
  it('keeps the reserved output budget as max_tokens, never the model maximum', () => {
    const turn = namedPick(DIRECT, PINNED);
    const attempt = next(turn, outOfFunds());

    expect(attempt?.provider).toBe(PINNED.provider);
    expect(attempt?.processed.llmRequest.max_tokens).toBe(turn.maxTokens);
  });
});

describe('E2E-55: our own first-token deadline', () => {
  it('ends the turn with the timeout instead of re-running it on another route', () => {
    const expired = new ProviderFirstTokenDeadlineError(105_000, DIRECT.modelKey);

    expect(next(namedPick(DIRECT, PINNED), expired)).toBeNull();
    expect(upstreamFailureCopy(expired, DIRECT.provider).code).toBe('provider_timeout');
  });

  it('is never retried on the same route either', () => {
    const expired = new ProviderFirstTokenDeadlineError(105_000, DIRECT.modelKey);

    expect(isFreePostToolSameRouteRetryEligible(expired)).toBe(false);
  });

  it('still rotates a timeout the provider itself raised', () => {
    const providerTimeout = Object.assign(new Error('upstream request timeout'), { status: 504 });

    expect(next(namedPick(DIRECT, PINNED), providerTimeout)).toMatchObject({
      provider: PINNED.provider,
    });
  });
});

describe('E2E-55: a gateway that cannot afford the request', () => {
  it('is our account running low: it rotates to another admitted route and raises an alert', () => {
    const attempt = next(namedPick(PINNED, DIRECT), gatewayAccountLow());

    expect(attempt).toMatchObject({ model: DIRECT.modelKey, provider: DIRECT.provider });
    expect(loggerMocks.error).toHaveBeenCalledWith(
      expect.objectContaining({
        operationsAlert: MANAGED_ACCOUNT_UNFUNDED_ALERT,
        provider: PINNED.provider,
        viaGateway: true,
      }),
      expect.any(String),
    );
  });

  it('tells the person the problem is on our side, without naming the gateway', () => {
    const copy = upstreamFailureCopy(gatewayAccountLow(), 'openrouter');

    expect(copy.code).toBe('provider_billing_exhausted');
    expect(copy.message).toContain('on our side');
    expect(copy.message).not.toMatch(/openrouter/iu);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { modelRegistry } from '@agiworkforce/model-registry';
import { routeCostsAboveCreditPrice } from '@agiworkforce/routing';
import { NON_US_VENDOR_TRANSPORTS } from '@agiworkforce/compliance';
import { getModelMetadataById } from '@agiworkforce/types';
type ScanModule0 = typeof import('./request-processor');
type LoggerModule = typeof import('@/lib/logger');
type ModelTiersModule = typeof import('@/lib/model-tiers');

/**
 * Phase 1b and W8: every failover hop is admitted again against the turn's own
 * policy snapshot, the OpenRouter route-retry no longer leaves the plan, a
 * pinned route never leaves, and an exhausted provider account moves an
 * unpinned turn to another route of the same model, a named pick included.
 */

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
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

import { ADAPTER_PROVIDERS } from './adapter-providers';
import { createFailoverPlan } from './managed-failover';
import type { FailoverRoute } from './failover-plan';
import { dispatchProviderForSelectedRoute } from '@/lib/services/aggregator-routing';
import type { ProcessedRequest } from './request-processor';
import type { ManagedCloudPolicySnapshot } from '@/lib/server/managed-cloud-routing/admission';
import type { ModelAccessPolicy } from '@/lib/services/model-policy-evaluator';

type Route = (typeof modelRegistry.routes)[keyof typeof modelRegistry.routes] & {
  routeId: string;
};

const ROUTED_VENDORS: ReadonlySet<string> = new Set(['minimax', 'qwen', 'zhipu']);
const EXCLUDED_HOSTS: ReadonlySet<string> = new Set(NON_US_VENDOR_TRANSPORTS);
const allRoutes: Route[] = Object.entries(modelRegistry.routes).map(([routeId, route]) => ({
  routeId,
  ...route,
}));
const managedRoutes = allRoutes.filter(
  (route) =>
    route.trustModes.includes('managed_cloud') &&
    route.selectable &&
    route.availability === 'live' &&
    route.commercialStatus !== 'blocked' &&
    route.commercialStatus !== 'experimental_only',
);

function required<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`The registry must hold ${what}`);
  return value;
}

/**
 * A managed gateway route is admitted only when it is held to named endpoints
 * (phase 1g), so the gateway routes these fixtures rotate onto are pinned ones.
 */
function isPinnedGatewayRoute(route: Route): boolean {
  return (
    (route.provider === 'vercel_gateway' || route.provider === 'open_router') &&
    ((route as { upstreamPin?: { endpoints?: readonly string[] } }).upstreamPin?.endpoints
      ?.length ?? 0) > 0
  );
}

/** A model served directly by its developer and also through a pinned gateway route. */
const DIRECT = required(
  managedRoutes.find((route) => {
    const model = getModelMetadataById(route.modelKey);
    return (
      !!model?.openRouterSlug &&
      !ROUTED_VENDORS.has(model.provider) &&
      route.provider === model.provider &&
      !EXCLUDED_HOSTS.has(route.provider) &&
      managedRoutes.some(
        (other) => other.modelKey === route.modelKey && isPinnedGatewayRoute(other),
      )
    );
  }),
  'a model served directly and through a pinned gateway route',
);
const GATEWAY = required(
  managedRoutes.find((route) => route.modelKey === DIRECT.modelKey && isPinnedGatewayRoute(route)),
  'the gateway route of that model',
);
const OTHER_MODEL = required(
  managedRoutes.find(
    (route) =>
      route.modelKey !== DIRECT.modelKey &&
      isPinnedGatewayRoute(route) &&
      !routeCostsAboveCreditPrice(route.routeId),
  ),
  'a second model on an ordinary route',
);
const NOT_ZERO_RETENTION = required(
  managedRoutes.find(
    (route) =>
      route.modelKey !== DIRECT.modelKey &&
      route.dataRetention === 'unknown' &&
      !EXCLUDED_HOSTS.has(route.provider) &&
      !routeCostsAboveCreditPrice(route.routeId),
  ),
  'a route with no zero-retention answer',
);
const LEGALLY_EXCLUDED = required(
  managedRoutes.find(
    (route) => route.modelKey !== DIRECT.modelKey && EXCLUDED_HOSTS.has(route.provider),
  ),
  'a route on an excluded transport',
);
const ABOVE_CREDIT_PRICE = required(
  allRoutes.find(
    (route) =>
      route.trustModes.includes('managed_cloud') &&
      route.selectable &&
      route.availability === 'live' &&
      route.modelKey !== DIRECT.modelKey &&
      routeCostsAboveCreditPrice(route.routeId),
  ),
  'a route that costs more than the credits its turn is charged',
);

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

function turn(overrides: Partial<ProcessedRequest> = {}): ProcessedRequest {
  return {
    requestId: 'req-readmission',
    chatRequest: {
      model: DIRECT.modelKey,
      messages: [{ role: 'user', content: 'hi' }],
    } as unknown as ProcessedRequest['chatRequest'],
    requestedModel: 'auto',
    provider: DIRECT.provider,
    estimatedCostCents: 1,
    estimatedPromptTokens: 10,
    maxTokens: 100,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: 'auto',
    fallbackRoutes: [planned(GATEWAY)],
    fallbackModels: [GATEWAY.modelKey],
    subscriptionTier: 'max',
    resolvedTaskType: 'simple_chat',
    routingPolicy: OPEN_POLICY,
    switchedOff: { modelKeys: [], providers: [], routeIds: [] },
    llmRequest: {
      model: DIRECT.modelKey,
      messages: [{ role: 'user', content: 'hi' }],
      max_tokens: 100,
    } as unknown as ProcessedRequest['llmRequest'],
    ...overrides,
  } as ProcessedRequest;
}

function policy(overrides: Partial<ModelAccessPolicy>): ModelAccessPolicy {
  return {
    allowedProviders: [],
    blockedProviders: [],
    allowedModels: [],
    blockedModels: [],
    ...overrides,
  };
}

const outage = () => Object.assign(new Error('upstream 503'), { status: 503 });
const unfunded = () => new Error('Your credit balance is too low');

function next(processed: ProcessedRequest, error: Error, modelPolicy?: ModelAccessPolicy) {
  return createFailoverPlan(processed, {
    signal: new AbortController().signal,
    isProviderDispatchable: (candidate) => Boolean(ADAPTER_PROVIDERS[candidate]),
    ...(modelPolicy ? { modelPolicy } : {}),
  }).next(error);
}

const savedOpenRouterKey = process.env['OPENROUTER_API_KEY'];

beforeEach(() => {
  // The OpenRouter route-retry only ever fired with the key present.
  process.env['OPENROUTER_API_KEY'] = 'sk-or-test';
});

afterEach(() => {
  if (savedOpenRouterKey === undefined) delete process.env['OPENROUTER_API_KEY'];
  else process.env['OPENROUTER_API_KEY'] = savedOpenRouterKey;
});

describe('a failover hop is admitted again against the turn snapshot', () => {
  it('rotates onto a planned route the snapshot admits', () => {
    expect(next(turn(), outage())).toMatchObject({
      model: GATEWAY.modelKey,
      provider: dispatchProviderForSelectedRoute(GATEWAY),
    });
  });

  it('lets a transport block beat a model allow on every hop', () => {
    const governed = policy({
      allowedModels: [DIRECT.modelKey],
      blockedProviders: ['vercel_gateway', 'open_router'],
    });

    const attempt = next(
      turn({ routingPolicy: { ...OPEN_POLICY, organizationPolicy: governed } }),
      outage(),
      governed,
    );

    expect(attempt).toBeNull();
  });

  it('never leaves the plan for an OpenRouter route-retry', () => {
    const attempt = next(turn({ fallbackRoutes: [], fallbackModels: [] }), outage());

    expect(attempt).toBeNull();
  });

  it('holds zero data retention on every hop', () => {
    const plan = turn({ fallbackRoutes: [planned(NOT_ZERO_RETENTION)] });
    expect(next(plan, outage())?.model, 'the fixture route is admitted without ZDR').toBe(
      NOT_ZERO_RETENTION.modelKey,
    );

    expect(
      next({ ...plan, routingPolicy: { ...OPEN_POLICY, zeroDataRetentionOnly: true } }, outage()),
    ).toBeNull();
  });

  it('holds the legal exclusion on every hop', () => {
    expect(next(turn({ fallbackRoutes: [planned(LEGALLY_EXCLUDED)] }), outage())).toBeNull();
  });

  it('holds the cost guard on every hop', () => {
    expect(next(turn({ fallbackRoutes: [planned(ABOVE_CREDIT_PRICE)] }), outage())).toBeNull();
  });

  it('does not rotate a turn that carries no policy snapshot', () => {
    expect(next(turn({ routingPolicy: undefined }), outage())).toBeNull();
  });
});

describe('a pinned route never leaves', () => {
  it.each([
    ['an outage', outage],
    ['an exhausted account', unfunded],
  ])('answers %s with the failure rather than another route', (_, failure) => {
    const pinned = turn({
      requestedModel: DIRECT.modelKey,
      originalModel: DIRECT.modelKey,
      pinnedRouteId: DIRECT.routeId,
    });

    expect(next(pinned, failure())).toBeNull();
  });
});

describe('an exhausted provider account (E2E-35)', () => {
  it('moves a named pick to another route of the same model', () => {
    const named = turn({ requestedModel: DIRECT.modelKey, originalModel: DIRECT.modelKey });

    expect(next(named, unfunded())).toMatchObject({
      model: DIRECT.modelKey,
      provider: dispatchProviderForSelectedRoute(GATEWAY),
    });
  });

  it('moves Auto to the same model on another route before any other model', () => {
    const auto = turn({ fallbackRoutes: [planned(OTHER_MODEL), planned(GATEWAY)] });

    expect(next(auto, unfunded())).toMatchObject({
      model: DIRECT.modelKey,
      provider: dispatchProviderForSelectedRoute(GATEWAY),
    });
  });

  it('keeps a named pick on its model when no other route of it remains', () => {
    const named = turn({
      requestedModel: DIRECT.modelKey,
      originalModel: DIRECT.modelKey,
      fallbackRoutes: [planned(OTHER_MODEL)],
    });

    expect(next(named, unfunded())).toBeNull();
  });
});

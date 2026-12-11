import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { modelRegistry } from '@agiworkforce/model-registry';
import { resolveAutoRoute } from '@agiworkforce/routing';
import { getModelMetadataById } from '@agiworkforce/types';
type ScanModule0 = typeof import('./request-processor');
type LoggerModule = typeof import('@/lib/logger');
type ModelTiersModule = typeof import('@/lib/model-tiers');

/**
 * Settles the open question in docs/specs/ceo-dashboard/runtime-routing.md (first
 * slice, step 3): failover does not re-resolve, it walks the plan the turn's own
 * decision produced. An operator route therefore leads that plan, the compiled route
 * is its first same-model fallback, and an outage on the operator route rotates onto
 * the compiled route rather than retrying the override.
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
import { buildFailoverRoutes } from './failover-plan';
import { createFailoverPlan } from './managed-failover';
import type { ProcessedRequest } from './request-processor';
import { routeOverrideFlagKey } from '@/lib/feature-flags/route-override-key';
import { dispatchProviderForSelectedRoute } from '@/lib/services/aggregator-routing';
import type { ManagedCloudPolicySnapshot } from '@/lib/server/managed-cloud-routing/admission';
import { buildManagedCloudRoutingRequest } from '@/lib/server/managed-cloud-routing/routing-request';
import { switchableRoutes } from '@/lib/server/managed-cloud-routing/route-overrides';

const PLAN_TIER = 'max';
const TASK_TYPE = 'general' as const;

const OPEN_POLICY: ManagedCloudPolicySnapshot = {
  noTrainingOnly: false,
  zeroDataRetentionOnly: false,
  organizationPolicy: null,
  residencyRegion: null,
  usOnly: false,
};

function routingRequest(flagVariants: Record<string, string>, selection: string) {
  return buildManagedCloudRoutingRequest({
    selection,
    subscriptionTier: PLAN_TIER,
    taskType: TASK_TYPE,
    rollout: {
      region: null,
      requestId: 'conversation-operator-route',
      capabilitiesInUse: [],
      shadowRequestsToday: {},
      flagVariants,
      promptVariants: {},
    },
  });
}

/** A model whose compiled route and one other managed route both dispatch through an adapter. */
function findCase(): { modelKey: string; compiled: string; target: string; provider: string } {
  for (const modelKey of Object.keys(modelRegistry.models).sort()) {
    const routes = switchableRoutes(modelKey);
    if (routes.length < 2 || !getModelMetadataById(modelKey)) continue;
    const baseline = resolveAutoRoute(routingRequest({}, modelKey));
    if (baseline.status !== 'selected') continue;
    const target = routes.find(
      (route) =>
        route.routeId !== baseline.routeId &&
        route.provider !== baseline.provider &&
        Boolean(ADAPTER_PROVIDERS[dispatchProviderForSelectedRoute(route)]),
    );
    if (!target || !ADAPTER_PROVIDERS[dispatchProviderForSelectedRoute(baseline)]) continue;
    const overridden = resolveAutoRoute(
      routingRequest({ [routeOverrideFlagKey(modelKey)]: target.provider }, modelKey),
    );
    if (overridden.status !== 'selected' || overridden.routeId !== target.routeId) continue;
    return {
      modelKey,
      compiled: baseline.routeId,
      target: target.routeId,
      provider: target.provider,
    };
  }
  throw new Error('the compiled catalogue has no model with two dispatchable managed routes');
}

const savedOpenRouterKey = process.env['OPENROUTER_API_KEY'];

beforeEach(() => {
  process.env['OPENROUTER_API_KEY'] = 'sk-or-test';
});

afterEach(() => {
  if (savedOpenRouterKey === undefined) delete process.env['OPENROUTER_API_KEY'];
  else process.env['OPENROUTER_API_KEY'] = savedOpenRouterKey;
});

describe('managed failover under an operator route', () => {
  const chosen = findCase();
  const flagVariants = { [routeOverrideFlagKey(chosen.modelKey)]: chosen.provider };

  it('decodes the flag into the request only for a compiled managed route of the model', () => {
    expect(routingRequest(flagVariants, chosen.modelKey).operatorRouteOrder).toEqual({
      [chosen.modelKey]: chosen.target,
    });
    expect(routingRequest({}, chosen.modelKey).operatorRouteOrder).toBeUndefined();
    expect(
      routingRequest({ [routeOverrideFlagKey(chosen.modelKey)]: 'off' }, chosen.modelKey)
        .operatorRouteOrder,
    ).toBeUndefined();
    expect(
      routingRequest(
        { [routeOverrideFlagKey(chosen.modelKey)]: 'no-such-provider' },
        chosen.modelKey,
      ).operatorRouteOrder,
    ).toBeUndefined();
  });

  it('leads the plan with the operator route and keeps the compiled route next', () => {
    const decision = resolveAutoRoute(routingRequest(flagVariants, chosen.modelKey));
    if (decision.status !== 'selected') throw new Error('expected a selected route');

    expect(decision.routeId).toBe(chosen.target);
    expect(buildFailoverRoutes(decision.fallbacks)[0]).toMatchObject({
      modelKey: chosen.modelKey,
      routeId: chosen.compiled,
    });
  });

  it('rotates an outage on the operator route onto the compiled route', () => {
    const decision = resolveAutoRoute(routingRequest(flagVariants, chosen.modelKey));
    if (decision.status !== 'selected') throw new Error('expected a selected route');
    const fallbackRoutes = buildFailoverRoutes(decision.fallbacks);
    const compiledHop = fallbackRoutes[0];
    if (!compiledHop) throw new Error('expected a same-model fallback');

    const processed = {
      requestId: 'req-operator-route',
      chatRequest: {
        model: chosen.modelKey,
        messages: [{ role: 'user', content: 'hi' }],
      } as unknown as ProcessedRequest['chatRequest'],
      requestedModel: chosen.modelKey,
      provider: dispatchProviderForSelectedRoute(decision),
      estimatedCostCents: 1,
      estimatedPromptTokens: 10,
      maxTokens: 100,
      usedFallback: false,
      fallbackReason: undefined,
      originalModel: chosen.modelKey,
      fallbackRoutes,
      fallbackModels: fallbackRoutes.map((route) => route.modelKey),
      subscriptionTier: PLAN_TIER,
      resolvedTaskType: TASK_TYPE,
      routingPolicy: OPEN_POLICY,
      switchedOff: { modelKeys: [], providers: [], routeIds: [] },
      llmRequest: {
        model: chosen.modelKey,
        messages: [{ role: 'user', content: 'hi' }],
        max_tokens: 100,
      } as unknown as ProcessedRequest['llmRequest'],
    } as unknown as ProcessedRequest;

    const attempt = createFailoverPlan(processed, {
      signal: new AbortController().signal,
      isProviderDispatchable: (candidate) => Boolean(ADAPTER_PROVIDERS[candidate]),
    }).next(Object.assign(new Error('upstream 503'), { status: 503 }));

    expect(attempt).toMatchObject({
      model: chosen.modelKey,
      provider: dispatchProviderForSelectedRoute(compiledHop),
    });
  });
});

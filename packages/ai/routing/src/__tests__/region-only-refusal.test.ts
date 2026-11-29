import { describe, expect, it } from 'vitest';

import { modelRegistry } from '@agiworkforce/model-registry';

import { resolveAutoRoute, type AutoRoutingRequest } from '../auto';

const registry = modelRegistry as unknown as {
  routes: Record<
    string,
    {
      modelKey: string;
      provider: string;
      trustModes: string[];
      selectable: boolean;
      availability: string;
      commercialStatus: string;
    }
  >;
};

// A model with exactly one managed route, so excluding that route's transport
// leaves the region as the only reason it cannot be served.
const singleRoute = (() => {
  const byModel = new Map<string, { provider: string }[]>();
  for (const route of Object.values(registry.routes)) {
    if (
      !route.trustModes.includes('managed_cloud') ||
      !route.selectable ||
      route.availability !== 'live' ||
      route.commercialStatus === 'blocked' ||
      route.commercialStatus === 'experimental_only'
    ) {
      continue;
    }
    byModel.set(route.modelKey, [...(byModel.get(route.modelKey) ?? []), route]);
  }
  for (const [modelKey, routes] of byModel) {
    if (routes.length !== 1) continue;
    const request = {
      selection: modelKey,
      taskType: 'general',
      subscriptionTier: 'enterprise',
      trustMode: 'managed_cloud',
    } as AutoRoutingRequest;
    if (resolveAutoRoute(request).status === 'selected') {
      return { modelKey, provider: routes[0]!.provider };
    }
  }
  return null;
})();

describe('a model refused only because its transport is outside the data region', () => {
  it('is reported as not available in the region, not as a model the plan lacks', () => {
    expect(singleRoute).not.toBeNull();
    const decision = resolveAutoRoute({
      selection: singleRoute!.modelKey,
      taskType: 'general',
      subscriptionTier: 'enterprise',
      trustMode: 'managed_cloud',
      excludedRouteHosts: new Set([singleRoute!.provider]),
    } as AutoRoutingRequest);

    expect(decision.status).toBe('unavailable');
    if (decision.status === 'selected') return;
    expect(decision.code).toBe('model_not_available_in_region');
  });
});

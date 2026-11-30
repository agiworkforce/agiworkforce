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

// A served model and every transport it has a managed route on, so excluding
// those transports leaves the region as the only reason it cannot be served.
const singleRoute = (() => {
  const byModel = new Map<string, { provider: string }[]>();
  for (const route of Object.values(registry.routes)) {
    if (
      !route.trustModes.includes('managed_cloud') ||
      !route.selectable ||
      route.availability !== 'live' ||
      route.commercialStatus === 'blocked'
    ) {
      continue;
    }
    byModel.set(route.modelKey, [...(byModel.get(route.modelKey) ?? []), route]);
  }
  const ordered = [...byModel].sort((left, right) => left[1].length - right[1].length);
  for (const [modelKey, routes] of ordered) {
    const request = {
      selection: modelKey,
      taskType: 'general',
      subscriptionTier: 'enterprise',
      trustMode: 'managed_cloud',
    } as AutoRoutingRequest;
    if (resolveAutoRoute(request).status === 'selected') {
      return { modelKey, providers: routes.map((route) => route.provider) };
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
      excludedRouteHosts: new Set(singleRoute!.providers),
    } as AutoRoutingRequest);

    expect(decision.status).toBe('unavailable');
    if (decision.status === 'selected') return;
    expect(decision.code).toBe('model_not_available_in_region');
  });
});

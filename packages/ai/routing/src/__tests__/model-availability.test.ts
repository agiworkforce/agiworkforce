import { describe, expect, it } from 'vitest';

import { modelRegistry } from '@agiworkforce/model-registry';
import { canAccessModelForSubscriptionTier, getMinimumRequiredTier } from '@agiworkforce/types';

import { modelsPastDeprecationDate, resolveAutoRoute, type AutoRoutingRequest } from '../auto';
import { resolveModelAvailability } from '../model-availability';

const registry = modelRegistry as unknown as {
  models: Record<string, unknown>;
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

const PLAN_TIERS = ['free', 'basic', 'pro', 'max', 'enterprise'] as const;

function managedRequest(
  subscriptionTier: string,
  extra: Partial<AutoRoutingRequest> = {},
): Omit<AutoRoutingRequest, 'selection'> {
  return { taskType: 'general', subscriptionTier, trustMode: 'managed_cloud', ...extra };
}

function managedRoutes(modelKey: string) {
  return Object.values(registry.routes).filter(
    (route) =>
      route.modelKey === modelKey &&
      route.trustModes.includes('managed_cloud') &&
      route.selectable &&
      route.availability === 'live' &&
      route.commercialStatus !== 'blocked' &&
      route.commercialStatus !== 'experimental_only',
  );
}

function servedOnTopPlan(modelKey: string): boolean {
  const decision = resolveAutoRoute({
    selection: modelKey,
    ...managedRequest('enterprise'),
  } as AutoRoutingRequest);
  return decision.status === 'selected' && decision.modelKey === modelKey;
}

const servedModels = Object.keys(registry.models).filter(servedOnTopPlan);

describe('managed availability', () => {
  it('has served models in the catalog to check', () => {
    expect(servedModels.length).toBeGreaterThan(0);
  });

  it('is available exactly when the server would serve the pick on that plan', () => {
    for (const modelKey of servedModels) {
      for (const tier of PLAN_TIERS) {
        const decision = resolveAutoRoute({
          selection: modelKey,
          ...managedRequest(tier),
        } as AutoRoutingRequest);
        const served =
          decision.status === 'selected' &&
          decision.modelKey === modelKey &&
          canAccessModelForSubscriptionTier(modelKey, tier);
        const answer = resolveModelAvailability({
          modelKey,
          managedRequest: managedRequest(tier),
          byokProviderIds: null,
        });
        expect(answer.managed.available, `${modelKey} on ${tier}`).toBe(served);
      }
    }
  });

  it('offers an upgrade only to a plan that serves the model', () => {
    for (const modelKey of servedModels) {
      const answer = resolveModelAvailability({
        modelKey,
        managedRequest: managedRequest('free'),
        byokProviderIds: null,
      });
      if (answer.managed.reason !== 'plan') continue;
      const plan = answer.managed.minimumPlan;
      expect(plan, modelKey).toBe(getMinimumRequiredTier(modelKey));
      const atPlan = resolveModelAvailability({
        modelKey,
        managedRequest: managedRequest(plan!),
        byokProviderIds: null,
      });
      expect(atPlan.managed.available, `${modelKey} on ${plan}`).toBe(true);
    }
  });

  it('says region, not upgrade, for a model whose every route is outside the region', () => {
    const singleRoute = servedModels
      .map((modelKey) => ({ modelKey, routes: managedRoutes(modelKey) }))
      .find(({ modelKey, routes }) => routes.length === 1 && getMinimumRequiredTier(modelKey));
    expect(singleRoute).toBeDefined();
    const excluded = { excludedRouteHosts: new Set([singleRoute!.routes[0]!.provider]) };
    for (const tier of PLAN_TIERS) {
      const answer = resolveModelAvailability({
        modelKey: singleRoute!.modelKey,
        managedRequest: managedRequest(tier, excluded),
        byokProviderIds: null,
      });
      expect(answer.managed.reason, tier).toBe('region');
      expect(answer.managed.minimumPlan, tier).toBeNull();
    }
  });

  it('says retired for a model past its deprecation date', () => {
    const [retired] = [...modelsPastDeprecationDate()];
    expect(retired).toBeDefined();
    const answer = resolveModelAvailability({
      modelKey: retired!,
      managedRequest: managedRequest('enterprise'),
      byokProviderIds: null,
    });
    expect(answer.managed).toMatchObject({ available: false, reason: 'retired' });
  });

  it('says unknown for a model the registry does not know', () => {
    const answer = resolveModelAvailability({
      modelKey: 'not-a-model-anyone-ships',
      managedRequest: managedRequest('enterprise'),
      byokProviderIds: null,
    });
    expect(answer.managed.reason).toBe('unknown_model');
    expect(answer.byok.reason).toBe('unknown_model');
  });
});

describe('BYOK availability', () => {
  const byokModel = Object.keys(registry.models).find((modelKey) => {
    const decision = resolveAutoRoute({
      selection: modelKey,
      taskType: 'general',
      trustMode: 'byok',
    } as AutoRoutingRequest);
    return decision.status === 'selected' && decision.modelKey === modelKey;
  });

  it('asks for a key, naming the providers that would serve it', () => {
    expect(byokModel).toBeDefined();
    const answer = resolveModelAvailability({
      modelKey: byokModel!,
      managedRequest: managedRequest('free'),
      byokProviderIds: new Set(),
    });
    expect(answer.byok.reason).toBe('needs_key');
    expect(answer.byok.keyProviders.length).toBeGreaterThan(0);
  });

  it('is available with a key for one of those providers', () => {
    const asked = resolveModelAvailability({
      modelKey: byokModel!,
      managedRequest: managedRequest('free'),
      byokProviderIds: null,
    });
    const answer = resolveModelAvailability({
      modelKey: byokModel!,
      managedRequest: managedRequest('free'),
      byokProviderIds: new Set([asked.byok.keyProviders[0]!]),
    });
    expect(answer.byok).toMatchObject({ available: true, reason: 'available' });
  });
});

import { describe, expect, it } from 'vitest';

import { modelRegistry } from '@agiworkforce/model-registry';

import {
  resolveAutoRoute,
  routeCostsAboveCreditPrice,
  routePriceExceedsCreditPrice,
  type AutoRoutingRequest,
  type ManagedRouteCostGuardPolicy,
} from '../auto';

const registry = modelRegistry as unknown as {
  routes: Record<
    string,
    {
      modelKey: string;
      provider: string;
      selectable: boolean;
      availability: string;
      commercialStatus: string;
      trustModes: string[];
    }
  >;
  policies: { auto: { managedRouteCostGuard: ManagedRouteCostGuardPolicy } };
};

const GUARD: ManagedRouteCostGuardPolicy = {
  referenceInputTokens: 3_000,
  referenceOutputTokens: 700,
  cachedShareOfInput: 0.8,
  allowAboveCreditPriceRoutes: [],
};
const NOW_MS = Date.parse('2026-11-28T12:00:00Z');
const USD = { currency: 'USD', unit: 'per_million_tokens' };
const LIST = { ...USD, inputPerMillion: 1, outputPerMillion: 4, cacheReadPerMillion: 0.1 };

describe('routePriceExceedsCreditPrice (synthetic price sheets)', () => {
  it('admits a route priced exactly at list', () => {
    expect(
      routePriceExceedsCreditPrice({
        routePricing: { ...USD, inputPerMillion: 1, outputPerMillion: 4, cacheReadPerMillion: 0.1 },
        canonicalPricing: LIST,
        guard: GUARD,
        nowMs: NOW_MS,
      }),
    ).toBe(false);
  });

  it('admits a route below list', () => {
    expect(
      routePriceExceedsCreditPrice({
        routePricing: {
          ...USD,
          inputPerMillion: 0.7,
          outputPerMillion: 2.8,
          cacheReadPerMillion: 0.07,
        },
        canonicalPricing: LIST,
        guard: GUARD,
        nowMs: NOW_MS,
      }),
    ).toBe(false);
  });

  it('refuses a route at list input that bills cached input at the full rate', () => {
    // On list input alone this route looks the same as the direct one.
    const noCachePrice = { ...USD, inputPerMillion: 1, outputPerMillion: 4 };
    expect(
      routePriceExceedsCreditPrice({
        routePricing: noCachePrice,
        canonicalPricing: LIST,
        guard: { ...GUARD, cachedShareOfInput: 0 },
        nowMs: NOW_MS,
      }),
    ).toBe(false);
    expect(
      routePriceExceedsCreditPrice({
        routePricing: noCachePrice,
        canonicalPricing: LIST,
        guard: GUARD,
        nowMs: NOW_MS,
      }),
    ).toBe(true);
  });

  it('refuses a gateway charging twice the promotional list price', () => {
    expect(
      routePriceExceedsCreditPrice({
        routePricing: { ...USD, inputPerMillion: 2, outputPerMillion: 8, cacheReadPerMillion: 0.2 },
        canonicalPricing: LIST,
        guard: GUARD,
        nowMs: NOW_MS,
      }),
    ).toBe(true);
  });

  it('reads a route promotion that has ended at its post-promotion price', () => {
    const routePricing = {
      ...USD,
      inputPerMillion: 0.5,
      outputPerMillion: 2,
      cacheReadPerMillion: 0.05,
      promoExpiresAt: '2026-11-01T00:00:00Z',
      postPromoPrices: { input: 3, output: 12, cached_input: 0.3 },
    };
    expect(
      routePriceExceedsCreditPrice({
        routePricing,
        canonicalPricing: LIST,
        guard: GUARD,
        nowMs: NOW_MS,
      }),
    ).toBe(true);
    expect(
      routePriceExceedsCreditPrice({
        routePricing,
        canonicalPricing: LIST,
        guard: GUARD,
        nowMs: Date.parse('2026-10-01T00:00:00Z'),
      }),
    ).toBe(false);
  });

  it('refuses a route whose model has no list price, since coverage cannot be shown', () => {
    expect(
      routePriceExceedsCreditPrice({
        routePricing: { ...USD, inputPerMillion: 0, outputPerMillion: 0 },
        canonicalPricing: null,
        guard: GUARD,
        nowMs: NOW_MS,
      }),
    ).toBe(true);
  });
});

describe('the managed route cost guard in the resolver', () => {
  it('is configured, with a realistic cached share', () => {
    const guard = registry.policies.auto.managedRouteCostGuard;
    expect(guard.referenceInputTokens).toBeGreaterThan(0);
    expect(guard.referenceOutputTokens).toBeGreaterThan(0);
    expect(guard.cachedShareOfInput).toBeGreaterThan(0);
    expect(guard.cachedShareOfInput).toBeLessThanOrEqual(1);
  });

  const managedRoutes = Object.entries(registry.routes).filter(
    ([, route]) =>
      route.trustModes.includes('managed_cloud') &&
      route.selectable &&
      route.availability === 'live' &&
      route.commercialStatus !== 'blocked' &&
      route.commercialStatus !== 'experimental_only',
  );

  it('never selects a route priced above the credits, even when it is the only credentialed one', () => {
    // Whatever the catalog prices are today: for every route the guard refuses,
    // pin the request to that route's provider and ask for its model by name.
    const refused = managedRoutes.filter(([routeId]) => routeCostsAboveCreditPrice(routeId));
    // The catalog of 2026-11-28 prices gateway and no-cache-price hosted routes
    // above list. If every one is repriced this guard has nothing to refuse and
    // the synthetic cases above carry the rule.
    expect(refused.length).toBeGreaterThan(0);
    for (const [routeId, route] of refused) {
      const decision = resolveAutoRoute({
        selection: route.modelKey,
        taskType: 'general',
        subscriptionTier: 'enterprise',
        trustMode: 'managed_cloud',
        availableProviderIds: new Set([route.provider]),
      } as AutoRoutingRequest);
      if (decision.status === 'selected') {
        expect(decision.routeId, routeId).not.toBe(routeId);
      } else {
        expect(decision.reasons.join('\n'), routeId).toContain(
          `route ${routeId} costs more than the credits a managed turn is charged`,
        );
      }
    }
  });

  it('leaves BYOK and local selection alone: the customer pays those routes', () => {
    const refused = managedRoutes.filter(([routeId]) => routeCostsAboveCreditPrice(routeId));
    for (const [routeId, route] of refused) {
      if (!route.trustModes.includes('byok')) continue;
      const decision = resolveAutoRoute({
        selection: route.modelKey,
        taskType: 'general',
        subscriptionTier: 'enterprise',
        trustMode: 'byok',
      } as AutoRoutingRequest);
      const reasons = decision.status === 'selected' ? [] : decision.reasons;
      expect(reasons.join('\n'), routeId).not.toContain('costs more than the credits');
    }
  });
});

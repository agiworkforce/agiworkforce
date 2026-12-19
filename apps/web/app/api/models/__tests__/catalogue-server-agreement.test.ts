import { modelRegistry } from '@agiworkforce/model-registry';
import { resolveAutoRoute } from '@agiworkforce/routing';
import { canAccessModelForSubscriptionTier } from '@agiworkforce/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const ALL_PROVIDERS = new Set(
  Object.values(modelRegistry.routes as Record<string, { provider: string }>).map(
    (route) => route.provider,
  ),
);

vi.mock('@/lib/services/provider-adapter-service', () => ({
  listAvailableManagedProviderIds: () => ALL_PROVIDERS,
}));
vi.mock('@/lib/services/provider-availability-service', () => ({
  getProviderAvailabilityMap: async () => ({}),
}));
vi.mock('@/lib/server/free-pools', () => ({ freePoolDecisions: () => [] }));

const { buildCatalogueEntries } = await import('@/lib/server/model-catalogue');
const { buildWebCloudAutoRoutingRequest } =
  await import('@/lib/server/managed-cloud-routing/routing-request');

const PLAN_TIERS = ['free', 'basic', 'premium', 'max'] as const;

function serverServes(modelId: string, tier: string): boolean {
  const decision = resolveAutoRoute(
    buildWebCloudAutoRoutingRequest(
      modelId,
      tier,
      'general',
      undefined,
      undefined,
      undefined,
      ALL_PROVIDERS,
      undefined,
      undefined,
      null,
      null,
      undefined,
      null,
    ),
  );
  return decision.status === 'selected' && decision.modelKey === modelId;
}

/**
 * The picker lists, and offers upgrades for, exactly what the chat request
 * processor would serve: both read the same resolver on the same request. Before
 * this, the catalogue admitted from route lists and the plan table, so a model
 * the server refused on every plan (its only route outside the region, or past
 * its date) was listed with an upgrade button.
 */
describe('the model catalogue agrees with the server', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  for (const tier of PLAN_TIERS) {
    it(`never lists a model as usable on ${tier} that the server would refuse`, async () => {
      const entries = await buildCatalogueEntries(tier);
      const admitted = entries.filter(
        (entry) => entry.admitted && !entry.eventAccess && !entry.promotionEndsAt,
      );
      expect(admitted.length).toBeGreaterThan(0);
      for (const entry of admitted) {
        expect(serverServes(entry.id, tier), `${entry.id} on ${tier}`).toBe(true);
        expect(canAccessModelForSubscriptionTier(entry.id, tier), entry.id).toBe(true);
      }
    });

    it(`offers an upgrade on ${tier} only to a plan the server would serve the model on`, async () => {
      const entries = await buildCatalogueEntries(tier);
      for (const entry of entries) {
        if (entry.admitted || !entry.minimumPlan) continue;
        expect(entry.unavailableReason, entry.id).toBeNull();
        expect(
          serverServes(entry.id, entry.minimumPlan),
          `${entry.id} on ${entry.minimumPlan}`,
        ).toBe(true);
      }
    });
  }

  it('never pairs an unavailable reason with an upgrade', async () => {
    for (const tier of PLAN_TIERS) {
      for (const entry of await buildCatalogueEntries(tier)) {
        if (!entry.unavailableReason) continue;
        expect(entry.admitted, entry.id).toBe(false);
        expect(entry.minimumPlan, entry.id).toBeNull();
        expect(entry.minimumPlanLabel, entry.id).toBeNull();
      }
    }
  });
});

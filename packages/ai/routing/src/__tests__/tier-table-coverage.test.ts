/**
 * On managed cloud, a model no tier's slot list carries is admitted only when
 * `canAccessModelForSubscriptionTier` grants it to the plan (S-F53). The Rust
 * resolver cannot read the catalog, so the registry compiler writes each
 * model's plan floor into `policies.planFloors` and the crate reads that. This
 * pins the compiled floors to the TypeScript rule, model by model and tier by
 * tier, so the two resolvers answer from one source.
 */
import { modelRegistry } from '@agiworkforce/model-registry';
import { canAccessModelForSubscriptionTier, getMinimumRequiredTier } from '@agiworkforce/types';
import { describe, expect, it } from 'vitest';

type PlanFloor = NonNullable<ReturnType<typeof getMinimumRequiredTier>>;

interface CoverageRegistryView {
  models: Record<string, unknown>;
  routes: Record<string, { modelKey: string; trustModes: readonly string[] }>;
  policies: {
    planFloors: readonly { from: string | null; floors: Record<string, PlanFloor> }[];
  };
}

const registry = modelRegistry as unknown as CoverageRegistryView;
const ROUTING_TIERS = ['free', 'basic', 'premium', 'max', 'enterprise', 'byok'] as const;
const FLOOR_ORDER: readonly PlanFloor[] = ['free', 'basic', 'premium', 'max'];
const PAID_OR_FREE_TIERS: ReadonlySet<string> = new Set(['free', 'basic', 'premium', 'max']);

function floorsInForce(nowMs: number): Record<string, PlanFloor> {
  const started = registry.policies.planFloors.filter(
    (period) => period.from === null || Date.parse(period.from) <= nowMs,
  );
  return started.at(-1)?.floors ?? {};
}

/** The crate's reading of a floor for a routing tier. */
function floorGrants(floor: PlanFloor | undefined, tier: string): boolean {
  if (!floor) return false;
  if (tier === 'enterprise') return true;
  if (!PAID_OR_FREE_TIERS.has(tier)) return false;
  return FLOOR_ORDER.indexOf(tier as PlanFloor) >= FLOOR_ORDER.indexOf(floor);
}

const managedModels = [
  ...new Set(
    Object.values(registry.routes)
      .filter((route) => route.trustModes.includes('managed_cloud'))
      .map((route) => route.modelKey),
  ),
].sort();

describe('compiled plan floors follow the catalog rule', () => {
  const floors = floorsInForce(Date.now());

  it('records a floor for the models some plan may use', () => {
    expect(Object.keys(floors).length).toBeGreaterThan(0);
  });

  it('records the floor getMinimumRequiredTier gives for every model', () => {
    const drifted = Object.keys(registry.models)
      .filter((modelKey) => (floors[modelKey] ?? null) !== getMinimumRequiredTier(modelKey))
      .map((modelKey) => `${modelKey}: ${floors[modelKey]} vs ${getMinimumRequiredTier(modelKey)}`);
    expect(drifted).toEqual([]);
  });

  it('grants each managed model to exactly the tiers the catalog rule does', () => {
    const drifted = managedModels.flatMap((modelKey) =>
      ROUTING_TIERS.filter(
        (tier) =>
          floorGrants(floors[modelKey], tier) !== canAccessModelForSubscriptionTier(modelKey, tier),
      ).map((tier) => `${modelKey} on ${tier}`),
    );
    expect(drifted).toEqual([]);
  });
});

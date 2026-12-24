import { describe, expect, it } from 'vitest';

import { modelRegistry } from '@agiworkforce/model-registry';

import { resolveAutoRoute, type AutoRoutingRequest } from '../auto';

const registry = modelRegistry as unknown as {
  models: Record<string, { lifecycle: { availability: string } }>;
  routes: Record<string, { modelKey: string; selectable: boolean; availability: string }>;
  policies: {
    auto: { slots: Record<string, { modelKey: string }>; tasks: Record<string, unknown> };
  };
};

const TRUST_MODES = ['managed_cloud', 'byok'] as const;
const PLAN_TIERS = ['free', 'basic', 'premium', 'max', 'enterprise'] as const;
const AUTO_SELECTIONS = ['auto', 'auto-economy', 'auto-balanced', 'auto-premium'] as const;

const heldModels = Object.entries(registry.models)
  .filter(([, model]) => model.lifecycle.availability === 'coming_soon')
  .map(([modelKey]) => modelKey);

function route(request: Partial<AutoRoutingRequest>) {
  return resolveAutoRoute({ taskType: 'general', ...request } as AutoRoutingRequest);
}

describe('a held model cannot serve', () => {
  it('has held models to check', () => {
    expect(heldModels.length).toBeGreaterThan(0);
  });

  it('refuses an explicit pick on every plan and with a customer key', () => {
    for (const selection of heldModels) {
      for (const trustMode of TRUST_MODES) {
        for (const subscriptionTier of PLAN_TIERS) {
          const decision = route({ selection, trustMode, subscriptionTier });
          expect(decision.status, `${selection} on ${subscriptionTier} ${trustMode}`).not.toBe(
            'selected',
          );
        }
      }
    }
  });

  it('is never what Auto picks, for any task, routing choice or plan', () => {
    for (const taskType of Object.keys(registry.policies.auto.tasks)) {
      for (const selection of AUTO_SELECTIONS) {
        for (const subscriptionTier of PLAN_TIERS) {
          const decision = route({
            selection,
            taskType: taskType as AutoRoutingRequest['taskType'],
            subscriptionTier,
            trustMode: 'managed_cloud',
          });
          if (decision.status !== 'selected') continue;
          expect(heldModels, `${taskType} ${selection} ${subscriptionTier}`).not.toContain(
            decision.modelKey,
          );
        }
      }
    }
  });

  it('has no selectable route and holds no slot', () => {
    for (const [routeId, entry] of Object.entries(registry.routes)) {
      if (!heldModels.includes(entry.modelKey)) continue;
      expect(entry.selectable, routeId).toBe(false);
      expect(entry.availability, routeId).toBe('coming_soon');
    }
    const slotModels = Object.values(registry.policies.auto.slots).map((slot) => slot.modelKey);
    expect(slotModels.filter((modelKey) => heldModels.includes(modelKey))).toEqual([]);
  });
});

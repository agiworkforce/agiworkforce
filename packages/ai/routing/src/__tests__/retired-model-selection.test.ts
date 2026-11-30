import { modelRegistry } from '@agiworkforce/model-registry';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { resolveAutoRoute, type RoutingTrustMode } from '../auto';

interface LifecycleView {
  models: Record<
    string,
    {
      lifecycle: {
        status: string;
        availability: string;
        deprecated: boolean;
        replacedBy: string | null;
      };
    }
  >;
  retiredModels: Record<string, unknown>;
  policies: { auto: { tierAllowedSlots: Record<string, unknown> } };
}

const registry = modelRegistry as unknown as LifecycleView;
const TIERS = Object.keys(registry.policies.auto.tierAllowedSlots);
const TRUST_MODES: readonly RoutingTrustMode[] = ['managed_cloud', 'byok', 'local', 'on_device'];

const retiredKeys = Object.keys(registry.retiredModels).sort();
const endOfLifeKeys = Object.entries(registry.models)
  .filter(([, model]) => model.lifecycle.deprecated || model.lifecycle.status !== 'active')
  .map(([key]) => key)
  .sort();

// A catalog kept to the newest version of each family can hold no deprecated row at all, which is
// the healthy state, so the cases below would have nothing to refuse. When it holds none, one live
// model is marked deprecated, with a live successor, for the length of this file.
const standIn = (() => {
  if (endOfLifeKeys.length > 0) return null;
  const live = Object.entries(registry.models).filter(
    ([, model]) => model.lifecycle.availability === 'live' && !model.lifecycle.deprecated,
  );
  const [key, model] = live[0] ?? [];
  const successor = live[1]?.[0];
  return key && model && successor ? { key, model, successor, was: { ...model.lifecycle } } : null;
})();

beforeAll(() => {
  if (!standIn) return;
  Object.assign(standIn.model.lifecycle, {
    status: 'deprecated',
    deprecated: true,
    replacedBy: standIn.successor,
  });
  endOfLifeKeys.push(standIn.key);
});

afterAll(() => {
  if (!standIn) return;
  Object.assign(standIn.model.lifecycle, standIn.was);
  endOfLifeKeys.splice(endOfLifeKeys.indexOf(standIn.key), 1);
});

// A schedule, trigger or pinned chat naming an end-of-life model is refused with a reason,
// never answered with its successor, which would change what it runs on unasked.
describe('a pinned selection of a retired or deprecated model', () => {
  it('enumerates the lifecycle states the registry records', () => {
    expect(retiredKeys.length).toBeGreaterThan(0);
    expect(endOfLifeKeys.length).toBeGreaterThan(0);
  });

  it('is refused, never resolved to another model, on every tier and trust mode', () => {
    const substituted: string[] = [];
    for (const selection of [...retiredKeys, ...endOfLifeKeys]) {
      for (const subscriptionTier of TIERS) {
        for (const trustMode of TRUST_MODES) {
          const decision = resolveAutoRoute({
            selection,
            taskType: 'general',
            subscriptionTier,
            trustMode,
            runtimeProfileId: 'web/cloud-chat',
          });
          if (decision.status === 'selected' && decision.modelKey !== selection) {
            substituted.push(
              `${selection}@${subscriptionTier}/${trustMode} -> ${decision.modelKey}`,
            );
          }
        }
      }
    }
    expect(substituted).toEqual([]);
  });

  it('names a retired id as an unknown selection rather than an ineligible one', () => {
    for (const selection of retiredKeys) {
      const decision = resolveAutoRoute({
        selection,
        taskType: 'general',
        subscriptionTier: 'max',
        trustMode: 'managed_cloud',
        runtimeProfileId: 'web/cloud-chat',
      });
      expect(decision.status === 'unavailable' && decision.code, selection).toBe(
        'unknown_selection',
      );
    }
  });

  it('keeps a replaced model refused even though its successor is live', () => {
    const replaced = endOfLifeKeys.filter((key) => registry.models[key]?.lifecycle.replacedBy);
    expect(replaced.length).toBeGreaterThan(0);
    for (const selection of replaced) {
      const decision = resolveAutoRoute({
        selection,
        taskType: 'general',
        subscriptionTier: 'max',
        trustMode: 'managed_cloud',
        runtimeProfileId: 'web/cloud-chat',
      });
      expect(decision.status, selection).toBe('unavailable');
    }
  });
});

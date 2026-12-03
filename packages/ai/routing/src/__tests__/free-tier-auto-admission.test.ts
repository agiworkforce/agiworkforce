import { modelRegistry } from '@agiworkforce/model-registry';
import {
  canAccessModelForSubscriptionTier,
  getDefaultModelFor,
  getModelMetadataById,
} from '@agiworkforce/types';
import { describe, expect, it } from 'vitest';

import { resolveAutoRoute, type RoutingTaskType, type RoutingTrustMode } from '../auto';
import { isPickOnlySlot } from '../pick-only-slots';
import { speedFirstSlots } from '../speed-first-slots';

// Auto and the explicit picker are two gates over one plan; for free they must
// agree, and both halves are derived from the compiled registry, not listed.
interface RegistryView {
  policies: {
    auto: {
      tierAllowedSlots: Record<string, readonly string[]>;
      slots: Record<string, { modelKey: string }>;
      tasks: Record<string, unknown>;
    };
  };
}

const registry = modelRegistry as unknown as RegistryView;
const FREE_TIER = 'free';
const MANAGED: RoutingTrustMode = 'managed_cloud';

const freeSlots = registry.policies.auto.tierAllowedSlots[FREE_TIER] ?? [];

describe('every slot the free tier may route to', () => {
  it('has slots at all, so free Auto has somewhere to land', () => {
    expect(freeSlots.length).toBeGreaterThan(0);
  });

  it.each([...freeSlots])('%s carries a model the free picker also admits', (slotId) => {
    const modelKey = registry.policies.auto.slots[slotId]?.modelKey;
    expect(modelKey, `${slotId} names no model`).toBeTruthy();
    expect(
      canAccessModelForSubscriptionTier(modelKey as string, FREE_TIER),
      `${slotId} routes free traffic to ${modelKey}, which the explicit picker refuses on free`,
    ).toBe(true);
  });

  it.each([...freeSlots])('%s carries a model the catalog prices', (slotId) => {
    const modelKey = registry.policies.auto.slots[slotId]?.modelKey as string;
    const metadata = getModelMetadataById(modelKey);
    expect(metadata, `${modelKey} is not in the compiled catalog`).toBeTruthy();
    expect(
      Number.isFinite(metadata?.inputCost) && Number.isFinite(metadata?.outputCost),
      `${modelKey} has no price, so a free turn on it could not be metered against the Free windows`,
    ).toBe(true);
  });
});

// The bare resolver cannot serve agentic without a harness context, so the task
// list here is the chat set; the reach checks below still cover every task.
const CHAT_TASKS: readonly RoutingTaskType[] = ['simple_chat', 'general', 'coding', 'reasoning'];

const ALL_TASKS = Object.keys(registry.policies.auto.tasks) as RoutingTaskType[];

describe('a free account routed through Auto', () => {
  it.each([...CHAT_TASKS])('is served the free tier default for %s', (taskType) => {
    const decision = resolveAutoRoute({
      selection: 'auto',
      taskType,
      subscriptionTier: FREE_TIER,
      trustMode: MANAGED,
    });
    expect(decision.status).toBe('selected');
    if (decision.status !== 'selected') return;
    expect(decision.modelKey).toBe(getDefaultModelFor(FREE_TIER, 'chat'));
  });

  it.each([...ALL_TASKS])('is never dispatched outside the free plan for %s', (taskType) => {
    const decision = resolveAutoRoute({
      selection: 'auto',
      taskType,
      subscriptionTier: FREE_TIER,
      trustMode: MANAGED,
    });
    if (decision.status !== 'selected') return;
    for (const modelKey of [decision.modelKey, ...decision.fallbacks.map((r) => r.modelKey)]) {
      expect(
        canAccessModelForSubscriptionTier(modelKey, FREE_TIER),
        `free Auto offered ${modelKey}, which the free plan may not reach`,
      ).toBe(true);
    }
  });

  it('never reaches a model whose minimum tier is above free, on any task', () => {
    for (const taskType of ALL_TASKS) {
      const decision = resolveAutoRoute({
        selection: 'auto',
        taskType,
        subscriptionTier: FREE_TIER,
        trustMode: MANAGED,
      });
      if (decision.status !== 'selected') continue;
      expect(
        getModelMetadataById(decision.modelKey)?.tierPolicy?.minTier,
        `free Auto selected ${decision.modelKey} for ${taskType}`,
      ).toBe(FREE_TIER);
    }
  });
});

// Owner decision 2026-12-01: Free may PICK the open everyday class, but every
// automatic Free route (Auto, a utility call, the speed profile, continuity)
// stays on the everyday class it reaches today. Pick-only slots carry the
// picks; these cases pin that no automatic path lands on one.
describe('automatic free routing', () => {
  const CHAT_FAMILY_TYPES = new Set(['chat', 'code', 'reasoning', 'multimodal']);
  const families = Object.values(
    (
      modelRegistry as unknown as {
        families: Record<string, { provider: string; tier: string; activeModelKey: string }>;
      }
    ).families,
  );
  const fastFamilyOf = (provider: string) =>
    families.find(
      (family) =>
        family.provider === provider &&
        family.tier === 'fast' &&
        CHAT_FAMILY_TYPES.has(getModelMetadataById(family.activeModelKey)?.modelType ?? ''),
    )?.activeModelKey;
  const everyday = new Set([fastFamilyOf('openai'), fastFamilyOf('anthropic')]);
  const automaticFreeSlots = freeSlots.filter((slotId) => !isPickOnlySlot(slotId));
  const pickOnlyFreeSlots = freeSlots.filter(isPickOnlySlot);
  const modelOf = (slotId: string) => registry.policies.auto.slots[slotId]?.modelKey as string;
  // The same preference each caller builds: utility calls take the free slots
  // that are not pick-only (admission.ts), the speed profile speedFirstSlots().
  const preferences: readonly (readonly [string, readonly string[] | undefined])[] = [
    ['plain Auto', undefined],
    ['a utility call', automaticFreeSlots],
    ['the speed profile', speedFirstSlots()],
  ];

  it('knows both everyday models, or this proves nothing', () => {
    expect(everyday.has(undefined)).toBe(false);
    expect(everyday.size).toBe(2);
  });

  it('has a pick-only free slot, or the cases below prove nothing', () => {
    expect(pickOnlyFreeSlots.length).toBeGreaterThan(0);
  });

  it.each([...automaticFreeSlots])('%s serves an everyday model', (slotId) => {
    expect(
      everyday.has(modelOf(slotId)),
      `${slotId} puts ${modelOf(slotId)} in automatic free routing`,
    ).toBe(true);
  });

  it.each(preferences)('reaches only the everyday class through %s', (_label, preferSlots) => {
    for (const taskType of ALL_TASKS) {
      const decision = resolveAutoRoute({
        selection: 'auto',
        taskType,
        subscriptionTier: FREE_TIER,
        trustMode: MANAGED,
        ...(preferSlots ? { preferSlots } : {}),
      });
      if (decision.status !== 'selected') continue;
      for (const modelKey of [decision.modelKey, ...decision.fallbacks.map((r) => r.modelKey)]) {
        expect(everyday.has(modelKey), `free ${taskType} reached ${modelKey}`).toBe(true);
      }
    }
  });

  it.each([...pickOnlyFreeSlots])(
    '%s is picked explicitly and never chosen automatically',
    (slotId) => {
      const picked = modelOf(slotId);
      expect(speedFirstSlots()).not.toContain(slotId);
      expect(
        resolveAutoRoute({
          selection: picked,
          taskType: 'simple_chat',
          subscriptionTier: FREE_TIER,
          trustMode: MANAGED,
        }).status,
        `a free account must be able to pick ${picked}`,
      ).toBe('selected');
      // A conversation that picked it and then switches to Auto is not kept on it.
      for (const taskType of ALL_TASKS) {
        const decision = resolveAutoRoute({
          selection: 'auto',
          taskType,
          subscriptionTier: FREE_TIER,
          trustMode: MANAGED,
          currentModelKey: picked,
          previousTaskType: taskType,
        });
        if (decision.status !== 'selected') continue;
        expect(decision.reason).not.toBe('continuity');
        for (const modelKey of [decision.modelKey, ...decision.fallbacks.map((r) => r.modelKey)]) {
          expect(modelKey, `free Auto carried ${taskType} onto ${modelKey}`).not.toBe(picked);
        }
      }
    },
  );
});

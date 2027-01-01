import { describe, expect, it } from 'vitest';
import { modelRegistry } from '@agiworkforce/model-registry';

import {
  automaticModelChoices,
  preferredSlotsForFamily,
  resolveAutoRoute,
  type AutoRoutingRequest,
} from '../index';

const NONE: ReadonlySet<string> = new Set();
const tiers = modelRegistry.policies.auto.tierAllowedSlots as Readonly<
  Record<string, readonly string[]>
>;

function autoOn(plan: string, preferSlots?: readonly string[]): AutoRoutingRequest {
  return {
    selection: modelRegistry.policies.auto.defaultAlias,
    taskType: 'general',
    subscriptionTier: plan,
    trustMode: 'managed_cloud',
    ...(preferSlots ? { preferSlots } : {}),
  } as AutoRoutingRequest;
}

describe('the models an operator may put first for Auto', () => {
  it('offers more than one, each on a slot every paid plan already reaches', () => {
    const choices = automaticModelChoices(NONE);
    expect(choices.length).toBeGreaterThan(1);
    for (const choice of choices) {
      for (const tier of ['premium', 'max', 'enterprise']) {
        expect(
          choice.slots.some((slot) => tiers[tier]?.includes(slot)),
          `${choice.family} on ${tier}`,
        ).toBe(true);
      }
    }
  });

  it('never offers a provider the caller excludes', () => {
    const [first] = automaticModelChoices(NONE);
    const left = automaticModelChoices(new Set([first!.provider]));
    expect(left.some((choice) => choice.provider === first!.provider)).toBe(false);
  });

  it('puts a chosen family first on every paid plan, whatever Auto would have taken', () => {
    for (const choice of automaticModelChoices(NONE)) {
      for (const plan of ['premium', 'max', 'enterprise']) {
        const decision = resolveAutoRoute(autoOn(plan, preferredSlotsForFamily(choice.family)));
        expect(decision.status, `${choice.family} on ${plan}`).toBe('selected');
        if (decision.status === 'selected') expect(decision.modelKey).toBe(choice.modelKey);
      }
    }
  });

  it('prefers nothing for a family that is not a choice, so Auto keeps its own order', () => {
    expect(preferredSlotsForFamily('nobody/nothing')).toEqual([]);
  });
});

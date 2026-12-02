import { modelRegistry } from '@agiworkforce/model-registry';
import { describe, expect, it } from 'vitest';

import { resolveAutoRoute, type RoutingTaskType } from '../auto';
import { isPickOnlySlot } from '../pick-only-slots';
import { speedFirstSlots } from '../speed-first-slots';

interface AutoView {
  tierAllowedSlots: Record<string, readonly string[]>;
  slots: Record<string, { modelKey: string }>;
  tasks: Record<string, unknown>;
  pickOnlySlots?: readonly string[];
}

const auto = (modelRegistry as unknown as { policies: { auto: AutoView } }).policies.auto;
const pickOnly = auto.pickOnlySlots ?? [];
const TASKS = Object.keys(auto.tasks) as RoutingTaskType[];

// Every tier that lists a pick-only slot, paired with the model it admits, where
// no other slot the tier allows carries that model automatically.
const pickOnlyAdmissions = Object.entries(auto.tierAllowedSlots).flatMap(([tier, slots]) =>
  slots.filter(isPickOnlySlot).flatMap((slotId) => {
    const modelKey = auto.slots[slotId]!.modelKey;
    const automatic = slots.some(
      (other) => !isPickOnlySlot(other) && auto.slots[other]?.modelKey === modelKey,
    );
    return automatic ? [] : [[tier, slotId, modelKey] as const];
  }),
);

describe('pick-only slots', () => {
  it('reads the declared list, and the declaration is not empty', () => {
    expect(pickOnly.length).toBeGreaterThan(0);
    for (const slotId of pickOnly) expect(isPickOnlySlot(slotId)).toBe(true);
    for (const slotId of Object.keys(auto.slots).filter((id) => !pickOnly.includes(id))) {
      expect(isPickOnlySlot(slotId)).toBe(false);
    }
  });

  it('never reach the speed profile preference', () => {
    expect(speedFirstSlots().filter(isPickOnlySlot)).toEqual([]);
  });

  it('cover at least one tier, or the continuity cases prove nothing', () => {
    expect(pickOnlyAdmissions.length).toBeGreaterThan(0);
  });

  it.each(pickOnlyAdmissions)(
    'on %s, %s admits a pick of %s that Auto continuity never keeps',
    (tier, _slotId, modelKey) => {
      expect(
        resolveAutoRoute({
          selection: modelKey,
          taskType: 'simple_chat',
          subscriptionTier: tier,
          trustMode: 'managed_cloud',
        }).status,
      ).toBe('selected');
      for (const taskType of TASKS) {
        const decision = resolveAutoRoute({
          selection: 'auto',
          taskType,
          subscriptionTier: tier,
          trustMode: 'managed_cloud',
          currentModelKey: modelKey,
          previousTaskType: taskType,
        });
        if (decision.status !== 'selected') continue;
        expect(decision.reason, `${tier} ${taskType} kept ${modelKey}`).not.toBe('continuity');
      }
    },
  );
});

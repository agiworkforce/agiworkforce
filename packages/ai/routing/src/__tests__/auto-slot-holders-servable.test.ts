/**
 * Every slot a task routes to must hold a model managed cloud can serve.
 *
 * Auto now walks past a holder it cannot use, so an unservable holder no longer
 * strands a request, but it silently hands the task to a different model and
 * pays an extra admission walk on every turn. A holder whose every managed
 * route is refused is a catalog defect to fix by promoting or rolling back the
 * family slot.
 *
 * Whether a holder is inside its provider's shutdown window depends on the
 * calendar, so that check lives in the model registry's weekly shutdown-window
 * job and its tests, not here. The clock is pinned so that a published date
 * passing does not turn this pull-request test red on its own.
 */
import { modelRegistry } from '@agiworkforce/model-registry';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { resolveAutoRoute, runtimeProfileImplementsTask } from '../auto';
import type { RoutingTaskType } from '../types';

interface RegistryView {
  runtimeProfiles: Record<string, unknown>;
  policies: {
    auto: {
      tierAllowedSlots: Record<string, readonly string[]>;
      slots: Record<string, { modelKey: string }>;
      tasks: Record<string, { preferredSlots: Record<string, readonly string[]> }>;
    };
  };
}

const registry = modelRegistry as unknown as RegistryView;
const policy = registry.policies.auto;
/** The day this catalog was last reviewed; the shutdown-window tests use the same day. */
const CATALOG_REVIEWED_ON = '2026-12-09T12:00:00Z';

interface SlotUse {
  taskType: RoutingTaskType;
  slotId: string;
  tier: string;
}

function slotUses(): SlotUse[] {
  const uses: SlotUse[] = [];
  for (const [taskType, task] of Object.entries(policy.tasks)) {
    const slotIds = new Set(Object.values(task.preferredSlots).flat());
    for (const slotId of slotIds) {
      const tier = Object.keys(policy.tierAllowedSlots).find((candidate) =>
        policy.tierAllowedSlots[candidate]?.includes(slotId),
      );
      if (tier) uses.push({ taskType: taskType as RoutingTaskType, slotId, tier });
    }
  }
  return uses;
}

function servedOnManagedCloud({ taskType, slotId, tier }: SlotUse): boolean {
  const modelKey = policy.slots[slotId]!.modelKey;
  const profiles = Object.keys(registry.runtimeProfiles).filter((profileId) =>
    runtimeProfileImplementsTask(profileId, taskType),
  );
  return (profiles.length > 0 ? profiles : [undefined]).some(
    (runtimeProfileId) =>
      resolveAutoRoute({
        selection: modelKey,
        taskType,
        subscriptionTier: tier,
        trustMode: 'managed_cloud',
        runtimeProfileId,
        enableTaskFamilyStage: false,
        enableCanary: false,
      }).status === 'selected',
  );
}

describe('task slot holders', () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(CATALOG_REVIEWED_ON));
  });
  afterAll(() => {
    vi.useRealTimers();
  });

  const uses = slotUses();

  it('covers the task slots', () => {
    expect(uses.length).toBeGreaterThan(0);
  });

  it('are servable on managed cloud for the task that names them', () => {
    const unservable = uses
      .filter((use) => !servedOnManagedCloud(use))
      .map((use) => `${use.taskType}/${use.slotId}`);
    expect(unservable).toEqual([]);
  });
});

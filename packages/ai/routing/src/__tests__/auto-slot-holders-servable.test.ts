/**
 * Every slot a task routes to must hold a model managed cloud can serve.
 *
 * Auto now walks past a holder it cannot use, so an unservable holder no longer
 * strands a request, but it silently hands the task to a different model and
 * pays an extra admission walk on every turn. A holder whose every managed
 * route is refused, or whose provider shuts it down within the removal window,
 * is a catalog defect to fix by promoting or rolling back the family slot.
 */
import { modelRegistry } from '@agiworkforce/model-registry';
import { describe, expect, it } from 'vitest';

import { resolveAutoRoute, runtimeProfileImplementsTask } from '../auto';
import type { RoutingTaskType } from '../types';

interface RegistryView {
  models: Record<string, { lifecycle: { deprecationDate?: string | null } }>;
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
/** A model its provider removes within this window leaves the product now. */
const REMOVAL_WINDOW_DAYS = 60;
const DAY_MS = 86_400_000;

/**
 * Slots whose holder is knowingly inside its shutdown window, each tracked by a
 * row in `audit/registers/known-flaws.md`. A slot leaves this table in the
 * commit that deletes its row; any slot not named here still fails.
 */
const DECLARED_SHUTDOWN_EXCEPTIONS: Readonly<Record<string, string>> = {
  video_generation: 'VIDEO-VEO-SLOTS-SHUTDOWN-2026-10-22 (recorded 2026-12-09)',
  video_generation_pro_plus: 'VIDEO-VEO-SLOTS-SHUTDOWN-2026-10-22 (recorded 2026-12-09)',
  voice_speech: 'MODELS-SHUTDOWN-WINDOW-BLOCKED-01 (recorded 2026-12-09)',
  voice_transcription: 'MODELS-TRANSCRIBE-WINDOW-2026-12-26 (recorded 2026-12-09)',
};

function insideShutdownWindow(slotId: string): boolean {
  const date = registry.models[policy.slots[slotId]!.modelKey]?.lifecycle.deprecationDate;
  return date ? Date.parse(date) <= Date.now() + REMOVAL_WINDOW_DAYS * DAY_MS : false;
}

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

  it('are not inside their provider shutdown window', () => {
    const closing = [...new Set(uses.map((use) => use.slotId))].filter(insideShutdownWindow);
    expect(closing).toEqual([]);
  });
});

describe('every slot holder', () => {
  it('is outside its shutdown window unless a register row declares it', () => {
    const undeclared = Object.keys(policy.slots).filter(
      (slotId) => insideShutdownWindow(slotId) && !(slotId in DECLARED_SHUTDOWN_EXCEPTIONS),
    );
    expect(undeclared).toEqual([]);
  });

  // An exception may be declared ahead of the date its holder enters the window;
  // it goes stale once the slot is gone or its holder no longer has a shutdown date.
  it('declares no exception for a slot that left the policy or whose holder has no shutdown date', () => {
    const stale = Object.keys(DECLARED_SHUTDOWN_EXCEPTIONS).filter((slotId) => {
      const slot = policy.slots[slotId];
      return !slot || !registry.models[slot.modelKey]?.lifecycle.deprecationDate;
    });
    expect(stale).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';

import { modelRegistry } from '@agiworkforce/model-registry';
import {
  getModelMetadataById,
  getRoutingSlotModel,
  resolveModelFamilySlot,
} from '@agiworkforce/types';

import { resolveAutoRoute, type AutoRoutingRequest, type RoutingTrustMode } from '../auto';
import type { RoutingTaskType } from '../types';

interface PolicyView {
  tierAllowedSlots: Record<string, string[]>;
  slots: Record<string, { modelKey: string }>;
  slotBackups?: Record<string, string[]>;
  aliases: Record<string, unknown>;
}

const policy = (modelRegistry as unknown as { policies: { auto: PolicyView } }).policies.auto;

const PAID_TIERS = ['premium', 'max', 'enterprise'] as const;
const EVERYDAY_TASKS = ['simple_chat', 'general', 'creative_writing'] as const;
const ALL_TASKS: readonly RoutingTaskType[] = [
  'simple_chat',
  'general',
  'coding',
  'reasoning',
  'creative_writing',
  'multimodal',
  'long_context',
  'research',
  'agentic',
  'computer-use',
  'image_generation',
];
const ALL_TIERS = ['free', 'premium', 'max', 'ultra', 'enterprise', 'byok'] as const;

const EVERYDAY_MODEL = resolveModelFamilySlot('openai/gpt-fast');
const FLAT_BACKUP_MODEL = resolveModelFamilySlot('qwen/qwen-flash');
const FLAGSHIP_MODELS = Object.keys(modelRegistry.models).filter(
  (modelKey) => getModelMetadataById(modelKey)?.tierPolicy?.minTier === 'max',
);

function webAuto(overrides: Partial<AutoRoutingRequest>): AutoRoutingRequest {
  return {
    selection: 'auto',
    taskType: 'general',
    subscriptionTier: 'premium',
    trustMode: 'managed_cloud',
    runtimeProfileId: 'web/cloud-chat',
    enableTaskFamilyStage: false,
    ...overrides,
  };
}

function firstPricingTierThreshold(modelKey: string): number {
  const tiers = getModelMetadataById(modelKey)?.inputTokenPricingTiers ?? [];
  const [first] = [...tiers].sort((a, b) => a.thresholdTokens - b.thresholdTokens);
  if (!first) throw new Error(`${modelKey} has no input-length pricing tier in the catalog`);
  return first.thresholdTokens;
}

describe('everyday chat on paid plans', () => {
  it('serves the everyday slots from the fast OpenAI family', () => {
    expect(getRoutingSlotModel('workhorse_general')).toBe(EVERYDAY_MODEL);
    expect(getRoutingSlotModel('coding_fast')).toBe(EVERYDAY_MODEL);
  });

  it.each(PAID_TIERS.flatMap((tier) => EVERYDAY_TASKS.map((task) => [tier, task] as const)))(
    'routes %s %s to the everyday model in the economy band',
    (subscriptionTier, taskType) => {
      const decision = resolveAutoRoute(webAuto({ subscriptionTier, taskType }));
      expect(decision).toMatchObject({
        status: 'selected',
        modelKey: EVERYDAY_MODEL,
        effectiveProfile: 'economy',
      });
    },
  );

  it('keeps Free on its own slots', () => {
    const decision = resolveAutoRoute(webAuto({ subscriptionTier: 'free' }));
    expect(decision).toMatchObject({
      status: 'selected',
      modelKey: getRoutingSlotModel('free_workhorse'),
    });
  });
});

describe('backups', () => {
  // The flat-priced backup's own route is on Alibaba Cloud Model Studio, which
  // the registry holds pending counsel (qualification legal_pending, the hold the
  // web's hardcoded exclusion list applied until 2026-11-29). While it is held
  // the backup is never offered on that route; once it is qualified it is
  // offered first again.
  const FLAT_BACKUP_DIRECT_ROUTE = `${getModelMetadataById(FLAT_BACKUP_MODEL)?.provider}/${FLAT_BACKUP_MODEL}`;
  const FLAT_BACKUP_HELD =
    (modelRegistry.routes as unknown as Record<string, { qualification: { status: string } }>)[
      FLAT_BACKUP_DIRECT_ROUTE
    ]?.qualification.status !== 'qualified';

  it.each(PAID_TIERS)(
    'offers the flat-priced backup first on %s when admitted',
    (subscriptionTier) => {
      const decision = resolveAutoRoute(webAuto({ subscriptionTier }));
      if (decision.status !== 'selected') throw new Error('expected a selected route');
      const substitutes = decision.fallbacks.filter((entry) => entry.modelKey !== EVERYDAY_MODEL);
      if (FLAT_BACKUP_HELD) {
        expect(substitutes.map((entry) => entry.routeId)).not.toContain(FLAT_BACKUP_DIRECT_ROUTE);
      } else {
        expect(substitutes[0]?.modelKey).toBe(FLAT_BACKUP_MODEL);
      }
    },
  );

  it('never offers Premium a backup outside the slots its plan is granted', () => {
    const premiumModels = new Set(
      policy.tierAllowedSlots.premium!.map((slotId) => policy.slots[slotId]!.modelKey),
    );
    for (const taskType of ALL_TASKS) {
      const decision = resolveAutoRoute(webAuto({ subscriptionTier: 'premium', taskType }));
      if (decision.status !== 'selected') continue;
      for (const fallback of [decision, ...decision.fallbacks]) {
        expect(premiumModels.has(fallback.modelKey), `${taskType}: ${fallback.modelKey}`).toBe(
          true,
        );
      }
    }
  });

  it('declares only backup slots that exist in the policy', () => {
    for (const [slotId, backups] of Object.entries(policy.slotBackups ?? {})) {
      expect(policy.slots[slotId], slotId).toBeDefined();
      for (const backupId of backups) expect(policy.slots[backupId], backupId).toBeDefined();
    }
  });
});

describe('Auto never reaches a flagship on its own', () => {
  const aliases = Object.keys(policy.aliases);
  const trustModes: readonly RoutingTrustMode[] = ['managed_cloud', 'byok'];

  it('picks no flagship and lists none as a fallback, on any plan, task or alias', () => {
    let checked = 0;
    for (const selection of aliases) {
      for (const subscriptionTier of ALL_TIERS) {
        for (const taskType of ALL_TASKS) {
          for (const trustMode of trustModes) {
            const decision = resolveAutoRoute({
              selection,
              taskType,
              subscriptionTier,
              trustMode,
            });
            if (decision.status !== 'selected') continue;
            checked += 1;
            const reached = [decision.modelKey, ...decision.fallbacks.map((f) => f.modelKey)];
            for (const flagship of FLAGSHIP_MODELS) {
              expect(
                reached,
                `${selection}/${subscriptionTier}/${taskType}/${trustMode}`,
              ).not.toContain(flagship);
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('serves a live flagship the user picks by name on Max and refuses one still coming soon', () => {
    const lifecycle = (modelKey: string) =>
      (
        modelRegistry.models as Record<
          string,
          { lifecycle: { availability: string; deprecated?: boolean } }
        >
      )[modelKey]?.lifecycle;
    // A deprecated flagship is live upstream but no longer offered, so it is refused like one
    // still coming soon.
    const pickable = (modelKey: string) =>
      lifecycle(modelKey)?.availability === 'live' && lifecycle(modelKey)?.deprecated !== true;
    expect(FLAGSHIP_MODELS.some(pickable)).toBe(true);
    for (const flagship of FLAGSHIP_MODELS) {
      const decision = resolveAutoRoute({
        selection: flagship,
        taskType: 'coding',
        subscriptionTier: 'max',
        trustMode: 'managed_cloud',
      });
      if (pickable(flagship)) {
        expect(decision, flagship).toMatchObject({
          status: 'selected',
          modelKey: flagship,
          reason: 'explicit',
        });
      } else {
        // A released flagship that no slot serves yet is listed, not routable, so asking for it by
        // name must be refused rather than silently answered by another model.
        expect(decision, flagship).toMatchObject({ status: 'unavailable' });
      }
    }
  });
});

describe('input-length pricing tiers', () => {
  const threshold = firstPricingTierThreshold(EVERYDAY_MODEL);

  it('keeps the everyday model at its tier threshold', () => {
    const decision = resolveAutoRoute(
      webAuto({ subscriptionTier: 'premium', estimatedInputTokens: threshold }),
    );
    expect(decision).toMatchObject({ status: 'selected', modelKey: EVERYDAY_MODEL });
  });

  it('moves a prompt past the threshold to the flat-priced backup', () => {
    expect(getModelMetadataById(FLAT_BACKUP_MODEL)?.inputTokenPricingTiers ?? []).toEqual([]);
    for (const subscriptionTier of PAID_TIERS) {
      const decision = resolveAutoRoute(
        webAuto({ subscriptionTier, estimatedInputTokens: threshold + 1 }),
      );
      expect(decision, subscriptionTier).toMatchObject({
        status: 'selected',
        modelKey: FLAT_BACKUP_MODEL,
        reason: 'price_tier_backup',
      });
      if (decision.status !== 'selected') continue;
      const substitutes = decision.fallbacks.filter((f) => f.modelKey !== FLAT_BACKUP_MODEL);
      expect(substitutes[0]?.modelKey).toBe(EVERYDAY_MODEL);
    }
  });

  it('stays on the everyday model when its warm cache keeps it cheaper past the threshold', () => {
    const cold = resolveAutoRoute(webAuto({ subscriptionTier: 'premium' }));
    if (cold.status !== 'selected') throw new Error('expected a selected route');
    const warm = resolveAutoRoute(
      webAuto({
        subscriptionTier: 'premium',
        estimatedInputTokens: threshold + 1,
        preferredRouteId: cold.routeId,
      }),
    );
    expect(warm).toMatchObject({ status: 'selected', modelKey: EVERYDAY_MODEL });
  });

  it('leaves a task whose slot declares no backup on its own model', () => {
    const decision = resolveAutoRoute(
      webAuto({
        subscriptionTier: 'premium',
        taskType: 'coding',
        estimatedInputTokens: threshold + 1,
      }),
    );
    expect(decision).toMatchObject({
      status: 'selected',
      modelKey: getRoutingSlotModel('coding_balanced'),
    });
  });

  it('does not offer a backup that would itself step up for a prompt this long', () => {
    const decision = resolveAutoRoute(
      webAuto({ subscriptionTier: 'premium', estimatedInputTokens: threshold + 1 }),
    );
    if (decision.status !== 'selected') throw new Error('expected a selected route');
    for (const fallback of decision.fallbacks) {
      const backupSlots = policy.slotBackups?.workhorse_general ?? [];
      const isBackup = backupSlots.some(
        (slotId) => policy.slots[slotId]?.modelKey === fallback.modelKey,
      );
      if (!isBackup) continue;
      expect(getModelMetadataById(fallback.modelKey)?.inputTokenPricingTiers ?? []).toEqual([]);
    }
  });
});

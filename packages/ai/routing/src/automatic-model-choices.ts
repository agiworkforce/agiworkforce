import { modelRegistry } from '@agiworkforce/model-registry';
import { MODEL_FAMILY_REGISTRY, getModelRegistryFacts } from '@agiworkforce/types';

import { isPickOnlySlot } from './pick-only-slots';

/**
 * A model Auto may already answer with on every paid plan, and the slots that hold it.
 * Naming one as preferred only decides what Auto considers first (`preferSlots`): every
 * capability, plan, region and consent gate still runs on it.
 */
export interface AutomaticModelChoice {
  /** The family whose live model this is, so a choice survives a promotion inside the family. */
  readonly family: string;
  readonly modelKey: string;
  readonly provider: string;
  readonly slots: readonly string[];
}

const PAID_AUTO_TIERS = ['premium', 'max', 'enterprise'] as const;

interface AutoPolicyShape {
  readonly slots: Readonly<Record<string, { readonly modelKey: string }>>;
  readonly tierAllowedSlots: Readonly<Record<string, readonly string[]>>;
}

const policy = modelRegistry.policies.auto as unknown as AutoPolicyShape;

function slotsOnEveryPaidPlan(modelKey: string): string[] {
  const perTier = PAID_AUTO_TIERS.map((tier) =>
    (policy.tierAllowedSlots[tier] ?? []).filter(
      (slotId) => !isPickOnlySlot(slotId) && policy.slots[slotId]?.modelKey === modelKey,
    ),
  );
  return perTier.every((slots) => slots.length > 0) ? [...new Set(perTier.flat())] : [];
}

const AUTOMATIC_MODEL_CHOICES: readonly AutomaticModelChoice[] = Object.freeze(
  Object.values(MODEL_FAMILY_REGISTRY).flatMap(
    ({ slot: family, activeModelId: modelKey, provider }) => {
      const capabilities = getModelRegistryFacts(modelKey)?.capabilities;
      if (capabilities?.textOutput !== true || capabilities.imageInput !== true) {
        return [];
      }
      const slots = slotsOnEveryPaidPlan(modelKey);
      return slots.length === 0 ? [] : [{ family, modelKey, provider, slots }];
    },
  ),
);

/**
 * The models an operator may put first for Auto on the paid plans. The caller names the
 * providers Auto never chooses (`excludedProviders` of a routing request), so none is offered.
 */
export function automaticModelChoices(
  excludedProviders: ReadonlySet<string>,
): readonly AutomaticModelChoice[] {
  return AUTOMATIC_MODEL_CHOICES.filter((choice) => !excludedProviders.has(choice.provider));
}

/** The slots to prefer for a chosen family, or none when it is no longer a choice. */
export function preferredSlotsForFamily(family: string): readonly string[] {
  return AUTOMATIC_MODEL_CHOICES.find((choice) => choice.family === family)?.slots ?? [];
}

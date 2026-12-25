import { getBillingPlanPricing, isBillingPlanTier } from '@agiworkforce/types';

function labelOf(plan: string | null | undefined): string | null {
  return plan && isBillingPlanTier(plan) ? getBillingPlanPricing(plan).label : null;
}

/**
 * Stripe words each proration line with the product name it holds ("Unused
 * time on Starter after ..."), which is Stripe's data and can drift from the plan
 * names the app sells. A mid-cycle individual upgrade is a credit for the plan
 * being left and a charge for the plan being bought, so name them from the
 * catalog. A line whose sign or plan is unknown keeps Stripe's own wording.
 */
export function describeUpgradeLine(
  line: { description: string; amountCents: number },
  plans: { currentPlan: string | null | undefined; targetPlan: string },
): string {
  if (line.amountCents < 0) {
    const current = labelOf(plans.currentPlan);
    return current ? `Unused time on ${current}` : line.description;
  }
  if (line.amountCents > 0) {
    const target = labelOf(plans.targetPlan);
    return target ? `${target}, monthly` : line.description;
  }
  return line.description;
}

export const UNUSED_TIME_NOTE =
  'Unused time is credited up to the second you confirm, so the charge can end a few cents higher.';

/**
 * Stripe cannot hold a plan change to the moment it was quoted (`planChangeProration`), so the
 * credit shrinks a little until the person confirms. A seat change is held to it and has no note.
 */
export function unusedTimeNote(
  charge: { lineItems: readonly { amountCents: number }[] },
  seatChange = false,
): string | null {
  return !seatChange && charge.lineItems.some((line) => line.amountCents < 0)
    ? UNUSED_TIME_NOTE
    : null;
}

import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { CREDIT_MODEL_TIER, isAutoModeModelId, isFreeBillingPlanTier } from '@agiworkforce/types';

import type { CloudChatSurface } from '@/lib/free-chat-surface-policy';
import { canAccessModel } from '@/lib/model-tiers';
import {
  CREDIT_TURN_PLAN,
  creditsPayOnSurface,
  payPerUseReleased,
  readCreditAccess,
} from '@/lib/services/prepaid-credit-service';
import { getFreeTrialPublicUsage } from '@/lib/services/free-trial-service';

/**
 * A turn that bought credits pay for on Free (D-2026-12-24-06). Who pays is
 * decided once, before anything is reserved, and does not change inside the
 * turn: credits never take over a turn Free would have served, and Free never
 * serves a turn credits were asked to pay for.
 */

export { CREDIT_MODEL_TIER, CREDIT_TURN_PLAN };

export interface CreditTurnAsk {
  /** The model named for the turn; absent while only its features are asked about. */
  model?: string;
  workMode?: string | null | undefined;
  research?: boolean | undefined;
  imageAsked?: boolean | undefined;
}

/** Whether Free lacks what this turn asks for and credits could open it. */
export function turnNeedsCredits(planTier: string, ask: CreditTurnAsk): boolean {
  if (!isFreeBillingPlanTier(planTier)) return false;
  if (ask.workMode === 'agiwork' || ask.research === true || ask.imageAsked === true) return true;
  return (
    ask.model !== undefined &&
    !isAutoModeModelId(ask.model) &&
    !canAccessModel(ask.model, planTier) &&
    canAccessModel(ask.model, CREDIT_MODEL_TIER)
  );
}

/**
 * Credits pay for what Free lacks, and for a turn Free would refuse because its
 * own usage is spent. They are asked only when the turn needs them, or when the
 * account holds credits that may pay at all.
 */
export async function creditsPayForTurn(input: {
  /** Read only when the turn needs credits at all. */
  db: () => Promise<DatabaseAdapter>;
  userId: string;
  planTier: string;
  surface: CloudChatSurface;
  ask: CreditTurnAsk;
}): Promise<boolean> {
  if (!creditsPayOnSurface(input.surface) || !isFreeBillingPlanTier(input.planTier)) return false;
  const needsCredits = turnNeedsCredits(input.planTier, input.ask);
  if (!needsCredits && input.ask.model === undefined) return false;
  if (!needsCredits && !(await payPerUseReleased())) return false;
  const db = await input.db();
  const access = await readCreditAccess(db, input.userId, input.planTier);
  if (!access.open || needsCredits) return access.open;
  return !(await getFreeTrialPublicUsage(db, input.userId)).hasUsageRemaining;
}

import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  freeFeatureAdmission,
  freeUsageRefusalMessage,
} from '@/lib/early-access/free-usage-program';
import type { FreeFundingClass } from '@/lib/billing/funding-class';
import { isFreeFundingClass } from '@/lib/billing/funding-class';
import { logger } from '@/lib/logger';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { getNeonDb } from '@/lib/server/neon-db';
import { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';

/**
 * Free voice is paid from its own seconds allowance, not the Free windows, so
 * it holds no Free reservation; this is its admission to the Free program:
 * the voice and provider kill switches, the cohort and its global budget.
 * Throws the Free limit refusal, which every client already renders with an
 * Upgrade action.
 */
export async function assertFreeVoiceAdmitted(
  db: DatabaseAdapter,
  input: { userId: string; provider: string },
): Promise<void> {
  const admission = await freeFeatureAdmission(db, {
    userId: input.userId,
    provider: input.provider,
    feature: 'voice',
  });
  if (admission.admitted) return;
  throw new ManagedUsageRequestError(
    freeUsageRefusalMessage(admission.reason, admission.resetAt, 'voice'),
    429,
    'free_trial_token_budget_reached',
  );
}

/**
 * Counts a settled Free voice session against the global budget lines of the
 * account's class. Returns that class for the cost ledger, or null when it was
 * already counted or could not be.
 */
export async function recordFreeVoiceSpend(input: {
  userId: string;
  provider: string;
  providerCostMicrousd: number;
  sourceRef: string;
}): Promise<FreeFundingClass | null> {
  // Its own connection claimed as the session owner: the recovery sweep
  // settles abandoned sessions on the unscoped handle, which carries no claim,
  // and the function refuses a call whose claim is not the account's.
  const db = createClaimedUserScopedDb(getNeonDb(), {
    userId: input.userId,
    organizationId: null,
  });
  try {
    const [row] = await db.query<{ funding_class: string | null }>(
      `select public.free_usage_record_external_spend($1, $2, 'voice', $3, $4) as funding_class`,
      [
        input.userId,
        input.provider,
        Math.max(0, Math.ceil(input.providerCostMicrousd)),
        input.sourceRef,
      ],
    );
    return isFreeFundingClass(row?.funding_class) ? row.funding_class : null;
  } catch (error) {
    logger.error(
      { error, userId: input.userId, sourceRef: input.sourceRef },
      '[voice] Free voice spend could not be counted against the global Free budget',
    );
    return null;
  }
}

import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { classifyManagedQuotaErrorCode } from '@agiworkforce/types';

import { logger } from '@/lib/logger';
import { resolveEntitlementBundle } from './entitlement-resolution';
import {
  accountRefusalSubject,
  managedUsageRefusalFor,
  type ManagedQuotaRecovery,
  type ManagedUsageRequestError,
} from './managed-usage-request-service';

/** Surfaces that show a refusal's reset time beside it, so its sentence leaves the wait out. */
export const REFUSAL_RESET_SHOWN_SURFACES: ReadonlySet<string> = new Set(['web', 'desktop']);

/** Whether this surface shows this refusal's reset time beside its sentence. */
export function refusalResetShown(
  surface: string | null | undefined,
  error: ManagedUsageRequestError,
): boolean {
  return (
    surface != null &&
    REFUSAL_RESET_SHOWN_SURFACES.has(surface) &&
    Boolean(error.limitContext?.resetsAt)
  );
}

/**
 * A usage-ledger refusal worded and recovered for the account that hit it, for
 * a route that reserves usage outside the chat request (media, voice, cloud
 * code, the tool loop between steps). It reads the account the same way the
 * chat and code-run refusals do (`managedUsageRefusalFor`), so a person who can
 * buy is told how, a seat member is not offered a purchase, and the mobile app
 * gets no purchase wording (store rules). The wait is left out only where the
 * caller says the reset time shows beside the sentence.
 *
 * A refusal that is not about plan usage costs no lookup. A lookup that fails
 * keeps the ledger's own account-neutral sentence: never a server error in
 * place of the refusal.
 */
export async function usageRefusalForAccount(
  error: ManagedUsageRequestError,
  input: {
    db: DatabaseAdapter;
    userId: string;
    surface: string | null | undefined;
    resetShown?: boolean;
  },
): Promise<{ error: ManagedUsageRequestError; recovery: ManagedQuotaRecovery | null }> {
  if (!classifyManagedQuotaErrorCode(error.code)) return { error, recovery: null };
  try {
    const entitlement = await resolveEntitlementBundle(input.db, input.userId);
    const subject = await accountRefusalSubject(error.code, {
      db: input.db,
      userId: input.userId,
      planTier: entitlement.plan,
      subscription: entitlement.subscription,
    });
    return managedUsageRefusalFor(error, subject, {
      resetShown: input.resetShown === true,
      purchaseOffered: input.surface !== 'mobile',
    });
  } catch (lookupError) {
    logger.warn(
      { error: lookupError, code: error.code },
      '[usage-refusal] account lookup failed; keeping the ledger sentence',
    );
    return { error, recovery: null };
  }
}

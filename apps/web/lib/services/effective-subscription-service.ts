import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { requireBillingPlanTier } from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import { getPlanUsageBudgetCents } from '@/lib/server/managed-usage-policy';
import { resolveManagedUsagePeriod } from '@/lib/server/managed-usage-period';
import { CreditService } from '@/lib/services/credit-service';
import {
  isSeatBearingBillingPlan,
  listSeatedMembersFundedBy,
} from '@/lib/services/entitlement-resolution';
import { seatHolderPlanTier } from '@/lib/services/team-seat-entitlement';

// Entitlement itself resolves in `entitlement-resolution.ts`, the single entry
// point. This module keeps the seat ledger sweep and re-exports that surface so
// existing callers reach the same resolver.
export {
  ensureSeatMemberCreditAccount,
  isSeatBearingBillingPlan,
  resolveEffectiveSubscription,
  resolveEntitledPlanTier,
  resolveEntitlementBundle,
  usageAllowanceSubject,
  type EntitlementBundle,
  type EntitlementResolutionOptions,
  type EntitlementSource,
  type UsageAllowanceSubject,
} from '@/lib/services/entitlement-resolution';

export interface SeatMemberLedgerProvisioning {
  ownerUserId: string;
  subscriptionId: string;
  periodStart: Date;
  periodEnd: Date;
  catalogVersion?: number | null;
}

export async function provisionSeatMemberCreditAccounts(
  db: DatabaseAdapter,
  input: SeatMemberLedgerProvisioning,
): Promise<number> {
  const rows = await listSeatedMembersFundedBy(db, input.subscriptionId);

  const period = resolveManagedUsagePeriod({
    subscriptionPeriodStart: input.periodStart,
    subscriptionPeriodEnd: input.periodEnd,
  });

  let provisioned = 0;
  for (const row of rows) {
    const orgTier = requireBillingPlanTier(row.billing_plan_tier);
    if (!isSeatBearingBillingPlan(orgTier)) continue;
    const seatTier = seatHolderPlanTier(orgTier, row, input.periodEnd);
    const budgetCents = getPlanUsageBudgetCents(
      {
        tier: seatTier,
        catalogVersion: input.catalogVersion,
      },
      'monthly',
    );
    if (budgetCents <= 0) continue;

    try {
      await CreditService.getOrCreateAccount(
        row.user_id,
        input.subscriptionId,
        period.periodStart,
        period.periodEnd,
        budgetCents,
        db,
        input.catalogVersion,
      );
      provisioned += 1;
    } catch (error) {
      logger.error(
        { error, userId: row.user_id, organizationId: row.organization_id, planTier: seatTier },
        'Seat member usage ledger could not be provisioned during the credit sweep',
      );
    }
  }

  return provisioned;
}

import 'server-only';

import type { CouncilOverviewReply } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  billingPlanCapabilityPlanLabels,
  billingPlanCapabilityWireTiers,
  canUseBillingPlanCapability,
} from '@agiworkforce/types';

import { isAppError } from '@/lib/errors';
import { assertCapabilityAvailable } from '@/lib/feature-flags/capability-gate';
import { readCouncilPlanOpen, readCouncilReleased } from '@/lib/feature-flags/council-gate';
import type { FlagSubject } from '@/lib/feature-flags/evaluate-flags';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import { evaluateManagedComputeAccess } from '@/lib/services/managed-compute-access';
import { managedComputeAccessRefusalStatus } from '@/lib/services/managed-compute-refusal-status';
import { unattendedKillSwitchSubject } from '@/lib/services/scheduled-agent-executor';

type Unavailable = NonNullable<CouncilOverviewReply['unavailable']>;

export type CouncilAccess =
  | { allowed: true; planTier: string }
  | {
      allowed: false;
      planTier: string;
      reason: Unavailable['reason'];
      message: string;
      /** The code clients already turn into an upgrade offer or a plain notice. */
      code: string;
      status: number;
      requiredPlans?: string[];
    };

const LABEL = 'Council';

/**
 * Whether this person may start or go on with a council now. Asked before the
 * start, before a resume and at every step between, so a plan, a workspace rule
 * or a switch that changes while a council works applies to its next call.
 */
export async function readCouncilAccess(input: {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
  /** The request’s own facts where there is one; a background step has none. */
  subject?: (planTier: string) => FlagSubject;
}): Promise<CouncilAccess> {
  const { db, userId, organizationId } = input;
  const entitlement = await resolveEntitlementBundle(db, userId, {
    ...(organizationId ? { workspaceOrganizationId: organizationId } : {}),
    throwOnSeatLookupError: true,
  });
  const planTier = entitlement.plan;
  const refuse = (
    reason: Unavailable['reason'],
    message: string,
    code: string,
    status: number,
    requiredPlans?: string[],
  ): CouncilAccess => ({
    allowed: false,
    planTier,
    reason,
    message,
    code,
    status,
    ...(requiredPlans ? { requiredPlans } : {}),
  });

  const subject =
    input.subject?.(planTier) ??
    unattendedKillSwitchSubject({ userId, organizationId, plan: planTier });
  if (!(await readCouncilReleased(subject))) {
    return refuse('not_released', `${LABEL} is not available yet.`, 'council_not_released', 403);
  }
  if (!canUseBillingPlanCapability(planTier, 'council')) {
    return refuse(
      'plan',
      `${LABEL} is included in ${billingPlanCapabilityPlanLabels('council')}.`,
      'plan_upgrade_required',
      403,
      billingPlanCapabilityWireTiers('council'),
    );
  }
  if (!(await readCouncilPlanOpen(planTier))) {
    return refuse(
      'turned_off',
      `${LABEL} is turned off for your plan right now.`,
      'council_plan_closed',
      403,
    );
  }
  const decision = await evaluateManagedComputeAccess(
    db,
    userId,
    entitlement.subscription,
    'web',
    { organizationId },
    'council',
  );
  if (!decision.allowed) {
    return refuse(
      'workspace',
      decision.reason,
      decision.code,
      managedComputeAccessRefusalStatus(decision),
    );
  }
  try {
    await assertCapabilityAvailable(subject, 'canUseCouncil', LABEL, undefined, {
      failClosed: true,
    });
  } catch (error) {
    if (!isAppError(error)) throw error;
    return refuse('turned_off', error.message, 'council_turned_off', error.statusCode);
  }
  return { allowed: true, planTier };
}

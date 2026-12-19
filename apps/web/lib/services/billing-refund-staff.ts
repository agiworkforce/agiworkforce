import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { MICROUSD_PER_USD } from '@agiworkforce/types';

import type { StaffAuthResult } from '@/lib/auth-guards';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  assertTargetIsNotStaff,
  assertWithinAmountLimit,
  checkLimit,
  releaseLimit,
  type LimitedActor,
} from '@/lib/server/staff-limits';
import {
  RefundRequestRefusal,
  resolveOperatorRefundExposure,
  type OperatorRefundExposure,
} from '@/lib/services/billing-refund-service';

/**
 * The staff limits on a refund (D-2026-12-08-04): Finance refunds up to its
 * per-action limit and daily total, and the CEO decides the rest. One owner for
 * the console's refund route and the desk's refund review, so the two cannot
 * apply different rules.
 */

const MICROUSD_PER_CENT = MICROUSD_PER_USD / 100;
const REFUND_LIMIT_CURRENCY = 'usd';
export const NEEDS_THE_CEO = 'This refund needs the CEO.';

export function limitedActorOf(auth: StaffAuthResult): LimitedActor {
  return { userId: auth.userId, staff: auth.staff };
}

export function rethrowRefundRefusal(error: unknown): never {
  if (error instanceof RefundRequestRefusal) {
    if (error.status === 404) throw createError.notFound(error.message).asUserSafe();
    if (error.status === 409) throw createError.conflict(error.message).asUserSafe();
    throw createError.validation(error.message);
  }
  throw error;
}

/**
 * What a staff role may refund is a dollar limit per action and a daily total.
 * The amount and the account a refund would pay are read from the payment or
 * the request, never taken from the client: an omitted amount is the whole
 * refundable balance, and a payment in another currency has no dollar value to
 * compare, so both go to the CEO, as does a payment no account owns, since no
 * one can then be shown not to be the actor or a colleague. Nothing is counted
 * here; `refundWithinLimit` reserves the amount once the proof has been given.
 * The CEO is not limited (null).
 */
export async function resolveStaffRefundExposure(
  auth: StaffAuthResult,
  db: DatabaseAdapter,
  target:
    | { kind: 'charge'; chargeId: string; amountCents: number | null }
    | { kind: 'request'; requestId: string; amountCents: number | null },
): Promise<OperatorRefundExposure | null> {
  if (auth.staff.kind === 'platform_admin') return null;

  let exposure: OperatorRefundExposure;
  try {
    exposure = await resolveOperatorRefundExposure(db, target);
  } catch (error) {
    rethrowRefundRefusal(error);
  }

  if (exposure.currency.toLowerCase() !== REFUND_LIMIT_CURRENCY || !exposure.targetUserId) {
    throw createError.forbidden(NEEDS_THE_CEO).asUserSafe();
  }
  await assertTargetIsNotStaff(limitedActorOf(auth), exposure.targetUserId, db);
  // Nothing left to refund is not an amount: the billing service refuses it with its own reason.
  if (Number.isSafeInteger(exposure.minorUnits) && exposure.minorUnits > 0) {
    await assertWithinAmountLimit(
      {
        actor: limitedActorOf(auth),
        action: 'refund',
        quantity: exposure.minorUnits * MICROUSD_PER_CENT,
      },
      db,
    );
  }
  return exposure;
}

/**
 * Runs the refund after reserving its amount against the role's limits. A refund
 * that throws gives the reservation back only when `refundExists` shows Stripe
 * holds no refund for it: a failure after Stripe made the refund (the decision's
 * commit, say) moved money, so it stays counted, and when Stripe cannot be asked
 * the reservation stays too, so a limit is never undercounted. A refund the
 * service refuses (already refunded, no longer pending) made nothing and is given
 * back. Nothing left to refund is not counted; the service refuses it.
 */
export async function refundWithinLimit<T>(
  auth: StaffAuthResult,
  exposure: OperatorRefundExposure | null,
  work: () => Promise<T>,
  options: { refundExists?: () => Promise<boolean> } = {},
): Promise<T> {
  if (!exposure || !Number.isSafeInteger(exposure.minorUnits) || exposure.minorUnits <= 0) {
    return work();
  }
  const db = getNeonDb();
  const actor = limitedActorOf(auth);
  const decision = await checkLimit(
    { actor, action: 'refund', quantity: exposure.minorUnits * MICROUSD_PER_CENT },
    db,
  );
  try {
    return await work();
  } catch (error) {
    let madeAtStripe = false;
    if (!(error instanceof RefundRequestRefusal) && options.refundExists) {
      try {
        madeAtStripe = await options.refundExists();
      } catch (lookupError) {
        madeAtStripe = true;
        logger.error(
          { error: lookupError },
          'Could not ask Stripe whether a failed staff refund was made; its limit stays counted',
        );
      }
    }
    if (!madeAtStripe) {
      try {
        await releaseLimit(actor, decision, db);
      } catch (releaseError) {
        logger.error(
          { error: releaseError },
          'A failed staff refund could not give its limit back',
        );
      }
    }
    throw error;
  }
}

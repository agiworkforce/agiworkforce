import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { DEFAULT_TEAM_SEAT_TYPE, teamSeatPlanTier } from '@agiworkforce/types';
import { persistPurchasedSeatsOnOrganization } from '@/app/api/stripe-webhook/lib/seats';
import type { DevAccountSpec } from './catalog';

/** Buys the owner one Premium seat, as the seat webhook records it, and puts the owner on it. */
async function takePremiumSeat(
  db: DatabaseAdapter,
  account: DevAccountSpec,
  userId: string,
): Promise<void> {
  const outcome = await persistPurchasedSeatsOnOrganization(db, {
    ownerUserId: userId,
    seats: account.teamSeats as number,
    premiumSeats: 1,
    planTier: teamSeatPlanTier(DEFAULT_TEAM_SEAT_TYPE),
    stripeSubscriptionId: null,
    stripeCustomerId: null,
  });
  if (outcome !== 'persisted') {
    throw new Error(`${account.name} was not given its Premium seat: ${outcome}`);
  }
  await db.execute(
    `update public.organization_members
        set seat_type = 'premium', premium_paid_through = null
      where user_id = $1 and role = 'owner' and status = 'active'`,
    [userId],
  );
}

/** What an account holds beyond its plan: the kind of its seat, and whether it may be used at all. */
export async function provisionStanding(
  db: DatabaseAdapter,
  account: DevAccountSpec,
  userId: string,
): Promise<void> {
  if (account.premiumSeat) await takePremiumSeat(db, account, userId);
  await db.execute('update public.profiles set account_status = $2 where id = $1', [
    userId,
    account.suspended ? 'suspended' : 'active',
  ]);
}

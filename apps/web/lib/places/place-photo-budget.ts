import 'server-only';

import { randomUUID } from 'node:crypto';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { RateCardFeature } from '@agiworkforce/types';

import type { FundingClass } from '@/lib/billing/funding-class';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';
import {
  beginFreeTrialRequest,
  isFreePlanTier,
  settleFreeTrialRequest,
} from '@/lib/services/free-trial-service';

export const PLACE_PHOTO_FEATURE = 'places_photo' satisfies RateCardFeature;

/** Longer than the provider's own photo timeout, so a dropped fetch frees its hold soon after. */
const PLACE_PHOTO_LEASE_SECONDS = 60;

export interface PlacePhotoHold {
  /** Who funds the photo on the cost ledger; null outside the Free program. */
  fundingClass: FundingClass | null;
  /** False when the settlement could not be written; lease recovery then books the photo's cost. */
  settle(delivered: boolean): Promise<boolean>;
}

const NOT_HELD: PlacePhotoHold = { fundingClass: null, settle: () => Promise.resolve(true) };

/**
 * Holds one photo's price in a Free account's usage windows, and so in the
 * shared Free budget, before the provider is asked for it. A place card loads
 * its photos on requests of their own, outside the hold of the turn that found
 * the places, so nothing else counts them. Null when the windows or the budget
 * cannot cover the photo, which includes a turn still holding what was left.
 */
export async function holdPlacePhoto(input: {
  db: DatabaseAdapter;
  userId: string;
  provider: string;
  microusd: number;
  networkId: string | undefined;
}): Promise<PlacePhotoHold | null> {
  if (!isFreePlanTier(await resolveEntitledPlanTier(input.db, input.userId))) return NOT_HELD;
  const begun = await beginFreeTrialRequest({
    userId: input.userId,
    requestId: `${PLACE_PHOTO_FEATURE}:${randomUUID()}`,
    estimatedMicrousd: input.microusd,
    leaseSeconds: PLACE_PHOTO_LEASE_SECONDS,
    provider: input.provider,
    model: PLACE_PHOTO_FEATURE,
    feature: 'places',
    ...(input.networkId ? { networkId: input.networkId } : {}),
  });
  if (!begun.ok) return null;
  const { reservation } = begun;
  return {
    fundingClass: reservation.fundingClass ?? null,
    settle: async (delivered) => {
      const settledMicrousd = await settleFreeTrialRequest({
        reservation,
        outcome: delivered ? 'completed' : 'failed',
        cost: { tokenMicrousd: 0, toolMicrousd: delivered ? input.microusd : 0 },
      });
      return settledMicrousd !== null;
    },
  };
}

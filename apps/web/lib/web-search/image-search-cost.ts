import 'server-only';

import {
  chargeMicrousdForProviderCost,
  resolveFeatureRate,
  WEB_IMAGES_TOOL_NAME,
} from '@agiworkforce/types';

import type { PlacesSearchBilling } from '@/lib/places/places-cost';
import { logger } from '@/lib/logger';
import { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';
import {
  INCLUDED_SEARCH_ADMISSION,
  reserveSearchCharge,
  settleSearchCall,
  type SearchAdmission,
  type SearchChargeReservationOutcome,
} from '@/lib/web-search/search-budget';

export const IMAGE_SEARCH_FEATURE = 'web_search_images_perplexity';
const IMAGE_SEARCH_COST_SOURCE_PREFIX = 'image_search';

export type ImageSearchBilling = PlacesSearchBilling;

export function imageSearchMicrousdPerCall(): number {
  const rate = resolveFeatureRate(IMAGE_SEARCH_FEATURE);
  if (rate.overrideInvalid) {
    logger.error(
      { env: rate.overrideEnv },
      '[image-search] invalid unit price override; falling back to the published rate',
    );
  }
  return rate.providerCogsMicrousd ?? 0;
}

export function reserveImageSearchCharge(
  billing: ImageSearchBilling,
  call: { providerId: string; toolCallId: string },
): Promise<SearchChargeReservationOutcome> {
  if (billing.freeTrial) {
    return Promise.resolve<SearchChargeReservationOutcome>(
      billing.freeTrial.hold(imageSearchMicrousdPerCall(), 'image')
        ? { outcome: 'admitted', admission: INCLUDED_SEARCH_ADMISSION }
        : {
            outcome: 'refused',
            error: new ManagedUsageRequestError(
              'The Free usage window cannot cover this image search.',
              429,
              'free_trial_token_budget_reached',
            ),
          },
    );
  }
  return reserveSearchCharge({
    userId: billing.userId,
    organizationId: billing.organizationId ?? null,
    planTier: billing.planTier,
    requestId: billing.requestId,
    callRef: call.toolCallId,
    feature: IMAGE_SEARCH_FEATURE,
    provider: call.providerId,
    chargeMicrousd: chargeMicrousdForProviderCost(imageSearchMicrousdPerCall()),
    scope: 'images',
    ...(billing.attribution ? { attribution: billing.attribution } : {}),
    db: billing.db,
  });
}

/**
 * The run's own reported cost is what the provider bills, tokens included,
 * and it is billed even when the tool found nothing; the reader is charged
 * only for a strip they can see.
 */
export function settleImageSearchCall(
  billing: ImageSearchBilling,
  call: {
    admission: SearchAdmission;
    providerId: string;
    toolCallId: string;
    reached: boolean;
    reportedCostMicrousd: number | null;
    answered: boolean;
  },
): Promise<void> {
  const calls = call.reached ? 1 : 0;
  const providerCostMicrousd = call.reached
    ? (call.reportedCostMicrousd ?? imageSearchMicrousdPerCall())
    : 0;
  billing.freeTrial?.settle(imageSearchMicrousdPerCall(), providerCostMicrousd);
  return settleSearchCall({
    userId: billing.userId,
    organizationId: billing.organizationId ?? null,
    admission: call.admission,
    feature: IMAGE_SEARCH_FEATURE,
    provider: call.providerId,
    tool: WEB_IMAGES_TOOL_NAME,
    calls,
    providerCostMicrousd,
    charged: call.answered,
    delivered: call.answered,
    costRef: `${IMAGE_SEARCH_COST_SOURCE_PREFIX}:${call.toolCallId}`,
    taskRef: billing.turnRef,
    surface: billing.surface ?? null,
    ...(billing.attribution ? { attribution: billing.attribution } : {}),
    db: billing.db,
  });
}

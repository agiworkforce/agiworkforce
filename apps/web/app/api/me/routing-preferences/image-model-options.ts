import 'server-only';

import type { ImageModelPreferenceOption } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { imageModelPreferenceOptions } from '@/app/api/media/image/lib/image-model-choice';
import { readProviderTrainingOptOut } from '@/lib/server/provider-training-opt-out';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';

/** The image models this account may save, by the rules a generation applies. */
export async function imageModelOptionsForAccount(
  db: DatabaseAdapter,
  userId: string,
): Promise<ImageModelPreferenceOption[]> {
  const [entitlement, trainingOptOut] = await Promise.all([
    resolveEntitlementBundle(db, userId),
    readProviderTrainingOptOut(db, userId),
  ]);
  return imageModelPreferenceOptions({ planTier: entitlement.plan, trainingOptOut });
}

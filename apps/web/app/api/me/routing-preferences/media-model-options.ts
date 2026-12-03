import 'server-only';

import type { ImageModelPreferenceOption } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { readProviderTrainingOptOut } from '@/lib/server/provider-training-opt-out';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import { mediaModelPreferenceOptions } from '@/lib/services/media-model-preference-options';

export interface MediaModelOptionsForAccount {
  image: ImageModelPreferenceOption[];
  video: ImageModelPreferenceOption[];
}

/** The image and video models this account may save, by the rules a generation applies. */
export async function mediaModelOptionsForAccount(
  db: DatabaseAdapter,
  userId: string,
): Promise<MediaModelOptionsForAccount> {
  const [entitlement, trainingOptOut] = await Promise.all([
    resolveEntitlementBundle(db, userId),
    readProviderTrainingOptOut(db, userId),
  ]);
  const shared = { planTier: entitlement.plan, trainingOptOut };
  return {
    image: mediaModelPreferenceOptions({ kind: 'image', ...shared }),
    video: mediaModelPreferenceOptions({ kind: 'video', ...shared }),
  };
}

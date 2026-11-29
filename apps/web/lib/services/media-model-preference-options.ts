import 'server-only';

import type { ImageModelPreferenceOption } from '@agiworkforce/cloud-contracts';
import { providerKeepsInputsOutOfTraining } from '@agiworkforce/model-registry';
import {
  billingPlanCapabilityUpgradeMessage,
  canUseBillingPlanCapability,
} from '@agiworkforce/types';
import {
  MODEL_MAY_TRAIN_MESSAGE,
  modelKeepsInputsOutOfTraining,
} from '@/lib/server/provider-training-opt-out';
import { resolveMediaModelAvailability } from '@/lib/services/media-model-availability-service';

const UNAVAILABLE_REASON = "This model isn't available right now.";

const CAPABILITY_BY_KIND = {
  image: 'image_generation',
  video: 'video_generation',
} as const;

/**
 * The image or video models Settings offers, by the rules a generation
 * applies: the plan's media capability, this deployment's admission of the
 * model (keys, storage, adapter, release) and the account's no-training
 * choice. The workspace model policy is checked when media is made, against
 * the model it would run on.
 */
export function mediaModelPreferenceOptions(input: {
  kind: 'image' | 'video';
  planTier: string | null | undefined;
  trainingOptOut: boolean;
}): ImageModelPreferenceOption[] {
  const capability = CAPABILITY_BY_KIND[input.kind];
  const planAllows = canUseBillingPlanCapability(input.planTier, capability);
  return resolveMediaModelAvailability()
    .models.filter((model) => model.kind === input.kind)
    .map((model) => {
      const reason = !planAllows
        ? billingPlanCapabilityUpgradeMessage(capability)
        : model.state !== 'enabled'
          ? UNAVAILABLE_REASON
          : input.trainingOptOut &&
              !(
                modelKeepsInputsOutOfTraining(model.model_id) &&
                providerKeepsInputsOutOfTraining(model.provider)
              )
            ? MODEL_MAY_TRAIN_MESSAGE
            : undefined;
      return {
        model_id: model.model_id,
        name: model.name,
        runnable: reason === undefined,
        ...(reason ? { reason } : {}),
      };
    });
}

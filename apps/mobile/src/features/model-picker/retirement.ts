import { describeRetiredModel, type ModelMetadata } from '@agiworkforce/types';
import { canAccessCloudModelForTier } from '@/src/features/model-picker/service';

const RETIREMENT_WARNING_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

function formatDay(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function upcomingRetirementLabel(
  metadata: Pick<ModelMetadata, 'deprecation_date'> | null | undefined,
  now: number = Date.now(),
): string | null {
  if (!metadata?.deprecation_date) return null;
  const retiresAt = Date.parse(metadata.deprecation_date);
  if (Number.isNaN(retiresAt)) return null;
  const daysUntil = (retiresAt - now) / DAY_MS;
  if (daysUntil <= 0 || daysUntil > RETIREMENT_WARNING_DAYS) return null;
  return `Retires ${formatDay(retiresAt)}`;
}

/** The shared one-line notice, naming the successor only when this plan can pick it. */
export function retiredModelNotice(
  modelId: string | null | undefined,
  subscriptionTier: string | null | undefined,
): string | null {
  return (
    describeRetiredModel(modelId, (successorId) =>
      canAccessCloudModelForTier(successorId, subscriptionTier ?? 'free'),
    )?.text ?? null
  );
}

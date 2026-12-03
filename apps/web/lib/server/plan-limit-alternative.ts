import 'server-only';

import { getModelMetadataById } from '@agiworkforce/types';
import { buildCatalogueEntries } from '@/lib/server/model-catalogue';

/**
 * `open_weight`: the proprietary share is spent, so only an open model the plan
 * includes is offered; with none, nothing is. `free_pool`: a zero-cost model.
 */
export type PlanLimitAlternativeKind = 'open_weight' | 'free_pool';

export async function resolvePlanLimitAlternativeModel(input: {
  planTier: string;
  refusedModelId: string;
  kind: PlanLimitAlternativeKind;
}): Promise<string | null> {
  const entries = await buildCatalogueEntries(input.planTier);
  if (!entries.some((entry) => entry.id === input.refusedModelId)) return null;
  const eligible = entries.filter(
    (entry) =>
      entry.id !== input.refusedModelId &&
      entry.admitted &&
      entry.availability === 'live' &&
      !entry.temporarilyUnavailable &&
      entry.requiresEnvironment === null &&
      !entry.isRouter &&
      (input.kind === 'open_weight' ? entry.openWeight : entry.freePool),
  );
  const developer = getModelMetadataById(input.refusedModelId)?.developer;
  return (eligible.find((entry) => entry.developer === developer) ?? eligible[0])?.id ?? null;
}

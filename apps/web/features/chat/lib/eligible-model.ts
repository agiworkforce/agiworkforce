import { getModelMetadataById, getModelRegistryFacts, isFlagshipModel } from '@agiworkforce/types';
import type { ModelCatalogueEntry } from '@/app/api/models/catalogue/route';

export interface EligibleModel {
  id: string;
  name: string;
}

function isRouterModel(modelId: string): boolean {
  return getModelRegistryFacts(modelId)?.isRouter === true;
}

export function pickStandardModel(
  options: readonly EligibleModel[],
  currentModelId: string | undefined,
): EligibleModel | null {
  const standard = options.filter(
    (option) =>
      option.id !== currentModelId && !isFlagshipModel(option.id) && !isRouterModel(option.id),
  );
  const developer = currentModelId ? getModelMetadataById(currentModelId)?.developer : undefined;
  const pick =
    (developer
      ? standard.find((option) => getModelMetadataById(option.id)?.developer === developer)
      : undefined) ?? standard[0];
  return pick ? { id: pick.id, name: pick.name } : null;
}

/**
 * The model the server named as able to answer now, if the picker offers it.
 * The server checked that it fits the usage left; a local guess has not.
 */
export function serverAlternative(
  options: readonly EligibleModel[],
  alternativeModelId: string | undefined,
): EligibleModel | null {
  if (!alternativeModelId) return null;
  const option = options.find((entry) => entry.id === alternativeModelId);
  return option ? { id: option.id, name: option.name } : null;
}

export function pickFreePoolModel(
  entries: readonly ModelCatalogueEntry[],
  currentModelId: string,
): EligibleModel | null {
  const pick = entries.find(
    (entry) =>
      entry.freePool &&
      entry.id !== currentModelId &&
      entry.admitted &&
      entry.availability === 'live' &&
      !entry.temporarilyUnavailable &&
      entry.requiresEnvironment === null,
  );
  return pick ? { id: pick.id, name: pick.displayName } : null;
}

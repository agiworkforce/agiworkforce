import { getModelMetadataById, getPickerModelTier } from './model-catalog';

/**
 * The quick filters of the model picker, the same on every surface (AGI Mobile introduced them): a
 * filter narrows the list to models that answer instantly, cost the least, read images, or read
 * documents. Each rule reads the generated catalog, never a provider name.
 */
export const MODEL_PICKER_FILTER_IDS = ['instant', 'economy', 'images', 'files'] as const;
export type ModelPickerFilterId = (typeof MODEL_PICKER_FILTER_IDS)[number];

export const MODEL_PICKER_FILTER_LABEL: Readonly<Record<ModelPickerFilterId, string>> =
  Object.freeze({
    instant: 'Instant',
    economy: 'Economy',
    images: 'Images',
    files: 'Files',
  });

export function modelMatchesPickerFilter(modelId: string, filter: ModelPickerFilterId): boolean {
  const metadata = getModelMetadataById(modelId);
  switch (filter) {
    case 'instant':
      return metadata?.speed === 'very-fast';
    case 'economy':
      return metadata !== undefined && getPickerModelTier(modelId) === 'economy';
    case 'images':
      return metadata?.capabilities.vision === true;
    case 'files':
      return (
        metadata?.documentInput !== undefined || (metadata?.inputModalities ?? []).includes('pdf')
      );
  }
}

export function modelMatchesPickerFilters(
  modelId: string,
  active: readonly ModelPickerFilterId[],
): boolean {
  return active.every((filter) => modelMatchesPickerFilter(modelId, filter));
}

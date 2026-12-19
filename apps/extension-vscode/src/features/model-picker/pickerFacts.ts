import {
  MODEL_PICKER_FILTER_IDS,
  modelMatchesPickerFilter,
  type ModelPickerFilterId,
} from '@agiworkforce/types';
import { providerMarkPath } from '@agiworkforce/unified-chat/provider-marks';
import { getModelProviderInfo } from './modelConstants';

/** What the sidebar's model picker needs to group a model under its provider and filter it. */
export interface PickerModelFacts {
  providerKey: string;
  providerLabel: string;
  /** The quick filters the model passes, decided once in `@agiworkforce/types`. */
  filters: ModelPickerFilterId[];
  /** SVG path data of the provider's mark on a 24 by 24 grid, when the provider has one. */
  mark?: string;
}

export function pickerModelFacts(modelId: string): PickerModelFacts {
  const info = getModelProviderInfo(modelId);
  const providerKey = info.providerId ?? info.providerLabel;
  const mark = providerMarkPath(info.providerId);
  return {
    providerKey,
    providerLabel: info.providerLabel,
    filters: MODEL_PICKER_FILTER_IDS.filter((filter) => modelMatchesPickerFilter(modelId, filter)),
    ...(mark === undefined ? {} : { mark }),
  };
}

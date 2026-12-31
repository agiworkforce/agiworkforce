import { getModelMetadataById } from '@agiworkforce/types';

export interface AgiTaskModelSummary {
  id: string;
  name: string;
  supportsTools: boolean;
}

export interface AgiTaskModelEligibility {
  eligible: boolean;
  reason?: string;
}

export function getAgiTaskModelEligibility(
  model: AgiTaskModelSummary | null | undefined,
): AgiTaskModelEligibility {
  if (!model) {
    return {
      eligible: false,
      reason: 'Choose a model that can run Tasks. Project chat still works.',
    };
  }

  const capabilities = getModelMetadataById(model.id)?.capabilities;
  if (capabilities?.agentic === true && capabilities.tools === true) {
    return { eligible: true };
  }

  return {
    eligible: false,
    reason: model.supportsTools
      ? `${model.name} can't run Tasks yet. Choose another model. Project chat still works.`
      : `${model.name} can't run Tasks yet. Project chat still works.`,
  };
}

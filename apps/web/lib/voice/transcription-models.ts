import {
  getModelMetadataById,
  getModels,
  isModelLive,
  type ModelMetadata,
} from '@agiworkforce/types';

const TRANSCRIPTION_PROVIDER = 'openai';

function isServed(model: ModelMetadata): boolean {
  return (
    model.modelType === 'stt' &&
    model.provider === TRANSCRIPTION_PROVIDER &&
    model.status !== 'deprecated' &&
    isModelLive(model)
  );
}

/** The model when the transcription route can run it, else null. */
export function servedTranscriptionModel(modelId: string | null | undefined): ModelMetadata | null {
  const model = getModelMetadataById(modelId);
  return model && isServed(model) ? model : null;
}

/** Every model the transcription route can run today. */
export function servedTranscriptionModels(): ModelMetadata[] {
  return getModels({ modelTypes: ['stt'] }).filter(isServed);
}

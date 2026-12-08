import {
  getModelMetadataById,
  getProviderDisplayLabel,
  getRoutingSlotModel,
} from '@agiworkforce/types';

const GENERIC_VOICE_DESTINATION = 'the voice provider';

/**
 * Who receives the audio of a live session: the provider of the model the
 * `voice_live` routing slot names, which is the model the session route opens
 * with, so a promoted slot changes the disclosure with the route.
 */
export function liveVoiceDestinationLabel(): string {
  const provider = getModelMetadataById(getRoutingSlotModel('voice_live'))?.provider;
  return provider ? getProviderDisplayLabel(provider) : GENERIC_VOICE_DESTINATION;
}

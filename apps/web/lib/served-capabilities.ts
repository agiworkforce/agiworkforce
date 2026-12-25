import {
  billingPlanCapabilityPlanLabels,
  findRoutingSlotModel,
  getModels,
  isExecutableImageModel,
  isExecutableVideoModel,
  type DeclaredRoutingSlot,
  type ModelMetadata,
} from '@agiworkforce/types';

/** What a public page may say about anything that needs a media model. */
export type ServedCapability = 'image' | 'video' | 'voice' | 'dictation' | 'read_aloud';

/**
 * `automatic`: the catalog names the model. `pick`: it names none, but the person can choose one.
 * `none`: no model does this today.
 */
export type CapabilityService = 'automatic' | 'pick' | 'none';

const SLOT = {
  image: 'image_generation',
  video: 'video_generation',
  voice: 'voice_live',
  dictation: 'voice_transcription',
  read_aloud: 'voice_speech',
} as const satisfies Record<ServedCapability, DeclaredRoutingSlot>;

const NOUN = {
  image: 'image model',
  video: 'video model',
  voice: 'voice model',
  dictation: 'dictation model',
  read_aloud: 'speech model',
} as const satisfies Record<ServedCapability, string>;

/**
 * The models a person can choose by hand, by the test the composer's own menu applies. The product
 * has no such menu for speech, so speech is served by its slot or not at all.
 */
export function pickableModels(capability: ServedCapability): readonly ModelMetadata[] {
  if (capability === 'image') {
    return getModels({ modelTypes: ['image'] }).filter(isExecutableImageModel);
  }
  if (capability === 'video') {
    return getModels({ modelTypes: ['video'] }).filter(isExecutableVideoModel);
  }
  return [];
}

export function capabilityService(capability: ServedCapability): CapabilityService {
  if (findRoutingSlotModel(SLOT[capability]) !== null) return 'automatic';
  return pickableModels(capability).length > 0 ? 'pick' : 'none';
}

export const NOT_AVAILABLE_LABEL = 'Not available at the moment';

/** The one line that belongs beside a claim, or null while the claim stands on its own. */
export function capabilityNote(capability: ServedCapability): string | null {
  switch (capabilityService(capability)) {
    case 'automatic':
      return null;
    case 'pick':
      return `You choose the ${NOUN[capability]} yourself. Automatic does not choose one.`;
    case 'none':
      return `${NOT_AVAILABLE_LABEL}: no ${NOUN[capability]} is offered.`;
  }
}

/** Whose voice reads a reply out. Without a speech model the text stays on the device. */
export function readAloudNote(): string {
  return capabilityService('read_aloud') === 'none'
    ? 'Read message aloud uses your device’s own voice.'
    : 'Read message aloud uses a cloud voice, and your device’s own voice when the cloud one cannot play.';
}

/** Which plans include making pictures or video, with what is true beside it. */
export function mediaPlansSentence(capability: 'image' | 'video'): string {
  const plans = billingPlanCapabilityPlanLabels(`${capability}_generation`);
  const name = capability === 'image' ? 'Image generation' : 'Video generation';
  const note = capabilityNote(capability);
  return `${name} is included on ${plans} plans.${note ? ` ${note}` : ''}`;
}

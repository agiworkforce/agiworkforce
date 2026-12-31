import { AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS } from '@agiworkforce/compliance';
import { automaticModelChoices, type RoutingTaskType } from '@agiworkforce/routing';
import {
  getModels,
  isExecutableImageModel,
  isExecutableVideoModel,
  isModelLive,
} from '@agiworkforce/types';

import { servedTranscriptionModels } from '@/lib/voice/transcription-models';
import { DEFAULT_WEB_SEARCH_MODE, WEB_SEARCH_MODES } from '@/lib/web-search/web-search-modes';

/** The choice that leaves a job to the model catalog. */
export const SERVICE_AUTOMATIC = 'automatic';

export const SERVICE_SEARCH_KEYS = {
  chat: 'service_web_search',
  research: 'service_research_search',
} as const;

export type SearchUse = keyof typeof SERVICE_SEARCH_KEYS;

export const SERVICE_MEDIA_KEYS = {
  image: 'service_image_model',
  video: 'service_video_model',
  transcription: 'service_transcription_model',
} as const;

export type ServiceMedia = keyof typeof SERVICE_MEDIA_KEYS;

/** The kinds of chat work Auto tells apart, and the routing tasks each one covers. */
export const SERVICE_CHAT_JOBS = {
  service_chat_everyday: ['simple_chat', 'general', 'creative_writing'],
  service_chat_hard: ['reasoning'],
  service_chat_coding: ['coding'],
  service_chat_agents: ['agentic'],
  service_chat_files: ['multimodal', 'long_context'],
  service_chat_research: ['research'],
} as const satisfies Record<string, readonly RoutingTaskType[]>;

export type ServiceChatKey = keyof typeof SERVICE_CHAT_JOBS;

export type ServiceSettingKey =
  | (typeof SERVICE_SEARCH_KEYS)[SearchUse]
  | (typeof SERVICE_MEDIA_KEYS)[ServiceMedia]
  | ServiceChatKey;

export const SERVICE_SEARCH_OPTIONS: readonly string[] = WEB_SEARCH_MODES.map((mode) => mode.id);
export const SERVICE_SEARCH_DEFAULT: string = DEFAULT_WEB_SEARCH_MODE.id;

/** Deep Research may also leave the search to the company whose model does the research. */
export const SERVICE_SEARCH_PROVIDER_OWN = 'provider-own';
export const SERVICE_RESEARCH_SEARCH_OPTIONS: readonly string[] = [
  ...SERVICE_SEARCH_OPTIONS,
  SERVICE_SEARCH_PROVIDER_OWN,
];

const MEDIA_MODEL_IDS: Readonly<Record<ServiceMedia, readonly string[]>> = {
  image: getModels({ modelTypes: ['image'] })
    .filter((model) => isExecutableImageModel(model) && isModelLive(model))
    .map((model) => model.id),
  video: getModels({ modelTypes: ['video'] })
    .filter((model) => isExecutableVideoModel(model) && isModelLive(model))
    .map((model) => model.id),
  transcription: servedTranscriptionModels().map((model) => model.id),
};

export function serviceMediaOptions(media: ServiceMedia): readonly string[] {
  return [SERVICE_AUTOMATIC, ...MEDIA_MODEL_IDS[media]];
}

/** Each family Auto may put first for a paid plan, never a provider a person must turn on by name. */
export const SERVICE_CHAT_CHOICES = automaticModelChoices(AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS);

export const SERVICE_CHAT_OPTIONS: readonly string[] = [
  SERVICE_AUTOMATIC,
  ...SERVICE_CHAT_CHOICES.map((choice) => choice.family),
];

const SERVICE_KEYS: ReadonlySet<string> = new Set<ServiceSettingKey>([
  ...Object.values(SERVICE_SEARCH_KEYS),
  ...Object.values(SERVICE_MEDIA_KEYS),
  ...(Object.keys(SERVICE_CHAT_JOBS) as ServiceChatKey[]),
]);

export function isServiceSettingKey(key: string): key is ServiceSettingKey {
  return SERVICE_KEYS.has(key);
}

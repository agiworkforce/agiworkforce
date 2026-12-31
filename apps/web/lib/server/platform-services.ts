import 'server-only';

import { isAutoModeModelId } from '@agiworkforce/types';
import { preferredSlotsForFamily, type RoutingTaskType } from '@agiworkforce/routing';

import {
  SERVICE_AUTOMATIC,
  SERVICE_CHAT_JOBS,
  SERVICE_MEDIA_KEYS,
  SERVICE_SEARCH_KEYS,
  SERVICE_SEARCH_PROVIDER_OWN,
  type SearchUse,
  type ServiceChatKey,
  type ServiceMedia,
} from '@/features/admin/lib/platform-service-options';
import { peekSetting, readSetting } from '@/lib/server/settings-registry';
import { isFreePlanTier } from '@/lib/services/free-trial-service';
import { webSearchMode, type WebSearchMode } from '@/lib/web-search/web-search-modes';

/**
 * Which service does each job, as chosen in the founder's console. Every reader falls back to
 * the catalog's own choice, so an unreadable settings store changes nothing for a person.
 * Design: docs/architecture/switchable-services.md.
 */

export async function webSearchModeFor(use: SearchUse): Promise<WebSearchMode> {
  return webSearchMode(await readSetting(SERVICE_SEARCH_KEYS[use]));
}

/**
 * Whether a research run searches with the platform's own tool. Otherwise the company whose
 * model does the research searches itself, at that company's price for each search.
 */
export async function researchUsesPlatformSearch(): Promise<boolean> {
  return (await readSetting(SERVICE_SEARCH_KEYS.research)) !== SERVICE_SEARCH_PROVIDER_OWN;
}

function modelOf(choice: string): string | null {
  return choice === SERVICE_AUTOMATIC ? null : choice;
}

/** The model chosen for a media job, or null while the catalog's routing slot decides. */
export async function chosenMediaModel(media: ServiceMedia): Promise<string | null> {
  return modelOf(await readSetting(SERVICE_MEDIA_KEYS[media]));
}

/** The same choice as last read here, for a tool description or label built without waiting. */
export function lastKnownMediaModel(media: ServiceMedia): string | null {
  return modelOf(peekSetting(SERVICE_MEDIA_KEYS[media]));
}

const CHAT_KEY_BY_TASK: ReadonlyMap<RoutingTaskType, ServiceChatKey> = new Map(
  Object.entries(SERVICE_CHAT_JOBS).flatMap(([key, tasks]) =>
    tasks.map((task): [RoutingTaskType, ServiceChatKey] => [task, key as ServiceChatKey]),
  ),
);

/**
 * The slots Auto should consider first for this task, or none. A model a person named is never
 * touched, and Free keeps the one model its public pages name: the choice in the console speaks
 * only for people on a paid plan who left the choice to Auto.
 */
export async function chosenSlotsForAuto(
  selection: string,
  taskType: RoutingTaskType,
  planTier: string | null | undefined,
): Promise<readonly string[] | undefined> {
  if (!isAutoModeModelId(selection) || isFreePlanTier(planTier)) return undefined;
  const key = CHAT_KEY_BY_TASK.get(taskType);
  if (!key) return undefined;
  const slots = preferredSlotsForFamily(await readSetting(key));
  return slots.length > 0 ? slots : undefined;
}

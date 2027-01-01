import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDefaultAutoRoutingProfile } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

const stored = vi.hoisted(() => ({ values: new Map<string, string>() }));
vi.mock('@/lib/server/settings-registry', async () => {
  const { settingDefinition } = await import('@/features/admin/lib/settings-definitions');
  const read = (key: string) => stored.values.get(key) ?? settingDefinition(key)?.default;
  return { readSetting: async (key: string) => read(key), peekSetting: read };
});

import {
  SERVICE_AUTOMATIC,
  SERVICE_CHAT_CHOICES,
  SERVICE_CHAT_JOBS,
  SERVICE_SEARCH_PROVIDER_OWN,
  serviceMediaOptions,
} from '@/features/admin/lib/platform-service-options';
import { DEFAULT_WEB_SEARCH_MODE, WEB_SEARCH_MODES } from '@/lib/web-search/web-search-modes';
import {
  chosenMediaModel,
  chosenSlotsForAuto,
  lastKnownMediaModel,
  researchUsesPlatformSearch,
  webSearchModeFor,
} from './platform-services';

const AUTO = getDefaultAutoRoutingProfile().id;
const CHOICE = SERVICE_CHAT_CHOICES[SERVICE_CHAT_CHOICES.length - 1]!;

beforeEach(() => stored.values.clear());

describe('the search each job uses', () => {
  it('is the first, cheapest mode until another is chosen, and each job is chosen apart', async () => {
    expect(await webSearchModeFor('chat')).toBe(DEFAULT_WEB_SEARCH_MODE);
    const other = WEB_SEARCH_MODES[1]!;
    stored.values.set('service_web_search', other.id);
    expect(await webSearchModeFor('chat')).toBe(other);
    expect(await webSearchModeFor('research')).toBe(DEFAULT_WEB_SEARCH_MODE);
  });

  it('leaves research to the model company only when that is chosen', async () => {
    expect(await researchUsesPlatformSearch()).toBe(true);
    stored.values.set('service_research_search', SERVICE_SEARCH_PROVIDER_OWN);
    expect(await researchUsesPlatformSearch()).toBe(false);
  });
});

describe('the model behind Automatic for pictures, video and speech', () => {
  it('is the catalog’s own while nothing is chosen, and the chosen one after', async () => {
    expect(await chosenMediaModel('image')).toBeNull();
    const model = serviceMediaOptions('image').find((option) => option !== SERVICE_AUTOMATIC)!;
    stored.values.set('service_image_model', model);
    expect(await chosenMediaModel('image')).toBe(model);
    expect(lastKnownMediaModel('image')).toBe(model);
    expect(await chosenMediaModel('video')).toBeNull();
  });
});

describe('what Auto tries first', () => {
  it('changes nothing while nothing is chosen', async () => {
    for (const tasks of Object.values(SERVICE_CHAT_JOBS)) {
      for (const task of tasks) {
        expect(await chosenSlotsForAuto(AUTO, task, 'premium')).toBeUndefined();
      }
    }
  });

  it('is the chosen model for that kind of work and no other', async () => {
    stored.values.set('service_chat_coding', CHOICE.family);
    expect(await chosenSlotsForAuto(AUTO, 'coding', 'premium')).toEqual(CHOICE.slots);
    expect(await chosenSlotsForAuto(AUTO, 'general', 'premium')).toBeUndefined();
  });

  it('never touches a model a person named, nor the Free plan', async () => {
    stored.values.set('service_chat_everyday', CHOICE.family);
    expect(await chosenSlotsForAuto(CHOICE.modelKey, 'general', 'premium')).toBeUndefined();
    expect(await chosenSlotsForAuto(AUTO, 'general', 'free')).toBeUndefined();
    expect(await chosenSlotsForAuto(AUTO, 'general', 'premium')).toEqual(CHOICE.slots);
  });
});

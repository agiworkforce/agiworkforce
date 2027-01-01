import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS } from '@agiworkforce/compliance';
import { getModelMetadataById } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

import {
  SERVICE_AUTOMATIC,
  SERVICE_CHAT_CHOICES,
  isServiceSettingKey,
} from '@/features/admin/lib/platform-service-options';
import { SETTING_DEFINITIONS, settingDefinition } from '@/features/admin/lib/settings-definitions';
import { serviceChoices } from './platform-service-choices';

const SERVICES = SETTING_DEFINITIONS.filter((definition) => definition.area === 'services');
const KEYS = ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GOOGLE_API_KEY', 'PERPLEXITY_API_KEY'];

function choicesOf(key: string) {
  const definition = settingDefinition(key);
  if (definition?.type !== 'enum') throw new Error(`${key} is not a choice`);
  return serviceChoices(key, definition.options)!;
}

beforeEach(() => {
  for (const key of KEYS) vi.stubEnv(key, 'test-key');
});
afterEach(() => vi.unstubAllEnvs());

describe('what the console offers for each service', () => {
  it('names every option of every service once', () => {
    expect(SERVICES.length).toBeGreaterThan(0);
    for (const definition of SERVICES) {
      if (definition.type !== 'enum') throw new Error(`${definition.key} is not a choice`);
      expect(isServiceSettingKey(definition.key), definition.key).toBe(true);
      const choices = choicesOf(definition.key);
      expect(choices.map((choice) => choice.value).sort(), definition.key).toEqual(
        [...definition.options].sort(),
      );
      expect(new Set(choices.map((choice) => choice.name)).size, definition.key).toBe(
        choices.length,
      );
    }
  });

  it('shows what one search costs us, the cheapest first', () => {
    expect(choicesOf('service_web_search').map((choice) => choice.cost)).toEqual([
      '0.1¢ a search',
      '0.5¢ a search',
    ]);
    expect(choicesOf('service_research_search').at(-1)?.cost).toBe('1¢ to 1.4¢ a search');
  });

  it('shows a price for every chat model, and the model the usual choice means today', () => {
    for (const choice of choicesOf('service_chat_everyday')) {
      expect(choice.cost, choice.name).toMatch(/^[\d.]+¢ an answer$/);
    }
    expect(choicesOf('service_chat_everyday')[0]).toMatchObject({
      value: SERVICE_AUTOMATIC,
      name: expect.stringMatching(/^Usual choice, now /),
    });
  });

  it('lists the models of a job from the cheapest to the dearest, after the usual choice', () => {
    for (const definition of SERVICES) {
      const [first, ...models] = choicesOf(definition.key);
      if (first!.value !== SERVICE_AUTOMATIC) continue;
      const costs = models.flatMap((choice) =>
        choice.cost ? [Number.parseFloat(choice.cost)] : [],
      );
      expect(costs, definition.key).toEqual([...costs].sort((a, b) => a - b));
    }
  });

  it('never offers Auto a provider each person must turn on by name', () => {
    expect(SERVICE_CHAT_CHOICES.length).toBeGreaterThan(1);
    for (const choice of SERVICE_CHAT_CHOICES) {
      const provider = getModelMetadataById(choice.modelKey)?.provider ?? '';
      expect(AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS.has(provider), choice.family).toBe(false);
    }
  });

  it('says which choices cannot run because this server has no key for them', () => {
    vi.stubEnv('PERPLEXITY_API_KEY', '');
    expect(choicesOf('service_web_search').map((choice) => choice.unavailable)).toEqual([
      'needs a key on this server',
      'needs a key on this server',
    ]);
  });

  it('answers nothing for a setting that is not a service', () => {
    expect(serviceChoices('council_plans', [])).toBeNull();
  });
});

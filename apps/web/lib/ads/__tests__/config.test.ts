import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../classifier', () => ({ ADS_CLASSIFIER_HARD_INPUT_CHARS: 8_000 }));

import { AD_CLIENT_BUDGET_DEFAULT_MS } from '../constants';
import {
  ADS_CONFIG_DEFAULTS,
  ADS_CONFIG_ENV_KEYS,
  describeAdsConfig,
  readAdsConfig,
} from '../config';

const NONE = {
  maxAdsPerDay: undefined,
  maxAdsPerConversation: undefined,
  minAnswersBetweenAds: undefined,
  decisionFreshnessMs: undefined,
  decisionDeadlineMs: undefined,
  clientBudgetMs: undefined,
  classifierInputChars: undefined,
};

describe('readAdsConfig', () => {
  it('starts from the typed defaults', () => {
    expect(readAdsConfig(NONE)).toEqual(ADS_CONFIG_DEFAULTS);
  });

  it('lets each key override its own value', () => {
    expect(
      readAdsConfig({
        ...NONE,
        maxAdsPerDay: '1',
        decisionDeadlineMs: '1500',
        minAnswersBetweenAds: '0',
      }),
    ).toEqual({
      ...ADS_CONFIG_DEFAULTS,
      maxAdsPerDay: 1,
      decisionDeadlineMs: 1500,
      minAnswersBetweenAds: 0,
    });
  });

  it('drops a value that is out of bounds or not a number, and keeps the good ones', () => {
    expect(
      readAdsConfig({
        ...NONE,
        maxAdsPerDay: '9999',
        maxAdsPerConversation: 'many',
        decisionDeadlineMs: '2000',
      }),
    ).toEqual({ ...ADS_CONFIG_DEFAULTS, decisionDeadlineMs: 2000 });
  });

  it('treats blank values as unset', () => {
    expect(readAdsConfig({ ...NONE, maxAdsPerDay: '  ' })).toEqual(ADS_CONFIG_DEFAULTS);
  });

  it('keeps the classifier input size under the classifier ceiling, by default and as an override', () => {
    expect(ADS_CONFIG_DEFAULTS.classifierInputChars).toBeLessThanOrEqual(8_000);
    expect(readAdsConfig({ ...NONE, classifierInputChars: '8000' }).classifierInputChars).toBe(
      8_000,
    );
    expect(readAdsConfig({ ...NONE, classifierInputChars: '8001' }).classifierInputChars).toBe(
      ADS_CONFIG_DEFAULTS.classifierInputChars,
    );
  });

  it('starts the client budget from the constant the browser reads, so the two cannot drift', () => {
    expect(ADS_CONFIG_DEFAULTS.clientBudgetMs).toBe(AD_CLIENT_BUDGET_DEFAULT_MS);
  });

  it('keeps the client budget above the server deadline by default', () => {
    expect(ADS_CONFIG_DEFAULTS.clientBudgetMs).toBeGreaterThan(
      ADS_CONFIG_DEFAULTS.decisionDeadlineMs,
    );
  });
});

describe('describeAdsConfig', () => {
  const byKey = (entries: ReturnType<typeof describeAdsConfig>) =>
    Object.fromEntries(entries.map((entry) => [entry.key, entry]));

  afterEach(() => vi.unstubAllEnvs());

  it('lists every cap with its default and says nothing overrides it', () => {
    const entries = describeAdsConfig(NONE);

    expect(entries.map((entry) => entry.key).sort()).toEqual(
      Object.keys(ADS_CONFIG_DEFAULTS).sort(),
    );
    expect(byKey(entries)['maxAdsPerDay']).toMatchObject({
      value: ADS_CONFIG_DEFAULTS.maxAdsPerDay,
      default: ADS_CONFIG_DEFAULTS.maxAdsPerDay,
      source: 'default',
      envKey: 'ADS_MAX_PER_DAY',
    });
  });

  it('says where an override comes from, and when a set key was refused', () => {
    const entries = byKey(
      describeAdsConfig({ ...NONE, maxAdsPerDay: '1', maxAdsPerConversation: 'many' }),
    );

    expect(entries['maxAdsPerDay']).toMatchObject({ value: 1, source: 'environment' });
    expect(entries['maxAdsPerConversation']).toMatchObject({
      value: ADS_CONFIG_DEFAULTS.maxAdsPerConversation,
      source: 'environment_rejected',
    });
  });

  it('reports the client budget as built in, because the browser reads no environment key', () => {
    expect(
      byKey(describeAdsConfig({ ...NONE, clientBudgetMs: '9000' }))['clientBudgetMs'],
    ).toMatchObject({
      value: ADS_CONFIG_DEFAULTS.clientBudgetMs,
      source: 'build',
    });
  });

  it('names the environment key each value is read from', () => {
    for (const key of Object.keys(ADS_CONFIG_ENV_KEYS) as Array<keyof typeof ADS_CONFIG_ENV_KEYS>) {
      vi.stubEnv(ADS_CONFIG_ENV_KEYS[key], String(ADS_CONFIG_DEFAULTS[key]));
      const entry = byKey(describeAdsConfig())[key];

      expect(entry?.source).toBe(key === 'clientBudgetMs' ? 'build' : 'environment');
      vi.unstubAllEnvs();
    }
  });
});

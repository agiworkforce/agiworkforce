import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
type ClassifierModule = typeof import('../classifier');
vi.mock('../classifier', async (importOriginal) => ({
  ...(await importOriginal<ClassifierModule>()),
  ADS_CLASSIFIER_HARD_INPUT_CHARS: 8_000,
}));

import { AD_CLIENT_BUDGET_MS, AD_SERVER_DEADLINE_CEILING_MS } from '../constants';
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

  it('keeps the server deadline under the browser wait, by default and as an override', () => {
    expect(ADS_CONFIG_DEFAULTS.decisionDeadlineMs).toBeLessThan(AD_CLIENT_BUDGET_MS);
    expect(
      readAdsConfig({ ...NONE, decisionDeadlineMs: String(AD_SERVER_DEADLINE_CEILING_MS) })
        .decisionDeadlineMs,
    ).toBe(AD_SERVER_DEADLINE_CEILING_MS);
    expect(
      readAdsConfig({ ...NONE, decisionDeadlineMs: String(AD_CLIENT_BUDGET_MS) })
        .decisionDeadlineMs,
    ).toBe(ADS_CONFIG_DEFAULTS.decisionDeadlineMs);
  });

  it('has no setting for the browser wait: it is fixed in code', () => {
    expect(Object.keys(ADS_CONFIG_DEFAULTS)).not.toContain('clientBudgetMs');
    expect(Object.keys(ADS_CONFIG_ENV_KEYS)).not.toContain('clientBudgetMs');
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

  it('names the environment key each value is read from', () => {
    for (const key of Object.keys(ADS_CONFIG_ENV_KEYS) as Array<keyof typeof ADS_CONFIG_ENV_KEYS>) {
      vi.stubEnv(ADS_CONFIG_ENV_KEYS[key], String(ADS_CONFIG_DEFAULTS[key]));
      const entry = byKey(describeAdsConfig())[key];

      expect(entry?.source).toBe('environment');
      vi.unstubAllEnvs();
    }
  });
});

import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../classifier', () => ({ ADS_CLASSIFIER_HARD_INPUT_CHARS: 8_000 }));

import { ADS_CONFIG_DEFAULTS, readAdsConfig } from '../config';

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

  it('keeps the client budget above the server deadline by default', () => {
    expect(ADS_CONFIG_DEFAULTS.clientBudgetMs).toBeGreaterThan(
      ADS_CONFIG_DEFAULTS.decisionDeadlineMs,
    );
  });
});

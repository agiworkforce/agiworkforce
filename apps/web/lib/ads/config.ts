import { z } from 'zod';

import { ADS_CLASSIFIER_HARD_INPUT_CHARS } from './classifier';
import { AD_CLIENT_BUDGET_DEFAULT_MS } from './constants';

/**
 * The frequency caps, the deadlines and the classifier input size, as one
 * typed record. Each value starts at the default below and an environment key
 * registered in `lib/validate-env.ts` can override it. A value that does not
 * satisfy the schema is dropped and the default stands, so a typo in a
 * deployment cannot turn a cap into `NaN`.
 *
 * These are conservative starting values, not product promises.
 */
export const ADS_CONFIG_DEFAULTS = {
  /** Ads one person may be shown in any rolling 24 hours. */
  maxAdsPerDay: 3,
  /** Ads one conversation may carry. */
  maxAdsPerConversation: 2,
  /** Answers that must follow an ad in the same conversation before the next one. */
  minAnswersBetweenAds: 5,
  /** How long after an answer was saved a decision may still be asked for. */
  decisionFreshnessMs: 120_000,
  /** The server's own budget for one decision, classifier call included. */
  decisionDeadlineMs: 3_000,
  /** The client's budget: above the server's, so the server answers first. */
  clientBudgetMs: AD_CLIENT_BUDGET_DEFAULT_MS,
  /**
   * Characters of the last user message, and of the answer, the classifier reads.
   * Its default and its upper bound stay under the classifier's own hard ceiling.
   */
  classifierInputChars: 3_000,
} as const;

export const AdsConfigSchema = z
  .object({
    maxAdsPerDay: z.coerce.number().int().min(0).max(50).default(ADS_CONFIG_DEFAULTS.maxAdsPerDay),
    maxAdsPerConversation: z.coerce
      .number()
      .int()
      .min(0)
      .max(20)
      .default(ADS_CONFIG_DEFAULTS.maxAdsPerConversation),
    minAnswersBetweenAds: z.coerce
      .number()
      .int()
      .min(0)
      .max(200)
      .default(ADS_CONFIG_DEFAULTS.minAnswersBetweenAds),
    decisionFreshnessMs: z.coerce
      .number()
      .int()
      .min(1_000)
      .max(3_600_000)
      .default(ADS_CONFIG_DEFAULTS.decisionFreshnessMs),
    decisionDeadlineMs: z.coerce
      .number()
      .int()
      .min(250)
      .max(30_000)
      .default(ADS_CONFIG_DEFAULTS.decisionDeadlineMs),
    clientBudgetMs: z.coerce
      .number()
      .int()
      .min(500)
      .max(60_000)
      .default(ADS_CONFIG_DEFAULTS.clientBudgetMs),
    classifierInputChars: z.coerce
      .number()
      .int()
      .min(200)
      .max(ADS_CLASSIFIER_HARD_INPUT_CHARS)
      .default(ADS_CONFIG_DEFAULTS.classifierInputChars),
  })
  .strict();

export type AdsConfig = z.infer<typeof AdsConfigSchema>;

type AdsConfigSource = { readonly [K in keyof AdsConfig]: string | undefined };

/** The environment key that overrides each value, for the console to name. */
export const ADS_CONFIG_ENV_KEYS = {
  maxAdsPerDay: 'ADS_MAX_PER_DAY',
  maxAdsPerConversation: 'ADS_MAX_PER_CONVERSATION',
  minAnswersBetweenAds: 'ADS_MIN_ANSWERS_BETWEEN',
  decisionFreshnessMs: 'ADS_DECISION_FRESHNESS_MS',
  decisionDeadlineMs: 'ADS_DECISION_DEADLINE_MS',
  clientBudgetMs: 'ADS_CLIENT_BUDGET_MS',
  classifierInputChars: 'ADS_CLASSIFIER_INPUT_CHARS',
} as const satisfies Readonly<Record<keyof AdsConfig, string>>;

/** The one place the environment is read. The literal reads are what the config-key guard sees. */
function adsConfigFromProcessEnv(): AdsConfigSource {
  return {
    maxAdsPerDay: process.env['ADS_MAX_PER_DAY'],
    maxAdsPerConversation: process.env['ADS_MAX_PER_CONVERSATION'],
    minAnswersBetweenAds: process.env['ADS_MIN_ANSWERS_BETWEEN'],
    decisionFreshnessMs: process.env['ADS_DECISION_FRESHNESS_MS'],
    decisionDeadlineMs: process.env['ADS_DECISION_DEADLINE_MS'],
    clientBudgetMs: process.env['ADS_CLIENT_BUDGET_MS'],
    classifierInputChars: process.env['ADS_CLASSIFIER_INPUT_CHARS'],
  };
}

export function readAdsConfig(source: AdsConfigSource = adsConfigFromProcessEnv()): AdsConfig {
  const present: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (typeof value === 'string' && value.trim() !== '') present[key] = value.trim();
  }
  const parsed = AdsConfigSchema.safeParse(present);
  if (parsed.success) return parsed.data;
  // One bad key must not discard the good ones: drop only the keys that failed.
  for (const issue of parsed.error.issues) {
    const key = issue.path[0];
    if (typeof key === 'string') delete present[key];
  }
  const retried = AdsConfigSchema.safeParse(present);
  return retried.success ? retried.data : AdsConfigSchema.parse({});
}

export type AdsConfigValueSource = 'default' | 'environment' | 'environment_rejected' | 'build';

export interface AdsConfigEntry {
  key: keyof AdsConfig;
  envKey: string;
  value: number;
  default: number;
  /**
   * `environment_rejected`: the key is set but its value failed the bounds, so the default
   * stands. `build`: the browser reads the built-in default and no environment key.
   */
  source: AdsConfigValueSource;
}

/** Each cap with its effective value and where the value comes from. */
export function describeAdsConfig(
  source: AdsConfigSource = adsConfigFromProcessEnv(),
): AdsConfigEntry[] {
  const effective = readAdsConfig(source);
  return (Object.keys(ADS_CONFIG_ENV_KEYS) as Array<keyof AdsConfig>).map((key) => {
    const raw = source[key];
    const set = typeof raw === 'string' && raw.trim() !== '';
    const accepted = set && AdsConfigSchema.shape[key].safeParse(raw.trim()).success;
    const entry = {
      key,
      envKey: ADS_CONFIG_ENV_KEYS[key],
      default: ADS_CONFIG_DEFAULTS[key] as number,
    };
    if (key === 'clientBudgetMs') {
      return { ...entry, value: ADS_CONFIG_DEFAULTS.clientBudgetMs, source: 'build' as const };
    }
    return {
      ...entry,
      value: effective[key],
      source: accepted
        ? ('environment' as const)
        : set
          ? ('environment_rejected' as const)
          : ('default' as const),
    };
  });
}

import type { FlagEvaluation } from '@/lib/feature-flags/evaluate-flags';
import { experimentFlagKey } from '@/lib/feature-flags/experiments';
import {
  FLAG_OFF_VARIANT,
  FLAG_ON_VARIANT,
  type FlagDefinitionInput,
} from '@/lib/feature-flags/flag-definition';

/**
 * Every ads switch is a row in the flag system, and an absent row reads
 * closed. Nothing here defaults to on: a definition is created off and only an
 * operator opens it.
 */
export const ADS_FLAG_PREFIX = 'ads.';

export const ADS_FLAG_KEYS = {
  /** The master switch. Its rules carry the pilot's plans, surfaces and countries. */
  serving: 'ads.serving',
  /** Surface switch, ANDed with the code allowlist of surfaces. */
  surface: 'ads.surface',
  /** Region switch. A request with no country fails its condition, so it is closed. */
  region: 'ads.region',
  /** The house catalogue as a provider, with its own kill switch. */
  providerHouse: 'ads.provider.house',
} as const;

export type AdsFlagKey = (typeof ADS_FLAG_KEYS)[keyof typeof ADS_FLAG_KEYS];

/** The holdout is registered at switch-on, never in this build. */
export const ADS_HOLDOUT_EXPERIMENT_ID = 'ads_holdout';
export const ADS_HOLDOUT_FLAG_KEY = experimentFlagKey(ADS_HOLDOUT_EXPERIMENT_ID);

/** The holdout's arm that shows ads. The other arm is the experiment's control. */
export const ADS_HOLDOUT_ADS_VARIANT = 'ads';

/** Held back from every client: the client only ever learns `ads.serving`. */
export const ADS_SERVER_ONLY_FLAG_PREFIXES: readonly string[] = [
  ADS_FLAG_KEYS.surface,
  ADS_FLAG_KEYS.region,
  'ads.provider.',
  ADS_HOLDOUT_FLAG_KEY,
];

const ADS_FLAG_OWNER = 'advertising';

const ADS_FLAG_DESCRIPTIONS: Readonly<Record<AdsFlagKey, string>> = {
  [ADS_FLAG_KEYS.serving]:
    'Master switch of the ads pilot. On, for the accounts its rules or an override name, allows one sponsored card under a finished answer. Off, every ads route is not found.',
  [ADS_FLAG_KEYS.surface]:
    'Surface switch of the ads pilot: the surfaces a sponsored card may appear on, inside the code allowlist.',
  [ADS_FLAG_KEYS.region]:
    'Region switch of the ads pilot: the countries a sponsored card may appear in. A request with no country is refused.',
  [ADS_FLAG_KEYS.providerHouse]:
    'Provider switch of the ads pilot: serves approved, reviewed house creatives. Its kill switch removes house ads alone.',
};

/** A switch as it is first created: closed, with no rule, so an override is the only thing that admits an account. */
export function adsFlagDefinition(key: AdsFlagKey): FlagDefinitionInput {
  return {
    key,
    description: ADS_FLAG_DESCRIPTIONS[key],
    killSwitch: false,
    variants: [FLAG_ON_VARIANT, FLAG_OFF_VARIANT],
    defaultVariant: FLAG_OFF_VARIANT,
    rules: [],
    expiresAt: null,
    maturity: 'general_availability',
    owner: ADS_FLAG_OWNER,
  };
}

export const ADS_STANDING_OVERRIDE_KEYS: readonly AdsFlagKey[] = Object.values(ADS_FLAG_KEYS);

export function adsFlagOn(
  evaluations: Readonly<Record<string, FlagEvaluation>>,
  key: AdsFlagKey,
): boolean {
  return evaluations[key]?.variant === FLAG_ON_VARIANT;
}

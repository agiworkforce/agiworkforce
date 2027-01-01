import {
  BILLING_PLAN_PRICING,
  getAllowedModelsForTier,
  getDeveloperLabel,
  getMinimumRequiredTier,
  getModelMetadataById,
  resolveEffectiveModelPricing,
  type InputTokenPricingTier,
} from '@agiworkforce/types';

const { free, premium, max, ultra } = BILLING_PLAN_PRICING;

/**
 * The day the prices of the models below were last read on their makers' own
 * pages. The catalog keeps its own date, which covers more than prices.
 */
export const PUBLIC_MODEL_PRICES_READ = '2027-01-01';

/**
 * The chat models a plan includes, in the groups the plans are sold by. Names,
 * limits and prices all come from the model catalog, so a model added, retired
 * or repriced there changes these pages with no edit here.
 */
export interface PublicModelPrice {
  readonly inputCost: number;
  readonly outputCost: number;
  readonly cachedInputCost: number | null;
}

export interface PublicModel {
  readonly id: string;
  readonly name: string;
  readonly developer: string;
  /** The developer's key, for its mark. */
  readonly developerId: string;
  readonly summary: string;
  readonly contextWindow: number;
  readonly inputs: readonly string[];
  readonly openWeight: boolean;
  readonly price: PublicModelPrice;
  /** Higher rates once a prompt passes a length, where the developer charges them. */
  readonly longPromptTiers: readonly (PublicModelPrice & { readonly aboveTokens: number })[];
}

export interface PublicModelGroup {
  readonly id: 'everyday' | 'fast' | 'balanced' | 'flagship';
  readonly label: string;
  readonly plans: string;
  readonly summary: string;
  readonly models: readonly PublicModel[];
}

const ROSTER_IDS: readonly string[] = [
  ...new Set(
    (['economy', 'premium_additions', 'flagship_additions'] as const).flatMap((tier) =>
      getAllowedModelsForTier(tier),
    ),
  ),
];

const LIST = new Intl.ListFormat('en', { type: 'conjunction' });

const INPUT_LABELS: Readonly<Record<string, string>> = {
  text: 'Text',
  image: 'Images',
  pdf: 'PDF',
  audio: 'Audio',
  video: 'Video',
};

function longPromptTier(tier: InputTokenPricingTier) {
  return {
    aboveTokens: tier.thresholdTokens,
    inputCost: tier.inputCost,
    outputCost: tier.outputCost,
    cachedInputCost: tier.cached_input ?? null,
  };
}

function publicModel(id: string, asOf: Date): PublicModel[] {
  const model = getModelMetadataById(id);
  if (!model?.contextWindow) return [];
  const price = resolveEffectiveModelPricing(model, asOf);
  return [
    {
      id,
      name: model.name,
      developer: getDeveloperLabel(model.developer ?? model.provider),
      developerId: model.developer ?? model.provider,
      summary: model.description ?? '',
      contextWindow: model.contextWindow,
      inputs: (model.inputModalities ?? ['text']).flatMap((input) => INPUT_LABELS[input] ?? []),
      openWeight: model.openWeight === true,
      price: {
        inputCost: price.inputCost,
        outputCost: price.outputCost,
        cachedInputCost: price.cached_input ?? null,
      },
      longPromptTiers: (model.inputTokenPricingTiers ?? []).map(longPromptTier),
    },
  ];
}

export function publicModelGroups(asOf: Date = new Date()): readonly PublicModelGroup[] {
  const pick = (floor: ReturnType<typeof getMinimumRequiredTier>) =>
    ROSTER_IDS.filter((id) => getMinimumRequiredTier(id) === floor).flatMap((id) =>
      publicModel(id, asOf),
    );
  return [
    {
      id: 'everyday',
      label: 'Everyday models',
      plans: `Every plan, ${free.label} included`,
      summary: 'Quick answers, drafting, summaries and light coding.',
      models: pick('free'),
    },
    {
      id: 'balanced',
      label: 'Balanced models',
      plans: LIST.format([premium.label, max.label, ultra.label]),
      summary:
        'Low-cost models with long context, and stronger reasoning for coding, analysis and long documents.',
      models: pick('premium'),
    },
    {
      id: 'flagship',
      label: 'Flagship models',
      plans: LIST.format([max.label, ultra.label]),
      summary: 'The most capable model each developer offers here.',
      models: pick('max'),
    },
  ];
}

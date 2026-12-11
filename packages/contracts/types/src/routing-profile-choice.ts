import {
  getAutoRoutingProfileTiers,
  getDefaultAutoRoutingProfile,
  isAutoModeModelId,
  type AutoModeModelId,
} from './model-catalog';

export const ROUTING_PROFILE_CHOICES = ['auto', 'speed', 'quality', 'cost'] as const;

export type RoutingProfileChoice = (typeof ROUTING_PROFILE_CHOICES)[number];

export interface RoutingProfileChoiceOption {
  choice: RoutingProfileChoice;
  label: string;
  description: string;
}

export const ROUTING_PROFILE_CHOICE_OPTIONS: readonly RoutingProfileChoiceOption[] = [
  {
    choice: 'auto',
    label: 'Auto',
    description: 'Picks a model for each message',
  },
  {
    choice: 'speed',
    label: 'Fast',
    description: 'Quickest model on your plan',
  },
  {
    choice: 'quality',
    label: 'Best',
    description: 'Most capable model on your plan',
  },
  {
    choice: 'cost',
    label: 'Economy',
    description: 'Lowest-cost model for the task',
  },
];

/**
 * The two choices a picker offers (D-2026-12-02-25). Best and Economy stay
 * valid for a stored choice, a saved chat and API callers, but are not offered.
 */
export const PICKER_ROUTING_CHOICES = [
  'auto',
  'speed',
] as const satisfies readonly RoutingProfileChoice[];

export const PICKER_ROUTING_CHOICE_OPTIONS: readonly RoutingProfileChoiceOption[] =
  ROUTING_PROFILE_CHOICE_OPTIONS.filter((option) =>
    (PICKER_ROUTING_CHOICES as readonly string[]).includes(option.choice),
  );

export function isRoutingProfileChoice(value: unknown): value is RoutingProfileChoice {
  return (
    typeof value === 'string' && (ROUTING_PROFILE_CHOICES as readonly string[]).includes(value)
  );
}

const PROFILE_BAND: Readonly<Record<Exclude<RoutingProfileChoice, 'auto'>, string>> = {
  speed: 'economy',
  quality: 'premium',
  cost: 'economy',
};

export function autoAliasForRoutingProfile(
  choice: RoutingProfileChoice | undefined,
): AutoModeModelId | null {
  if (!choice || choice === 'auto') return null;
  return (
    getAutoRoutingProfileTiers().find((tier) => tier.profile === PROFILE_BAND[choice])?.id ?? null
  );
}

/**
 * The model id a chat is saved with for a routing choice. The conversation's
 * existing `model` field holds it, so the choice follows the chat to every
 * device with no new column: Best is `auto-premium`, Fast and Economy share the
 * economy band and are both `auto-economy`, Auto is the umbrella id.
 */
export function conversationModelForRoutingChoice(choice: RoutingProfileChoice): AutoModeModelId {
  return autoAliasForRoutingProfile(choice) ?? getDefaultAutoRoutingProfile().id;
}

/**
 * The routing choice a saved chat's model stands for: `auto-premium` is Best
 * and `auto-economy` is Fast, which is the choice the picker offers on that
 * band (a chat an API caller saved as Economy opens as Fast: same band, only
 * the slot order differs). The umbrella Auto id and any other id stand for no
 * choice.
 */
export function routingProfileChoiceForAlias(
  modelId: string | null | undefined,
): RoutingProfileChoice | null {
  if (!isAutoModeModelId(modelId) || modelId === getDefaultAutoRoutingProfile().id) return null;
  const profile = getAutoRoutingProfileTiers().find((tier) => tier.id === modelId)?.profile;
  if (profile === 'premium') return 'quality';
  if (profile === 'economy') return 'speed';
  return 'auto';
}

import { getAutoRoutingProfileTiers, type AutoModeModelId } from './model-catalog';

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
    label: 'Instant',
    description: 'Fastest models on your plan',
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

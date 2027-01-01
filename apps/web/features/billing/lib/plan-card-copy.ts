import type { TFunction } from 'i18next';
import {
  BILLING_PLAN_PRICING,
  MANAGED_USAGE_LIMITS,
  canUseBillingPlanCapability,
  compareManagedUsage,
  connectorsReleased,
  enterpriseSsoReleased,
  FLAGSHIP_OF_WEEKLY_BUDGET_RATIO,
  getAllowedModelsForTier,
  getBillingPlanProductLimits,
  getTierPolicy,
  hasReleasedConnectors,
  isFreeBillingPlanTier,
  isPlanSelectableOnSurface,
  managedUsageMultiplier,
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  shortWindowHoursFor,
  TEAM_SEAT_TYPES,
  teamSeatPlanTier,
  type BillingInterval,
  type BillingPlanTier,
  type SelfServePaidPlanTier,
  type TeamSeatType,
} from '@agiworkforce/types';
import {
  localizedPricePerMonth,
  teamYearlyCheckoutReady,
  type LocalizedPlanPrices,
} from './localized-pricing';
import { isReleased, SURFACE_NAMES } from '@/lib/surface-status';
import { capabilityService } from '@/lib/served-capabilities';
import { formatBytes } from '@shared/utils/format';
import { planCodeFeatureLabel } from './plan-display';
import { pricingSurfaceStatus } from '@/features/marketing/components/pricing/developer-surface-presentation';

export type PricingT = TFunction<'pricing'>;

export const INDIVIDUAL_PLAN_CARDS = [
  'free',
  ...SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
] as const satisfies readonly BillingPlanTier[];
export type IndividualPlanCard = (typeof INDIVIDUAL_PLAN_CARDS)[number];

export const BUSINESS_PLAN_CARDS = [
  'team',
  'enterprise',
] as const satisfies readonly BillingPlanTier[];
export type BusinessPlanCard = (typeof BUSINESS_PLAN_CARDS)[number];

export type PlanCard = IndividualPlanCard | BusinessPlanCard;

type PlanCopyDetail = 'detailed' | 'summary';

const INDIVIDUAL_PLAN_SUMMARY_KEYS = {
  free: ['cardFreeChat', 'cardFreeUploads', 'cardFreeProjects'],
  // The short cards describe a plan in words (D-2026-12-03-01). How much more usage than Free it
  // gives is said by `usageComparisonCopy` in the comparison table.
  premium: [
    'premiumFeature3',
    'premiumFeature5',
    'cardExpandedProjects',
    'cardMoreChats',
    'cardExpandedScheduling',
    'premiumFeature4',
  ],
  max: [
    'cardExtendedUsage',
    'cardFlagshipModels',
    'cardExtendedProjects',
    'cardHigherChats',
    'cardExpandedScheduling',
  ],
  ultra: [
    'noSessionLimit',
    'cardHighestUsage',
    'ultraFeature3',
    'cardLargestStorage',
    'cardHighestChats',
  ],
} as const satisfies Record<IndividualPlanCard, readonly string[]>;

export const FLAGSHIP_MODEL_COUNT = getAllowedModelsForTier('flagship_additions').length;

const TIER_BODY_KEYS = {
  free: 'freeTierBody',
  premium: 'premiumTierBody',
  max: 'maxTierBody',
  ultra: 'ultraTierBody',
  team: 'teamTierBody',
  enterprise: 'enterpriseTagline',
} as const satisfies Record<PlanCard, string>;

export function presentCopy(parts: Array<string | null>): string[] {
  return parts.filter((part): part is string => Boolean(part));
}

export function usageComparisonCopy(plan: BillingPlanTier, t: PricingT): string[] {
  const session = MANAGED_USAGE_LIMITS[plan].fiveHourCredits === null ? [t('noSessionLimit')] : [];
  const comparison = compareManagedUsage(plan);
  if (!comparison) return session;
  const baseline = BILLING_PLAN_PRICING[comparison.baseline].label;
  if (comparison.factor === 1) {
    return [...session, t(comparison.perSeat ? 'usageSameAsPerSeat' : 'usageSameAs', { baseline })];
  }
  if (comparison.factor !== null) {
    return [
      ...session,
      t(comparison.perSeat ? 'usageMultiplierAllPerSeat' : 'usageMultiplierAll', {
        factor: comparison.factor,
        baseline,
      }),
    ];
  }
  return [
    ...session,
    ...presentCopy([
      comparison.session === null
        ? null
        : t('usageMultiplierSession', { factor: comparison.session, baseline }),
      comparison.weekly === null
        ? null
        : t('usageMultiplierWeekly', { factor: comparison.weekly, baseline }),
    ]),
  ];
}

function concurrencyFeature(plan: BillingPlanTier, connectorKey: string, t: PricingT) {
  if (connectorsReleased()) return t(connectorKey);
  const chats = getBillingPlanProductLimits(plan)?.maxConcurrentTurns;
  return typeof chats === 'number' ? t('chatsAtOnce', { chats }) : null;
}

const MINUTE_MS = 60_000;

export function sandboxMinutes(plan: BillingPlanTier): number {
  return (getBillingPlanProductLimits(plan)?.sandboxTtlMs ?? 0) / MINUTE_MS;
}

const MINUTES_PER_HOUR = 60;

export function sandboxHours(plan: BillingPlanTier): number | null {
  const minutes = sandboxMinutes(plan);
  return minutes > MINUTES_PER_HOUR && minutes % MINUTES_PER_HOUR === 0
    ? minutes / MINUTES_PER_HOUR
    : null;
}

function scheduledTasksAndSandboxesFeature(plan: BillingPlanTier, t: PricingT) {
  const tasks = getBillingPlanProductLimits(plan)?.maxScheduledTasks;
  const minutes = sandboxMinutes(plan);
  if (typeof tasks !== 'number' || tasks <= 0 || minutes <= 0) return null;
  const hours = sandboxHours(plan);
  if (hours !== null) return t('scheduledTasksAndSandboxesHours', { count: tasks, hours });
  return t('scheduledTasksAndSandboxes', { count: tasks, minutes });
}

function projectsWithStorageFeature(plan: BillingPlanTier, t: PricingT) {
  const limits = getBillingPlanProductLimits(plan);
  const storage = limits?.knowledgeStorageBytes;
  if (!limits || typeof storage !== 'number') return null;
  if (limits.projects === 'unlimited') {
    return t('projectsNoSetLimitWithStorage', { storage: formatBytes(storage, 0) });
  }
  if (typeof limits.projects !== 'number') return null;
  return t('projectsWithStorage', { count: limits.projects, storage: formatBytes(storage, 0) });
}

function dailyUploadsFeature(plan: BillingPlanTier, t: PricingT) {
  const limits = getBillingPlanProductLimits(plan);
  const uploads = limits?.dailyAttachmentUploads;
  if (typeof uploads !== 'number' || !limits) return null;
  return t('dailyUploads', { count: uploads, size: formatBytes(limits.maxAttachmentBytes, 0) });
}

function projectsAndStorageFeature(plan: BillingPlanTier, connectorKey: string, t: PricingT) {
  const limits = getBillingPlanProductLimits(plan);
  const storage = limits?.knowledgeStorageBytes;
  if (limits?.projects !== 'unlimited' || typeof storage !== 'number') return null;
  const withConnectors = connectorsReleased() && limits.customMcpServers === 'unlimited';
  return t(withConnectors ? connectorKey : 'projectsNoSetLimitWithStorage', {
    storage: formatBytes(storage, 0),
  });
}

/**
 * What a Free card adds after chat, search, uploads and projects, each line
 * shown only while the catalog gives Free that capability.
 */
function freeCardIncludes(plan: BillingPlanTier, t: PricingT): string[] {
  const voiceMinutes = getTierPolicy(plan).allowVoice
    ? getTierPolicy(plan).voiceMinutesPerMonth
    : null;
  const sandboxes = getBillingPlanProductLimits(plan)?.maxSandboxes;
  return presentCopy([
    canUseBillingPlanCapability(plan, 'memory_personalization') ? t('cardFreeMemory') : null,
    typeof voiceMinutes === 'number' && voiceMinutes > 0 ? t('cardFreeVoice') : null,
    canUseBillingPlanCapability(plan, 'skills') ? t('cardFreeSkillsAndFiles') : null,
    canUseBillingPlanCapability(plan, 'connectors') && hasReleasedConnectors()
      ? t('cardFreeConnectors')
      : null,
    typeof sandboxes === 'number' && sandboxes > 0 ? t('cardFreeSandbox') : null,
    t('freeLocalByok', { surface: SURFACE_NAMES.cli, status: pricingSurfaceStatus('cli', t) }),
    t('freeFeature2'),
  ]);
}

function videoFeature(t: PricingT): string {
  const name = t('ultraFeature3');
  return capabilityService('video') === 'none' ? t('featureNotAvailable', { feature: name }) : name;
}

export function individualPlanFeatures(
  plan: IndividualPlanCard,
  t: PricingT,
  detail: PlanCopyDetail = 'detailed',
): string[] {
  if (detail === 'summary') {
    const features = INDIVIDUAL_PLAN_SUMMARY_KEYS[plan].map((key) =>
      key === 'ultraFeature3' ? videoFeature(t) : t(key),
    );
    return isFreeBillingPlanTier(plan) ? [...features, ...freeCardIncludes(plan, t)] : features;
  }
  switch (plan) {
    case 'free':
      return presentCopy([
        t('freeFeature1'),
        projectsWithStorageFeature('free', t),
        dailyUploadsFeature('free', t),
        t('freeFeature2'),
        t('freeLocalByok', { surface: SURFACE_NAMES.cli, status: pricingSurfaceStatus('cli', t) }),
      ]);
    case 'premium':
      return presentCopy([
        ...usageComparisonCopy('premium', t),
        t('premiumFeature3'),
        t('premiumFeature5'),
        projectsWithStorageFeature('premium', t),
        concurrencyFeature('premium', 'premiumFeature2', t),
        scheduledTasksAndSandboxesFeature('premium', t),
        planCodeFeatureLabel('premium'),
        t('premiumFeature4'),
      ]);
    case 'max':
      return presentCopy([
        ...usageComparisonCopy('max', t),
        `All ${FLAGSHIP_MODEL_COUNT} flagship models available for manual selection`,
        projectsAndStorageFeature('max', 'maxFeature4', t),
        concurrencyFeature('max', 'maxFeature5', t),
        scheduledTasksAndSandboxesFeature('max', t),
        planCodeFeatureLabel('max'),
      ]);
    case 'ultra':
      return presentCopy([
        ...usageComparisonCopy('ultra', t),
        videoFeature(t),
        projectsAndStorageFeature('ultra', 'ultraFeature4', t),
        concurrencyFeature('ultra', 'ultraFeature5', t),
        scheduledTasksAndSandboxesFeature('ultra', t),
        planCodeFeatureLabel('ultra'),
      ]);
  }
}

export function teamPlanFeatures(t: PricingT, detail: PlanCopyDetail = 'detailed'): string[] {
  return presentCopy([
    t('seatTypesNote'),
    t('teamFeature2'),
    isReleased('cli') ? t('teamFeature3') : null,
    t('teamFeature4'),
    t(detail === 'summary' ? 'emailSupport' : 'teamFeature5'),
  ]);
}

export interface TeamSeatRow {
  type: TeamSeatType;
  name: string;
  price: string;
  description: string;
  alternate: string | null;
}

const SEAT_ROW_COPY = {
  standard: { name: 'seatStandardName' },
  premium: { name: 'seatPremiumName' },
} as const satisfies Record<TeamSeatType, { name: string }>;

const SEAT_PRICE_ALTERNATE_KEYS = {
  monthly: 'seatPriceMonthlyAlternate',
  yearly: 'seatPriceYearlyAlternate',
} as const satisfies Record<BillingInterval, string>;

function seatUsageDescription(type: TeamSeatType, t: PricingT): string | null {
  if (type === 'premium') {
    const factor = managedUsageMultiplier(
      teamSeatPlanTier('premium'),
      teamSeatPlanTier('standard'),
    );
    return factor === null ? null : t('seatPremiumDescription', { factor });
  }
  const comparison = compareManagedUsage(teamSeatPlanTier('standard'));
  if (!comparison) return null;
  const baseline = BILLING_PLAN_PRICING[comparison.baseline].label;
  if (comparison.factor === 1) return t('usageSameAs', { baseline });
  return comparison.factor === null
    ? null
    : t('usageMultiplierAll', { factor: comparison.factor, baseline });
}

export function teamSeatRows(
  t: PricingT,
  plans: LocalizedPlanPrices | undefined,
  interval: BillingInterval,
  locale: string | undefined,
  detail: PlanCopyDetail = 'detailed',
): TeamSeatRow[] {
  const alternateInterval: BillingInterval | null =
    interval === 'yearly' ? 'monthly' : teamYearlyCheckoutReady(plans) ? 'yearly' : null;
  return TEAM_SEAT_TYPES.flatMap((type) => {
    const plan = teamSeatPlanTier(type);
    const description = seatUsageDescription(type, t);
    if (description === null || !isPlanSelectableOnSurface(plan, 'web')) return [];
    return [
      {
        type,
        name: t(SEAT_ROW_COPY[type].name),
        price: localizedPricePerMonth(plans, plan, interval, locale),
        description:
          detail === 'summary' && type === 'premium' ? t('cardPremiumSeatUsage') : description,
        alternate:
          alternateInterval === null
            ? null
            : t(SEAT_PRICE_ALTERNATE_KEYS[alternateInterval], {
                price: localizedPricePerMonth(plans, plan, alternateInterval, locale),
              }),
      },
    ];
  });
}

/** Single sign-on as the release state in `sso-release.ts` has it, never typed. */
export function enterpriseSsoFeature(t: PricingT): string {
  const name = t('enterpriseIncludesSso');
  return enterpriseSsoReleased() ? name : t('featureComingSoon', { feature: name });
}

export function enterpriseGovernanceFeatures(t: PricingT): string[] {
  return [
    t('enterpriseIncludesScim'),
    t('enterpriseIncludesAudit'),
    t('enterpriseIncludesRetention'),
    enterpriseSsoFeature(t),
  ];
}

export function enterprisePlanFeatures(t: PricingT): string[] {
  return [t('enterpriseFeature1'), t('enterpriseFeature2'), ...enterpriseGovernanceFeatures(t)];
}

export function planTierBody(plan: PlanCard, t: PricingT): string {
  return t(TIER_BODY_KEYS[plan]);
}

export function planFeatureLead(plan: IndividualPlanCard, t: PricingT): string | null {
  const index = INDIVIDUAL_PLAN_CARDS.indexOf(plan);
  const previous = index > 0 ? INDIVIDUAL_PLAN_CARDS[index - 1] : undefined;
  return previous ? t('everythingInPlan', { plan: BILLING_PLAN_PRICING[previous].label }) : null;
}

export function planCtaLabel(plan: SelfServePaidPlanTier, t: PricingT): string {
  switch (plan) {
    case 'premium':
      return t('premiumCta', { plan: BILLING_PLAN_PRICING.premium.label });
    case 'max':
      return t('maxCta', { plan: BILLING_PLAN_PRICING.max.label });
    case 'ultra':
      return t('ultraCta', { plan: BILLING_PLAN_PRICING.ultra.label });
    case 'team':
      return t('teamCta');
  }
}

export function pricingUsageExplainer(t: PricingT): string {
  return `${t('usageWindowsExplainer', {
    sessionExemptPlan: BILLING_PLAN_PRICING.ultra.label,
    freePlan: BILLING_PLAN_PRICING.free.label,
    freeHours: shortWindowHoursFor(MANAGED_USAGE_LIMITS.free),
  })} ${t('flagshipShare', {
    baseline: BILLING_PLAN_PRICING.premium.label,
    percent: Math.round(FLAGSHIP_OF_WEEKLY_BUDGET_RATIO * 100),
  })}`;
}

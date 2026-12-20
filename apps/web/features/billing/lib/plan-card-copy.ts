import type { TFunction } from 'i18next';
import {
  BILLING_PLAN_PRICING,
  MANAGED_USAGE_LIMITS,
  canUseBillingPlanCapability,
  compareManagedUsage,
  connectorsReleased,
  FLAGSHIP_OF_WEEKLY_BUDGET_RATIO,
  getAllowedModelsForTier,
  getBillingPlanProductLimits,
  getTierPolicy,
  hasReleasedConnectors,
  isEnterprisePlanTier,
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
  basic: [
    'basicFeature2',
    'cardResearchAndImages',
    'cardExpandedProjects',
    'cardStandardChats',
    'basicFeature3',
  ],
  // No usage claim: Free is more generous than Basic and Premium in their
  // shorter windows until the plan numbers are revised (D-2026-12-02-05).
  premium: ['premiumFeature5', 'cardExpandedProjects', 'cardMoreChats', 'cardExpandedScheduling'],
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
    'cardExpandedScheduling',
  ],
} as const satisfies Record<IndividualPlanCard, readonly string[]>;

export const FLAGSHIP_MODEL_COUNT = getAllowedModelsForTier('flagship_additions').length;

export const ENTERPRISE_TIER_BODY =
  'Single sign-on, SCIM directory sync and audit logs, with capacity, retention and rollout agreed in your contract.';

const ENTERPRISE_GOVERNANCE_FEATURE =
  "SSO, SCIM directory sync, and audit logs: shipped, gated on the Enterprise plan's entitlement. Retention windows stay contract-scoped.";

const TIER_BODY_KEYS = {
  free: 'freeTierBody',
  basic: 'basicTierBody',
  premium: 'premiumTierBody',
  max: 'maxTierBody',
  ultra: 'ultraTierBody',
  team: 'teamTierBody',
} as const satisfies Record<Exclude<PlanCard, 'enterprise'>, string>;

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
    typeof voiceMinutes === 'number' && voiceMinutes > 0
      ? t('cardFreeVoice', { minutes: voiceMinutes })
      : null,
    canUseBillingPlanCapability(plan, 'skills') ? t('cardFreeSkillsAndFiles') : null,
    canUseBillingPlanCapability(plan, 'connectors') && hasReleasedConnectors()
      ? t('cardFreeConnectors')
      : null,
    typeof sandboxes === 'number' && sandboxes > 0 ? t('cardFreeSandbox') : null,
    t('freeLocalByok', { surface: SURFACE_NAMES.cli, status: pricingSurfaceStatus('cli', t) }),
    t('freeFeature2'),
  ]);
}

export function individualPlanFeatures(
  plan: IndividualPlanCard,
  t: PricingT,
  detail: PlanCopyDetail = 'detailed',
): string[] {
  if (detail === 'summary') {
    const features = INDIVIDUAL_PLAN_SUMMARY_KEYS[plan].map((key) => t(key));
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
    case 'basic':
      return presentCopy([
        t('basicFeature2'),
        projectsWithStorageFeature('basic', t),
        concurrencyFeature('basic', 'basicFeature5', t),
        scheduledTasksAndSandboxesFeature('basic', t),
        planCodeFeatureLabel('basic'),
        t('basicFeature3'),
      ]);
    case 'premium':
      return presentCopy([
        ...usageComparisonCopy('premium', t),
        t('premiumFeature5'),
        projectsWithStorageFeature('premium', t),
        concurrencyFeature('premium', 'premiumFeature2', t),
        scheduledTasksAndSandboxesFeature('premium', t),
        planCodeFeatureLabel('premium'),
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
        t('ultraFeature3'),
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

export function enterprisePlanFeatures(t: PricingT): string[] {
  return [
    t('enterpriseFeature1'),
    t('enterpriseFeature2'),
    ENTERPRISE_GOVERNANCE_FEATURE,
    t('enterpriseFeature4'),
  ];
}

export function planTierBody(plan: PlanCard, t: PricingT): string {
  return isEnterprisePlanTier(plan) ? ENTERPRISE_TIER_BODY : t(TIER_BODY_KEYS[plan]);
}

export function planFeatureLead(plan: IndividualPlanCard, t: PricingT): string | null {
  const index = INDIVIDUAL_PLAN_CARDS.indexOf(plan);
  const previous = index > 0 ? INDIVIDUAL_PLAN_CARDS[index - 1] : undefined;
  return previous ? t('everythingInPlan', { plan: BILLING_PLAN_PRICING[previous].label }) : null;
}

export function planCtaLabel(plan: SelfServePaidPlanTier, t: PricingT): string {
  switch (plan) {
    case 'basic':
      return t('basicCta');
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
    baseline: BILLING_PLAN_PRICING.basic.label,
    percent: Math.round(FLAGSHIP_OF_WEEKLY_BUDGET_RATIO * 100),
  })}`;
}

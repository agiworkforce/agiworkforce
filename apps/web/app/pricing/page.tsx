'use client';

import { PAID_UPGRADE_ACCESS_NOTE } from '@/lib/billing/paid-upgrade-copy';
import { SUBSCRIPTION_GUIDE } from '@/lib/blog-posts';
import { Check } from 'lucide-react';
import { PlanComparisonTable } from '@/features/site/pricing/PlanComparisonTable';
import { Segmented } from '@/features/site/pricing/Segmented';
import styles from '@/features/site/pricing/pricing.module.css';
import {
  EXCLUDED_CELL,
  INCLUDED_CELL,
  textCell,
  type PlanComparisonCell,
  type PlanComparisonGroup,
  type PlanComparisonPlan,
  type PlanComparisonRow,
} from '@/features/site/pricing/plan-comparison-cell';
import {
  pricingDeveloperSurfaceNote,
  pricingManagedChatSurfaceNote,
  pricingSurfaceStatus,
} from '@/features/marketing/components/pricing/developer-surface-presentation';
import { capabilityService } from '@/lib/served-capabilities';
import { SURFACE_NAMES } from '@/lib/surface-status';
import {
  connectorFeatureNote,
  planCapabilityLabel,
  planCapabilityReleased,
} from '@/features/billing/lib/plan-capability-release';
import type { TFunction } from 'i18next';
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { FreeQuotaMediaCategory } from '@agiworkforce/cloud-contracts';
import {
  BILLING_PLAN_PRICING,
  canAccessModelForSubscriptionTier,
  canUseBillingPlanCapability,
  connectorsReleased,
  currencyMinorUnitDigits,
  formatPrivacyModeLabel,
  getAllowedModelsForTier,
  getBillingPlanProductLimits,
  getMinimumRequiredTier,
  getModelMetadataById,
  getPlanContextWindowTokens,
  getTierPolicy,
  hasReleasedConnectors,
  isPlanSelectableOnSurface,
  isPerSeatBillingPlan,
  isFreeBillingPlanTier,
  isPremiumPlanTier,
  isEnterprisePlanTier,
  isMaxPlanTier,
  isUltraPlanTier,
  isSelfServeIndividualPlanTier,
  MAX_PURCHASABLE_SEATS,
  MIN_PURCHASABLE_SEATS,
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  SELF_SERVE_PAID_PLAN_TIERS,
  type BillingInterval,
  type BillingPlanCapability,
  type BillingPlanLimit,
  type BillingPlanTier,
  type SelfServeIndividualPlanTier,
  type SelfServePaidPlanTier,
} from '@agiworkforce/types';
import { freeMediaPlanIncludes } from '@/features/models/lib/free-media';
import { useAuthStore } from '@shared/stores/authentication-store';
import { sessionStanding } from '@shared/stores/session-standing';
import { useMounted } from '@shared/hooks/useMounted';
import { formatBytes } from '@shared/utils/format';
import {
  AgeConfirmationRequiredError,
  UpgradeAccessRequiredError,
  ageConfirmationHref,
  upgradeToPremiumPlan,
  upgradeToMaxPlan,
  upgradeToUltraPlan,
  upgradeToTeamPlan,
  openBillingPortal,
} from '@features/billing/services/stripe-payments';
import {
  UpgradeConfirmDialog,
  type UpgradeConfirmRequest,
} from '@features/billing/components/UpgradeConfirmDialog';
import { UpgradeWaitlistDialog } from '@features/billing/components/UpgradeWaitlistDialog';
import { DowngradeReviewDialog } from '@features/billing/components/DowngradeReviewDialog';
import { fetchPlanChangeState } from '@features/billing/services/billing-account';
import {
  upgradeNeedsWaitlist,
  type UpgradeWaitlistRequest,
} from '@features/billing/services/upgrade-waitlist';
import { useBillingData } from '@features/billing/hooks/use-billing-queries';
import { useRecheckWhile } from '@features/billing/hooks/use-recheck-while';
import { heldPlanOf } from '@features/billing/lib/held-plan';
import {
  useUpgradeWaitlistStatus,
  resolveUpgradeWaitlistStatus,
} from '@features/billing/hooks/use-upgrade-waitlist';
import { useLocalizedPricing } from '@features/billing/hooks/use-localized-pricing';
import {
  CHECKOUT_AVAILABILITY_ERROR_NOTICE,
  CHECKOUT_AVAILABILITY_LOADING_NOTICE,
  CHECKOUT_DISABLED_NOTICE,
  CHECKOUT_ENABLED,
  checkoutUnavailableNotice,
  formatLocalizedAmount,
  formatPlanAmount,
  localizedFreePrice,
  localizedPricePerMonth,
  planCheckoutReady,
  teamBillingInterval,
  teamYearlyCheckoutReady,
} from '@features/billing/lib/localized-pricing';
import {
  INDIVIDUAL_PLAN_CARDS,
  BUSINESS_PLAN_CARDS,
  individualPlanFeatures,
  planCtaLabel,
  planFeatureLead,
  planTierBody,
  pricingUsageExplainer,
  sandboxHours,
  sandboxMinutes,
  teamPlanFeatures,
  teamSeatRows,
  usageComparisonCopy,
  type IndividualPlanCard,
} from '@features/billing/lib/plan-card-copy';
import { formatBillingDate } from '@features/billing/lib/billing-format';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { isBillingPolicyReady } from '@shared/stores/billing-policy';
import {
  billingOwnerPlanActionHref,
  billingOwnerPlanActionLabel,
  billingOwnerPlanChangeMessage,
} from '@features/billing/lib/subscription-owner-presentation';
import { ServiceNotices } from '@shared/components/ServiceNotices';
import { SitePage } from '@/features/site/components/SitePage';
import { WEB_ENTRY_HREF, webEntryHref } from '@/features/marketing/components/system/nav';
import { toUserMessage } from '@/lib/user-error-message';

type CheckoutPlan = SelfServePaidPlanTier;

type Audience = 'individual' | 'business';

const SERVER_RENDER_PRICE_LOCALE = 'en-US';

/** Annual savings vs monthly billing, from the canonical billing catalog. */
function annualSavingsPct(plan: { monthlyPriceUsd: number; yearlyPriceUsd: number }): number {
  if (plan.monthlyPriceUsd <= 0 || plan.yearlyPriceUsd <= 0) return 0;
  return Math.round((1 - plan.yearlyPriceUsd / 12 / plan.monthlyPriceUsd) * 100);
}

const COMPARED_PLANS = [
  ...INDIVIDUAL_PLAN_CARDS,
  ...BUSINESS_PLAN_CARDS,
] as const satisfies readonly BillingPlanTier[];

type ComparedPlan = (typeof COMPARED_PLANS)[number];

const USAGE_WITHOUT_BASELINE_KEY: Partial<Record<ComparedPlan, string>> = {
  free: 'compareFreeUsage',
};

const UPGRADE_SETTLE_ATTEMPTS = 6;
const UPGRADE_SETTLE_INTERVAL_MS = 1_000;

function limitCell(
  limit: BillingPlanLimit | undefined,
  t: TFunction<'pricing'>,
  formatCount: (count: number) => string = String,
): PlanComparisonCell {
  if (limit === undefined) return EXCLUDED_CELL;
  if (limit === 'unlimited') return textCell(t('noSetLimit'));
  if (limit === 'custom') return textCell(t('custom'));
  return textCell(formatCount(limit));
}

function capabilityCell(
  plan: BillingPlanTier,
  capability: BillingPlanCapability,
  comingSoon: string,
): PlanComparisonCell {
  if (!canUseBillingPlanCapability(plan, capability)) return EXCLUDED_CELL;
  return planCapabilityReleased(capability) ? INCLUDED_CELL : textCell(comingSoon);
}

function countCell(
  limit: BillingPlanLimit | undefined,
  t: TFunction<'pricing'>,
  formatCount?: (count: number) => string,
): PlanComparisonCell {
  return limit === 0 ? EXCLUDED_CELL : limitCell(limit, t, formatCount);
}

function sandboxCell(plan: BillingPlanTier, t: TFunction<'pricing'>): PlanComparisonCell {
  const hours = sandboxHours(plan);
  return countCell(getBillingPlanProductLimits(plan)?.maxSandboxes, t, (sandboxes) =>
    hours === null
      ? t('compareSandboxLimit', { sandboxes, minutes: sandboxMinutes(plan) })
      : t('compareSandboxLimitHours', { sandboxes, hours }),
  );
}

function connectorLimitCell(
  limit: BillingPlanLimit | undefined,
  t: TFunction<'pricing'>,
  comingSoon: string,
): PlanComparisonCell {
  const cell = countCell(limit, t);
  if (connectorsReleased() || cell.kind !== 'text') return cell;
  return textCell(...cell.lines, comingSoon);
}

/**
 * Released connectors work on every plan that includes them even while others
 * are Coming soon, so the cell says what the Free card says rather than
 * reading as unavailable.
 */
function connectorsCell(
  plan: BillingPlanTier,
  t: TFunction<'pricing'>,
  comingSoon: string,
): PlanComparisonCell {
  if (!canUseBillingPlanCapability(plan, 'connectors')) return EXCLUDED_CELL;
  if (connectorsReleased()) return INCLUDED_CELL;
  return hasReleasedConnectors() ? textCell(t('compareConnectorsSomeApps')) : textCell(comingSoon);
}

function voiceCell(plan: BillingPlanTier, t: TFunction<'pricing'>): PlanComparisonCell {
  const policy = getTierPolicy(plan);
  if (!policy.allowVoice || !canUseBillingPlanCapability(plan, 'managed_chat')) {
    return EXCLUDED_CELL;
  }
  const minutes = policy.voiceMinutesPerMonth;
  return typeof minutes === 'number'
    ? textCell(t('compareVoiceMinutes', { minutes }))
    : INCLUDED_CELL;
}

function mediaCapabilityCell(
  plan: BillingPlanTier,
  category: FreeQuotaMediaCategory,
  t: TFunction<'pricing'>,
): PlanComparisonCell {
  if (!freeMediaPlanIncludes(plan, category)) return EXCLUDED_CELL;
  return capabilityService(category) === 'none'
    ? textCell(t('compareNotAvailable'))
    : INCLUDED_CELL;
}

const CONTEXT_WINDOW_FORMAT = new Intl.NumberFormat('en', {
  notation: 'compact',
  maximumFractionDigits: 2,
});

function contextWindowCell(plan: BillingPlanTier, t: TFunction<'pricing'>): PlanComparisonCell {
  const tokens = getPlanContextWindowTokens(plan);
  return tokens === null
    ? EXCLUDED_CELL
    : textCell(t('compareContextTokens', { tokens: CONTEXT_WINDOW_FORMAT.format(tokens) }));
}

const MODEL_TIER_LABEL_KEYS = {
  free: 'compareModelsFree',
  premium: 'compareModelsBalanced',
  max: 'compareModelsFlagship',
} as const satisfies Record<NonNullable<ReturnType<typeof getMinimumRequiredTier>>, string>;

type ModelTierFloor = keyof typeof MODEL_TIER_LABEL_KEYS;

const PLAN_ROSTER_MODEL_IDS = Array.from(
  new Set([
    ...getAllowedModelsForTier('economy'),
    ...getAllowedModelsForTier('premium_additions'),
    ...getAllowedModelsForTier('flagship_additions'),
  ]),
);

const MODEL_TIERS = (Object.keys(MODEL_TIER_LABEL_KEYS) as ModelTierFloor[])
  .map((floor) => {
    const modelIds = PLAN_ROSTER_MODEL_IDS.filter(
      (modelId) => getMinimumRequiredTier(modelId) === floor,
    );
    return {
      floor,
      modelIds,
      modelNames: modelIds
        .map((modelId) => getModelMetadataById(modelId)?.name)
        .filter((name): name is string => Boolean(name))
        .join(', '),
    };
  })
  .filter((tier) => tier.modelIds.length > 0);

export default function PricingPage() {
  const { t } = useTranslation('pricing');
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const session = useAuthStore(sessionStanding);
  const retrySession = useAuthStore((s) => s.retrySession);
  const { data: billing, isLoading: billingLoading, refetch: refetchBilling } = useBillingData();
  const accountSubscription = useBillingStore((s) => s.subscription);
  const billingPolicyReady = useBillingStore(isBillingPolicyReady);
  const accountError = useBillingStore((s) => s.error);
  const refreshAccount = useBillingStore((s) => s.refreshUser);
  const held = heldPlanOf(billing, accountSubscription);
  const planUnknown =
    session === 'signed-in' && held === null && !billingLoading && !billingPolicyReady;
  const accountKnown = (session === 'signed-in' || session === 'signed-out') && !planUnknown;
  const accountCheckFailed = session === 'unavailable' || (planUnknown && Boolean(accountError));
  const [recheckingAccount, setRecheckingAccount] = useState(false);
  const recheckAccount = useCallback(async () => {
    await Promise.all([retrySession(), refreshAccount(), refetchBilling()]);
  }, [refetchBilling, refreshAccount, retrySession]);
  useRecheckWhile(accountCheckFailed && session === 'signed-in', () => void recheckAccount());
  /**
   * /api/upgrade returns before the subscription webhook writes plan_tier, so
   * poll a bounded number of times until the plan moves.
   */
  const settleUpgradedPlan = useCallback(async () => {
    const planBeforeUpgrade = billing?.plan;
    for (let attempt = 0; attempt < UPGRADE_SETTLE_ATTEMPTS; attempt += 1) {
      const { data } = await refetchBilling();
      if (data?.plan && data.plan !== planBeforeUpgrade) return;
      await new Promise((resolve) => setTimeout(resolve, UPGRADE_SETTLE_INTERVAL_MS));
    }
  }, [billing?.plan, refetchBilling]);

  const { localizedPricing, pricingStatus } = useLocalizedPricing();
  const mounted = useMounted();
  const priceLocale = mounted ? undefined : SERVER_RENDER_PRICE_LOCALE;
  const [pendingPlan, setPendingPlan] = useState<CheckoutPlan | null>(null);
  const [portalPending, setPortalPending] = useState(false);
  const [checkoutFailure, setCheckoutFailure] = useState<{
    plan: CheckoutPlan;
    message: string;
  } | null>(null);
  const [upgradeConfirm, setUpgradeConfirm] = useState<UpgradeConfirmRequest | null>(null);
  const [waitlistRequest, setWaitlistRequest] = useState<UpgradeWaitlistRequest | null>(null);
  const [joinWaitlistOnOpen, setJoinWaitlistOnOpen] = useState(false);
  const [downgradePlan, setDowngradePlan] = useState<SelfServeIndividualPlanTier | null>(null);
  const [teamSeats, setTeamSeats] = useState<number>(MIN_PURCHASABLE_SEATS);
  const [teamPremiumSeatsChoice, setTeamPremiumSeatsChoice] = useState<number>(0);
  const [teamAnnualChoice, setTeamAnnualChoice] = useState<boolean | null>(null);
  const [subscribedInterval, setSubscribedInterval] = useState<BillingInterval | null>(null);
  const [audience, setAudience] = useState<Audience>('individual');
  const [pickedPlan, setPickedPlan] = useState<string | null>(null);

  useEffect(() => {
    const revealTeamPricing = () => {
      if (['#pricing-team-title', '#pricing-enterprise-title'].includes(window.location.hash)) {
        if (audience !== 'business') {
          setAudience('business');
        } else {
          document
            .getElementById(window.location.hash.slice(1))
            ?.scrollIntoView?.({ block: 'start' });
        }
        const requestedSeats = Number.parseInt(
          new URLSearchParams(window.location.search).get('seats') ?? '',
          10,
        );
        if (
          Number.isInteger(requestedSeats) &&
          requestedSeats >= MIN_PURCHASABLE_SEATS &&
          requestedSeats <= MAX_PURCHASABLE_SEATS
        ) {
          setTeamSeats(requestedSeats);
        }
      }
    };

    revealTeamPricing();
    window.addEventListener('hashchange', revealTeamPricing);
    return () => window.removeEventListener('hashchange', revealTeamPricing);
  }, [audience]);

  const localLabel = formatPrivacyModeLabel('local');
  const byokLabel = t('byok');

  const pro = BILLING_PLAN_PRICING.premium;
  const team = BILLING_PLAN_PRICING.team;

  const localizedPlans = localizedPricing?.plans;
  const premiumPrice = localizedPricePerMonth(localizedPlans, 'premium', 'monthly', priceLocale);
  const freePrice = localizedFreePrice(localizedPlans, priceLocale);
  const maxPrice = localizedPricePerMonth(localizedPlans, 'max', 'monthly', priceLocale);
  const ultraPrice = localizedPricePerMonth(localizedPlans, 'ultra', 'monthly', priceLocale);
  const teamSeatPrice = localizedPricePerMonth(localizedPlans, 'team', 'monthly', priceLocale);
  const teamTotalPrice = formatLocalizedAmount(
    localizedPlans?.team.monthly,
    team.monthlyPriceUsd,
    priceLocale,
    1,
    teamSeats,
  );
  const hasActivePaidPlan =
    held !== null &&
    !isFreeBillingPlanTier(held.plan) &&
    ['active', 'trialing'].includes(held.status);
  const stripeSubscriber =
    hasActivePaidPlan && accountSubscription?.subscription_source === 'stripe';
  const paymentOverdue =
    held !== null &&
    !isFreeBillingPlanTier(held.plan) &&
    ['past_due', 'unpaid'].includes(held.status);

  useEffect(() => {
    if (!stripeSubscriber) return;
    let cancelled = false;
    fetchPlanChangeState()
      .then((state) => {
        if (!cancelled) setSubscribedInterval(state.price?.interval ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [stripeSubscriber]);

  const teamYearlyAvailable = teamYearlyCheckoutReady(localizedPlans);
  const teamAnnual =
    teamAnnualChoice ?? (hasActivePaidPlan ? subscribedInterval === 'yearly' : true);
  const teamInterval = teamBillingInterval(localizedPlans, teamAnnual);
  const teamSavingsPct = annualSavingsPct(team);
  const teamYearlySeatPricePerMonth = localizedPricePerMonth(
    localizedPlans,
    'team',
    'yearly',
    priceLocale,
  );
  const teamPremium = BILLING_PLAN_PRICING.team_premium;
  const teamSeatEntry = localizedPlans?.team[teamInterval];
  const premiumSeatEntry = localizedPlans?.team_premium?.[teamInterval];
  const premiumSeatsOffered =
    !hasActivePaidPlan &&
    (premiumSeatEntry?.currency ?? 'usd').toLowerCase() ===
      (teamSeatEntry?.currency ?? 'usd').toLowerCase();
  const teamPremiumSeats = premiumSeatsOffered ? Math.min(teamPremiumSeatsChoice, teamSeats) : 0;
  const teamStandardSeats = teamSeats - teamPremiumSeats;
  const teamYearlyTotalPrice = formatLocalizedAmount(
    localizedPlans?.team.yearly,
    team.yearlyPriceUsd,
    priceLocale,
    1,
    teamSeats,
  );
  const teamMixedTotalPrice =
    teamSeatEntry && premiumSeatEntry
      ? formatPlanAmount(
          (teamSeatEntry.amountMinor * teamStandardSeats +
            premiumSeatEntry.amountMinor * teamPremiumSeats) /
            10 ** currencyMinorUnitDigits(teamSeatEntry.currency),
          teamSeatEntry.currency,
          priceLocale,
        )
      : formatPlanAmount(
          (teamInterval === 'yearly' ? team.yearlyPriceUsd : team.monthlyPriceUsd) *
            teamStandardSeats +
            (teamInterval === 'yearly' ? teamPremium.yearlyPriceUsd : teamPremium.monthlyPriceUsd) *
              teamPremiumSeats,
          'USD',
          priceLocale,
        );
  const { status: upgradeAccess } = useUpgradeWaitlistStatus({
    enabled: Boolean(user) && !hasActivePaidPlan,
  });
  const upgradesWaitlisted =
    Boolean(user) &&
    !hasActivePaidPlan &&
    upgradeAccess !== null &&
    upgradeNeedsWaitlist(upgradeAccess);
  const planActionsReachBilling =
    Boolean(user) &&
    (hasActivePaidPlan ||
      paymentOverdue ||
      (upgradeAccess !== null && !upgradeNeedsWaitlist(upgradeAccess)));
  const waitlistSelectionDisabled =
    pendingPlan !== null || !accountKnown || (Boolean(user) && billingLoading);
  const paidPlanSelectionDisabled =
    pendingPlan !== null ||
    !accountKnown ||
    (Boolean(user) && billingLoading) ||
    (Boolean(user) && hasActivePaidPlan && !billingPolicyReady) ||
    !CHECKOUT_ENABLED ||
    (Boolean(user) && !hasActivePaidPlan && pricingStatus !== 'ready');
  const showsCheckoutAvailability =
    Boolean(user) && !hasActivePaidPlan && !paymentOverdue && !upgradesWaitlisted;

  function selectedInterval(plan: CheckoutPlan): BillingInterval {
    return isPerSeatBillingPlan(plan) ? teamInterval : 'monthly';
  }

  function isPlanCheckoutReady(plan: CheckoutPlan): boolean {
    if (!user || hasActivePaidPlan) return true;
    return planCheckoutReady(localizedPlans, plan, selectedInterval(plan));
  }

  const unavailableCheckoutPlans: CheckoutPlan[] =
    showsCheckoutAvailability && pricingStatus === 'ready'
      ? SELF_SERVE_PAID_PLAN_TIERS.filter((plan) => !isPlanCheckoutReady(plan))
      : [];

  function planRelationship(plan: CheckoutPlan): 'upgrade' | 'current' | 'lower' {
    if (!hasActivePaidPlan || !held) return 'upgrade';

    // An owned per-seat plan still offers more seats through the upgrade path.
    if (isPerSeatBillingPlan(plan) && isPerSeatBillingPlan(held.plan)) return 'upgrade';
    if (held.plan === plan) return 'current';

    // Leaving a per-seat plan for an individual one would strand the other seats.
    if (isPerSeatBillingPlan(held.plan)) return 'lower';

    // Team has no rank on the individual ladder, but it IS reachable from any
    // individual plan: the upgrade route accepts premium/max/ultra -> team.
    if (isPerSeatBillingPlan(plan)) return 'upgrade';

    const currentIndex = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.indexOf(
      held.plan as SelfServeIndividualPlanTier,
    );
    const targetIndex = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.indexOf(
      plan as SelfServeIndividualPlanTier,
    );
    return currentIndex < 0 || targetIndex < 0 || targetIndex < currentIndex ? 'lower' : 'upgrade';
  }

  async function openPortalFromPricing() {
    if (portalPending) return;
    setPortalPending(true);
    try {
      await openBillingPortal();
    } catch (error) {
      toast.error(toUserMessage(error, 'Could not open the billing portal.'));
      setPortalPending(false);
    }
  }

  function renderPlanAction(plan: CheckoutPlan, upgradeLabel: string) {
    if (session === 'checking') {
      return (
        <button type="button" className="s-btn" data-kind="dark" disabled>
          {t('accountChecking')}
        </button>
      );
    }
    if (!accountKnown) {
      return (
        <button type="button" className="s-btn" data-kind="dark" disabled>
          {upgradeLabel}
        </button>
      );
    }
    if (paymentOverdue) {
      return (
        <Link href="/settings/billing" className="s-btn" data-kind="line">
          Update payment
        </Link>
      );
    }
    const relationship = planRelationship(plan);
    if (relationship === 'current') {
      return (
        <button type="button" className="s-btn" data-kind="dark" disabled>
          Current plan
        </button>
      );
    }
    if (relationship === 'lower') {
      if (billingPolicyReady && accountSubscription?.subscription_source !== 'stripe') {
        return (
          <Link
            href={billingOwnerPlanActionHref(accountSubscription)}
            className="s-btn"
            data-kind="line"
          >
            {billingOwnerPlanActionLabel(accountSubscription)}
          </Link>
        );
      }
      if (held && isSelfServeIndividualPlanTier(held.plan) && isSelfServeIndividualPlanTier(plan)) {
        return (
          <button
            type="button"
            className="s-btn"
            data-kind="line"
            disabled={!billingPolicyReady}
            onClick={() => setDowngradePlan(plan)}
          >
            {t('switchToPlanCta', { plan: BILLING_PLAN_PRICING[plan].label })}
          </button>
        );
      }
      return (
        <button
          type="button"
          className="s-btn"
          data-kind="line"
          disabled={portalPending}
          onClick={() => void openPortalFromPricing()}
        >
          {portalPending ? 'Opening billing…' : 'Manage billing'}
        </button>
      );
    }
    if (
      hasActivePaidPlan &&
      billingPolicyReady &&
      accountSubscription?.subscription_source !== 'stripe'
    ) {
      return (
        <Link
          href={billingOwnerPlanActionHref(accountSubscription)}
          className="s-btn"
          data-kind="line"
        >
          {billingOwnerPlanActionLabel(accountSubscription)}
        </Link>
      );
    }
    const selectionDisabled = upgradesWaitlisted
      ? waitlistSelectionDisabled
      : paidPlanSelectionDisabled || !isPlanCheckoutReady(plan);
    const planLabel = BILLING_PLAN_PRICING[plan].label;
    if (upgradesWaitlisted && upgradeAccess?.joinedPlans.includes(plan)) {
      return (
        <>
          <p>{t('onPlanWaitlistNote')}</p>
          <button
            type="button"
            className="s-btn"
            data-kind="line"
            aria-label={t('enterAccessCodeForPlan', { plan: planLabel })}
            disabled={selectionDisabled}
            onClick={() => void handleUpgrade(plan)}
          >
            {t('enterAccessCodeCta')}
          </button>
        </>
      );
    }
    return (
      <button
        type="button"
        className="s-btn"
        data-kind="dark"
        disabled={selectionDisabled}
        onClick={() => void handleUpgrade(plan, upgradesWaitlisted)}
      >
        {upgradesWaitlisted ? t('joinPlanWaitlistCta', { plan: planLabel }) : upgradeLabel}
      </button>
    );
  }

  async function handleUpgrade(plan: CheckoutPlan, joinWaitlist = false) {
    if (!accountKnown) return;
    if (!user) {
      const returnTo = isPerSeatBillingPlan(plan)
        ? `/pricing?seats=${teamSeats}#pricing-team-title`
        : '/pricing';
      router.push(webEntryHref(returnTo));
      return;
    }

    const request: UpgradeWaitlistRequest = {
      plan,
      billingInterval: selectedInterval(plan),
      ...(isPerSeatBillingPlan(plan) ? { seats: teamSeats, premiumSeats: teamPremiumSeats } : {}),
    };
    setCheckoutFailure(null);
    if (!hasActivePaidPlan) {
      setPendingPlan(plan);
      let needsWaitlist: boolean;
      try {
        const access = (await resolveUpgradeWaitlistStatus(user.id)) ?? upgradeAccess;
        if (access === null) {
          setCheckoutFailure({ plan, message: CHECKOUT_AVAILABILITY_ERROR_NOTICE });
          return;
        }
        needsWaitlist = upgradeNeedsWaitlist(access);
      } catch (error) {
        setCheckoutFailure({ plan, message: checkoutFailureMessage(error) });
        return;
      } finally {
        setPendingPlan(null);
      }
      if (needsWaitlist) {
        setJoinWaitlistOnOpen(joinWaitlist);
        setWaitlistRequest(request);
        return;
      }
    }

    if (!CHECKOUT_ENABLED) {
      toast.error('Checkout is temporarily unavailable. Please try again later.');
      return;
    }

    if (!hasActivePaidPlan && !isPlanCheckoutReady(plan)) {
      toast.error(`${BILLING_PLAN_PRICING[plan].label} checkout is unavailable in your region.`);
      return;
    }

    // A mid-cycle upgrade charges the saved card at once, so it needs explicit assent first.
    if (hasActivePaidPlan) {
      if (!billingPolicyReady) {
        toast.error('Billing details are still loading. Please try again in a moment.');
        return;
      }
      if (accountSubscription?.subscription_source !== 'stripe') {
        toast.error(billingOwnerPlanChangeMessage(accountSubscription));
        return;
      }
      // Team stays on the dialog: its price depends on a seat count and interval
      // chosen here, which /upgrade/[plan] has no picker for.
      if (!isPerSeatBillingPlan(plan)) {
        router.push(`/upgrade/${plan}`);
        return;
      }
      setUpgradeConfirm({
        plan,
        billingInterval: teamInterval,
        ...(isPerSeatBillingPlan(plan) ? { seats: teamSeats } : {}),
        ...(isPerSeatBillingPlan(held?.plan) ? { seatChange: true } : {}),
      });
      return;
    }

    setPendingPlan(plan);
    try {
      await startInitialCheckout(request);
    } catch (error) {
      if (error instanceof UpgradeAccessRequiredError) {
        setJoinWaitlistOnOpen(false);
        setWaitlistRequest(request);
        return;
      }
      if (error instanceof AgeConfirmationRequiredError) {
        // Age is confirmed before Stripe is reached; the buyer returns to the same selection.
        router.push(ageConfirmationHref(pricingReturnPath(plan)));
        return;
      }
      setCheckoutFailure({ plan, message: checkoutFailureMessage(error) });
    } finally {
      setPendingPlan(null);
    }
  }

  function pricingReturnPath(plan: CheckoutPlan): string {
    return isPerSeatBillingPlan(plan)
      ? `/pricing?seats=${teamSeats}#pricing-team-title`
      : '/pricing';
  }

  function checkoutFailureMessage(error: unknown): string {
    return toUserMessage(error, t('checkoutFailed'));
  }

  async function startInitialCheckout(request: UpgradeWaitlistRequest) {
    if (!user) throw new Error('Please sign in to upgrade.');
    setPendingPlan(request.plan);
    const toastId = toast.loading(t('redirectingToCheckout'));
    try {
      if (isPremiumPlanTier(request.plan)) {
        await upgradeToPremiumPlan();
      } else if (isMaxPlanTier(request.plan)) {
        await upgradeToMaxPlan();
      } else if (isUltraPlanTier(request.plan)) {
        await upgradeToUltraPlan();
      } else if (isPerSeatBillingPlan(request.plan)) {
        await upgradeToTeamPlan({
          seats: request.seats ?? MIN_PURCHASABLE_SEATS,
          ...(request.premiumSeats ? { premiumSeats: request.premiumSeats } : {}),
          ...(request.billingInterval === 'yearly' ? { billingPeriod: 'yearly' } : {}),
        });
      }
      toast.dismiss(toastId);
    } catch (err) {
      toast.dismiss(toastId);
      throw err;
    } finally {
      setPendingPlan(null);
    }
  }

  const freeHref = user ? '/' : WEB_ENTRY_HREF;

  const usageExplainer = pricingUsageExplainer(t);
  const comingSoon = t('models:selector.comingSoon');

  const teamFeatures = teamPlanFeatures(t, 'summary');
  const teamSeatTypeRows = teamSeatRows(t, localizedPlans, teamInterval, priceLocale, 'summary');
  const premiumSeatUsage =
    audience === 'business'
      ? teamSeatRows(t, localizedPlans, teamInterval, priceLocale).find(
          (row) => row.type === 'premium',
        )?.description
      : null;

  const individualCards = INDIVIDUAL_PLAN_CARDS.filter((plan) =>
    isPlanSelectableOnSurface(plan, 'web'),
  );
  const shownPlan = individualCards.find((plan) => plan === pickedPlan) ?? individualCards[0];
  const individualPrices: Record<IndividualPlanCard, string> = {
    free: freePrice,
    premium: premiumPrice,
    max: maxPrice,
    ultra: ultraPrice,
  };

  const comparedPlanIds = COMPARED_PLANS.filter(
    (plan) =>
      isPlanSelectableOnSurface(plan, 'web') &&
      (audience === 'individual'
        ? !isPerSeatBillingPlan(plan) && !isEnterprisePlanTier(plan)
        : isPerSeatBillingPlan(plan) || isEnterprisePlanTier(plan)),
  );
  const perMonthPrice = (price: string) => `${price}${t('perMonth')}`;
  const comparedPlanPrices: Record<ComparedPlan, Pick<PlanComparisonPlan, 'price' | 'billing'>> = {
    free: { price: perMonthPrice(freePrice) },
    premium: { price: perMonthPrice(premiumPrice) },
    max: { price: perMonthPrice(maxPrice) },
    ultra: { price: perMonthPrice(ultraPrice) },
    team: {
      price: `${teamInterval === 'yearly' ? teamYearlySeatPricePerMonth : teamSeatPrice} ${t('perSeatPricingSub')}`,
      billing: `${t('seatStandardName')}, ${teamInterval === 'yearly' ? t('billedYearly') : t('billedMonthly')}`,
    },
    enterprise: { price: t('custom') },
  };
  function comparisonAction(plan: ComparedPlan): PlanComparisonPlan['action'] {
    if (isEnterprisePlanTier(plan)) return { href: '/contact-sales', label: t('contactSalesCta') };
    if (isFreeBillingPlanTier(plan)) return freePlanLink() ?? undefined;
    if (!accountKnown || paymentOverdue || !CHECKOUT_ENABLED) return undefined;
    if (planRelationship(plan) !== 'upgrade' || upgradesWaitlisted) return undefined;
    if (hasActivePaidPlan && accountSubscription?.subscription_source !== 'stripe')
      return undefined;
    if (!isPlanCheckoutReady(plan)) return undefined;
    return {
      href: isPerSeatBillingPlan(plan) ? '#pricing-team-title' : `/upgrade/${plan}`,
      label: planCtaLabel(plan, t),
    };
  }
  const comparisonPlans: PlanComparisonPlan[] = comparedPlanIds.map((plan) => ({
    planId: plan,
    label: BILLING_PLAN_PRICING[plan].label,
    ...comparedPlanPrices[plan],
    action: comparisonAction(plan),
  }));

  const enterpriseFeatures = [
    ...(planCapabilityReleased('enterprise_controls')
      ? [t('enterpriseIncludesSso'), t('enterpriseIncludesAudit'), t('enterpriseIncludesRetention')]
      : []),
    t('enterpriseIncludesContract'),
  ];

  const faqEntries = [
    {
      id: 'free',
      question: t('faqFreeQuestion'),
      answers: [
        t('freeTierBody'),
        t('freeLocalByok', { surface: SURFACE_NAMES.cli, status: pricingSurfaceStatus('cli', t) }),
      ],
    },
    {
      id: 'billing',
      question: t('faqBillingQuestion'),
      answers: [
        t('faqBillingAnswer', {
          premium: BILLING_PLAN_PRICING.premium.label,
          max: BILLING_PLAN_PRICING.max.label,
          ultra: BILLING_PLAN_PRICING.ultra.label,
          team: team.label,
        }),
      ],
    },
    { id: 'change', question: t('faqChangeQuestion'), answers: [t('faqChangeAnswer')] },
    {
      id: 'seats',
      question: t('faqSeatsQuestion', { team: team.label }),
      answers: [t('faqSeatsAnswer', { team: team.label, seats: MIN_PURCHASABLE_SEATS })],
    },
    { id: 'training', question: t('faqTrainingQuestion'), answers: [t('faqTrainingAnswer')] },
  ];

  const comparisonRow = (
    id: string,
    label: string,
    cell: (plan: ComparedPlan) => PlanComparisonCell,
    note?: string,
  ): PlanComparisonRow => ({
    id,
    label,
    ...(note ? { note } : {}),
    cells: Object.fromEntries(comparedPlanIds.map((plan) => [plan, cell(plan)])),
  });
  const capabilityRow = (capability: BillingPlanCapability, note?: string) =>
    comparisonRow(
      capability,
      planCapabilityLabel(capability),
      (plan) => capabilityCell(plan, capability, comingSoon),
      note,
    );
  const mediaRow = (
    capability: 'image_generation' | 'video_generation',
    category: FreeQuotaMediaCategory,
  ) =>
    comparisonRow(
      capability,
      planCapabilityLabel(capability),
      (plan) => mediaCapabilityCell(plan, category, t),
      capabilityService(category) === 'pick' ? t('comparePickModelNote') : undefined,
    );
  const usageCell = (plan: ComparedPlan): PlanComparisonCell => {
    if (isEnterprisePlanTier(plan)) return textCell(t('custom'));
    const lines = usageComparisonCopy(plan, t);
    if (lines.length > 0) return textCell(...lines);
    const withoutBaseline = USAGE_WITHOUT_BASELINE_KEY[plan];
    if (withoutBaseline) return textCell(t(withoutBaseline));
    return canUseBillingPlanCapability(plan, 'managed_chat') ? INCLUDED_CELL : EXCLUDED_CELL;
  };

  const comparisonGroups: PlanComparisonGroup[] = [
    {
      id: 'usage',
      label: t('compareGroupUsage'),
      rows: [
        capabilityRow('managed_chat', pricingManagedChatSurfaceNote(t)),
        comparisonRow('managedUsage', t('compareRowManagedUsage'), usageCell),
        comparisonRow('contextWindow', t('compareRowContextWindow'), (plan) =>
          contextWindowCell(plan, t),
        ),
        comparisonRow('concurrentChats', t('compareRowConcurrentChats'), (plan) =>
          countCell(getBillingPlanProductLimits(plan)?.maxConcurrentTurns, t),
        ),
      ],
    },
    {
      id: 'models',
      label: t('compareGroupModels'),
      rows: MODEL_TIERS.map((tier) =>
        comparisonRow(
          `models-${tier.floor}`,
          t(MODEL_TIER_LABEL_KEYS[tier.floor]),
          (plan) =>
            tier.modelIds.every((modelId) => canAccessModelForSubscriptionTier(modelId, plan))
              ? INCLUDED_CELL
              : EXCLUDED_CELL,
          tier.modelNames,
        ),
      ),
    },
    {
      id: 'research',
      label: t('compareGroupResearch'),
      rows: [
        capabilityRow('deep_research'),
        capabilityRow('agi_work'),
        mediaRow('image_generation', 'image'),
        mediaRow('video_generation', 'video'),
      ],
    },
    {
      id: 'projects',
      label: t('compareGroupProjects'),
      rows: [
        comparisonRow('projects', planCapabilityLabel('projects'), (plan) =>
          limitCell(getBillingPlanProductLimits(plan)?.projects, t),
        ),
        comparisonRow('knowledgeStorage', t('compareRowKnowledgeStorage'), (plan) =>
          limitCell(getBillingPlanProductLimits(plan)?.knowledgeStorageBytes, t, (bytes) =>
            formatBytes(bytes, 0),
          ),
        ),
        comparisonRow('monthlyDownloads', t('compareRowMonthlyDownloads'), (plan) =>
          limitCell(getBillingPlanProductLimits(plan)?.monthlyDownloadBytes, t, (bytes) =>
            formatBytes(bytes, 1),
          ),
        ),
        comparisonRow('attachmentSize', t('compareRowAttachmentSize'), (plan) =>
          limitCell(getBillingPlanProductLimits(plan)?.maxAttachmentBytes, t, (bytes) =>
            formatBytes(bytes, 0),
          ),
        ),
        comparisonRow('officeFiles', t('compareRowOfficeFiles'), (plan) =>
          capabilityCell(plan, 'chat_tools', comingSoon),
        ),
        capabilityRow('memory_personalization'),
        comparisonRow('voice', t('compareRowVoice'), (plan) => voiceCell(plan, t)),
      ],
    },
    {
      id: 'tools',
      label: t('compareGroupTools'),
      rows: [
        capabilityRow('skills'),
        comparisonRow(
          'connectors',
          planCapabilityLabel('connectors'),
          (plan) => connectorsCell(plan, t, comingSoon),
          connectorFeatureNote(),
        ),
        comparisonRow(
          'customMcp',
          t('compareRowCustomMcp'),
          (plan) =>
            connectorLimitCell(getBillingPlanProductLimits(plan)?.customMcpServers, t, comingSoon),
          connectorFeatureNote(),
        ),
        comparisonRow('scheduledTasks', t('compareRowScheduledTasks'), (plan) =>
          countCell(getBillingPlanProductLimits(plan)?.maxScheduledTasks, t),
        ),
        comparisonRow('sandboxes', t('compareRowSandboxes'), (plan) => sandboxCell(plan, t)),
        capabilityRow('remote_control'),
        capabilityRow('managed_api'),
        capabilityRow('developer_surfaces', pricingDeveloperSurfaceNote(t)),
      ],
    },
    {
      id: 'admin',
      label: t('compareGroupAdmin'),
      rows: [
        capabilityRow('team_admin'),
        capabilityRow('enterprise_controls'),
        comparisonRow(
          'trainingData',
          t('compareRowTrainsOnContent'),
          () => textCell(t('compareNo')),
          t('compareTrainingProviderNote'),
        ),
      ],
    },
  ];

  function renderCheckoutError(plan: CheckoutPlan) {
    if (checkoutFailure?.plan !== plan) return null;
    return <p role="alert">{checkoutFailure.message}</p>;
  }

  function renderRegionNotice(plan: CheckoutPlan) {
    if (!unavailableCheckoutPlans.includes(plan)) return null;
    return <p role="status">{checkoutUnavailableNotice(plan)}</p>;
  }

  // A paying account does not "start" Free: it leaves a paid plan, which happens in billing
  // (cancel at period end for Stripe, or the store or administrator that owns the plan).
  // Null for an account already on Free, and while whose account this is stays unknown.
  // The Free card and the comparison table both use it.
  function freePlanLink(): { href: string; label: string } | null {
    if (mounted && !accountKnown) return null;
    if (user && (hasActivePaidPlan || paymentOverdue)) {
      const stripeOwned =
        !billingPolicyReady || accountSubscription?.subscription_source === 'stripe';
      return {
        href: stripeOwned ? '/settings/billing' : billingOwnerPlanActionHref(accountSubscription),
        label: stripeOwned ? t('freeCtaPaid') : billingOwnerPlanActionLabel(accountSubscription),
      };
    }
    if (user && held && isFreeBillingPlanTier(held.plan)) return null;
    return { href: freeHref, label: t('freeCta') };
  }

  function renderFreeAction() {
    const link = freePlanLink();
    if (!link) {
      return (
        <button type="button" className="s-btn" data-kind="dark" disabled>
          {accountKnown ? t('currentPlan') : t('freeCta')}
        </button>
      );
    }
    return (
      <Link href={link.href} className="s-btn" data-kind="line">
        {link.label}
      </Link>
    );
  }

  function renderIndividualPlan(plan: IndividualPlanCard, index: number) {
    const lead = planFeatureLead(plan, t);
    const hasUsageFootnote = isUltraPlanTier(plan);
    const usageFootnote = hasUsageFootnote ? 'pricing-ultra-usage-note' : undefined;
    return (
      <article
        key={plan}
        className={`${styles['plan']} s-arrive`}
        style={{ '--s-i': index } as CSSProperties}
        data-column={index}
        data-picked={plan === shownPlan || undefined}
        aria-describedby={usageFootnote}
      >
        <h2 className={styles['name']} data-part="plan-name">
          {BILLING_PLAN_PRICING[plan].label}
        </h2>
        <div className={styles['money']}>
          <p className={styles['figure']}>
            <span className={styles['amount']}>{individualPrices[plan]}</span>
            <span>{t('perMonth')}</span>
          </p>
          <p className={styles['billed']}>
            {isFreeBillingPlanTier(plan) ? t('freeNote') : t('billedMonthlyNote')}
          </p>
        </div>
        <p className={styles['body']} data-part="plan-body">
          {planTierBody(plan, t)}
          {hasUsageFootnote ? <span aria-hidden="true">*</span> : null}
        </p>
        <div className={styles['act']} data-part="plan-action">
          {isFreeBillingPlanTier(plan) ? (
            renderFreeAction()
          ) : (
            <>
              {renderPlanAction(plan, planCtaLabel(plan, t))}
              {renderCheckoutError(plan)}
              {renderRegionNotice(plan)}
            </>
          )}
        </div>
        <ul className={styles['features']} role="list" data-part="plan-features">
          {lead ? (
            <li className={styles['lead']}>
              {lead}
              {hasUsageFootnote ? <span aria-hidden="true">*</span> : null}
            </li>
          ) : null}
          {individualPlanFeatures(plan, t, 'summary').map((feature) => (
            <li key={feature}>
              <Check aria-hidden="true" strokeWidth={2} />
              <span>
                {feature}
                {hasUsageFootnote ? <span aria-hidden="true">*</span> : null}
              </span>
            </li>
          ))}
          {hasUsageFootnote ? (
            <li id={usageFootnote} className={styles['footnote']}>
              * {t('ultraUsageFootnote')}
            </li>
          ) : null}
        </ul>
      </article>
    );
  }

  return (
    <>
      <SitePage>
        <div className={styles['sheet']}>
          <div className={`s-wrap ${styles['top']}`}>
            <div className={styles['intro']}>
              <div className={styles['title']}>
                <h1 id="pricing-hero-title" className="s-hero">
                  {t('pageTitle')}
                </h1>
                <p>{t('pageSubline')}</p>
              </div>
              <div className={styles['switch']}>
                <Segmented
                  label={t('pageTitle')}
                  part="audience"
                  value={audience}
                  onChange={setAudience}
                  segments={[
                    {
                      value: 'individual',
                      label: t('individualEyebrow'),
                      controls: 'pricing-individual-plans',
                    },
                    {
                      value: 'business',
                      label: t('businessAudience', {
                        team: team.label,
                        enterprise: BILLING_PLAN_PRICING.enterprise.label,
                      }),
                      controls: 'pricing-business-plans',
                    },
                  ]}
                />
              </div>
              {!CHECKOUT_ENABLED ? (
                <p role="status" className={styles['notice']}>
                  {CHECKOUT_DISABLED_NOTICE}
                </p>
              ) : null}
              {accountCheckFailed || recheckingAccount ? (
                <div className={styles['notice']}>
                  <p role="alert">{t('accountCheckFailed')}</p>
                  <button
                    type="button"
                    className="s-btn"
                    data-kind="line"
                    disabled={recheckingAccount}
                    onClick={() => {
                      setRecheckingAccount(true);
                      void recheckAccount().finally(() => setRecheckingAccount(false));
                    }}
                  >
                    {recheckingAccount ? t('accountChecking') : t('accountCheckRetry')}
                  </button>
                </div>
              ) : null}
              {planActionsReachBilling ? (
                <div className={styles['serviceNotices']}>
                  <ServiceNotices scope="billing" />
                </div>
              ) : null}
              {paymentOverdue ? (
                <p role="alert" className={styles['notice']}>
                  Your last payment didn&rsquo;t go through. Pay the open invoice or update your
                  payment method in <Link href="/settings/billing">Billing</Link> before you change
                  plans.
                </p>
              ) : null}
              {showsCheckoutAvailability && pricingStatus === 'loading' ? (
                <p role="status" className={styles['notice']}>
                  {CHECKOUT_AVAILABILITY_LOADING_NOTICE}
                </p>
              ) : null}
              {showsCheckoutAvailability && pricingStatus === 'error' ? (
                <p role="alert" className={styles['notice']}>
                  {CHECKOUT_AVAILABILITY_ERROR_NOTICE}
                </p>
              ) : null}
            </div>

            <section className={styles['offers']} aria-labelledby="pricing-hero-title">
              <div
                className={styles['picker']}
                role="group"
                aria-label={t('compareColPlan')}
                hidden={audience !== 'individual'}
              >
                {individualCards.map((plan) => (
                  <button
                    key={plan}
                    type="button"
                    aria-pressed={plan === shownPlan}
                    onClick={() => setPickedPlan(plan)}
                  >
                    <span>{BILLING_PLAN_PRICING[plan].label}</span>{' '}
                    <span>{individualPrices[plan]}</span>
                  </button>
                ))}
              </div>
              <div
                id="pricing-individual-plans"
                className={styles['plans']}
                hidden={audience !== 'individual'}
              >
                {individualCards.map(renderIndividualPlan)}
              </div>

              <div
                id="pricing-business-plans"
                className={styles['business']}
                hidden={audience !== 'business'}
              >
                <article className={styles['team']} data-part="team">
                  <div className={styles['teamHead']}>
                    <h2 id="pricing-team-title" className={styles['name']}>
                      {team.label}
                    </h2>
                    {teamYearlyAvailable ? (
                      <Segmented
                        label="Team billing cadence"
                        value={teamAnnual ? 'yearly' : 'monthly'}
                        onChange={(interval) => setTeamAnnualChoice(interval === 'yearly')}
                        segments={[
                          { value: 'monthly', label: t('monthly') },
                          { value: 'yearly', label: t('annual') },
                        ]}
                      />
                    ) : null}
                  </div>
                  <p className={styles['body']}>{planTierBody('team', t)}</p>
                  <ul className={styles['seats']} role="list">
                    {teamSeatTypeRows.map((row) => (
                      <li key={row.type} className={styles['seat']} data-part="seat-row">
                        <h3 className={styles['seatName']}>{row.name}</h3>
                        <p className={styles['seatPrice']} data-part="seat-price">
                          <span key={row.price} className={styles['seatAmount']}>
                            {row.price}
                          </span>{' '}
                          <span>{t('perSeatPricingSub')}</span>
                        </p>
                        <p className={styles['seatDetail']}>{row.description}</p>
                        {row.alternate ? (
                          <p className={styles['seatDetail']}>{row.alternate}</p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  <p className={styles['seatBilling']} data-part="seat-billing">
                    {teamInterval === 'yearly' ? t('billedYearly') : t('billedMonthly')}
                    {teamYearlyAvailable && teamSavingsPct > 0 ? (
                      <>
                        {', '}
                        <span>{t('annualSave', { pct: teamSavingsPct })}</span>
                      </>
                    ) : null}
                  </p>
                  <div className={styles['order']}>
                    <div className={styles['count']}>
                      <label htmlFor="team-seat-count">{t('seatCountLabel')}</label>
                      <input
                        id="team-seat-count"
                        className="s-input"
                        type="number"
                        inputMode="numeric"
                        min={MIN_PURCHASABLE_SEATS}
                        max={MAX_PURCHASABLE_SEATS}
                        step={1}
                        value={teamSeats}
                        onChange={(event) => {
                          const parsed = Number.parseInt(event.target.value, 10);
                          if (!Number.isFinite(parsed)) {
                            setTeamSeats(MIN_PURCHASABLE_SEATS);
                            return;
                          }
                          setTeamSeats(
                            Math.min(
                              Math.max(parsed, MIN_PURCHASABLE_SEATS),
                              MAX_PURCHASABLE_SEATS,
                            ),
                          );
                        }}
                      />
                    </div>
                    {premiumSeatsOffered ? (
                      <div className={styles['count']}>
                        <label htmlFor="team-premium-seat-count">
                          {t('premiumSeatCountLabel')}
                        </label>
                        <input
                          id="team-premium-seat-count"
                          className="s-input"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={teamSeats}
                          step={1}
                          value={teamPremiumSeats}
                          onChange={(event) => {
                            const parsed = Number.parseInt(event.target.value, 10);
                            setTeamPremiumSeatsChoice(
                              Number.isFinite(parsed)
                                ? Math.min(Math.max(parsed, 0), teamSeats)
                                : 0,
                            );
                          }}
                        />
                      </div>
                    ) : (
                      <p className={styles['orderNote']}>
                        {hasActivePaidPlan
                          ? t('premiumSeatsInSettings')
                          : t('premiumSeatsUnavailable')}
                      </p>
                    )}
                  </div>
                  <p className={styles['total']}>
                    {teamPremiumSeats > 0
                      ? t(teamInterval === 'yearly' ? 'seatTotalMixedAnnual' : 'seatTotalMixed', {
                          standard: teamStandardSeats,
                          premium: teamPremiumSeats,
                          total: teamMixedTotalPrice,
                        })
                      : teamInterval === 'yearly'
                        ? t('seatTotalAnnual', { seats: teamSeats, total: teamYearlyTotalPrice })
                        : t('seatTotal', { seats: teamSeats, total: teamTotalPrice })}
                  </p>
                  <div className={styles['act']} data-part="plan-action">
                    {renderPlanAction(
                      'team',
                      isPerSeatBillingPlan(held?.plan)
                        ? t('changeSeatsCta')
                        : planCtaLabel('team', t),
                    )}
                    <p>{t('teamMinimumSeats', { seats: MIN_PURCHASABLE_SEATS })}</p>
                    {renderCheckoutError('team')}
                    {renderRegionNotice('team')}
                  </div>
                  <div className={styles['includes']}>
                    <ul className={styles['features']} role="list">
                      <li className={styles['lead']}>
                        {t('everythingInPlan', { plan: pro.label })}
                      </li>
                      {teamFeatures.map((feature) => (
                        <li key={feature}>
                          <Check aria-hidden="true" strokeWidth={2} />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="s-small">
                      <Link href="/contact-sales">{t('enterpriseContactLine')}</Link>
                    </p>
                  </div>
                </article>
                <article className={styles['enterprise']} data-part="enterprise">
                  <h2 id="pricing-enterprise-title" className={styles['name']}>
                    {BILLING_PLAN_PRICING.enterprise.label}
                  </h2>
                  <p className={styles['body']}>{t('enterpriseTagline')}</p>
                  <p className={`${styles['figure']} ${styles['money']}`}>
                    <span className={styles['amount']}>{t('custom')}</span>
                    <span>{t('customPricingSub')}</span>
                  </p>
                  <div className={styles['act']}>
                    <Link href="/contact-sales" className="s-btn" data-kind="dark">
                      {t('contactSalesCta')}
                    </Link>
                  </div>
                  <ul className={styles['features']} role="list">
                    <li className={styles['lead']}>
                      {t('everythingInPlan', { plan: team.label })}
                    </li>
                    {enterpriseFeatures.map((feature) => (
                      <li key={feature}>
                        <Check aria-hidden="true" strokeWidth={2} />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              </div>
            </section>

            <div className={styles['terms']}>
              <div>
                <p>{usageExplainer}</p>
                <Link href="#pricing-compare-title">{t('compareHeading')}</Link>
              </div>
              <p>
                {t('pricingFootnote')} <Link href="/refund-policy">{t('refundPolicyLink')}</Link>
              </p>
              <p>{PAID_UPGRADE_ACCESS_NOTE}</p>
            </div>
          </div>

          <div className="s-wrap">
            <section className={styles['compare']}>
              <div className={styles['compareHead']}>
                <h2 id="pricing-compare-title" className="s-h2">
                  {t('compareHeading')}
                </h2>
                <p className="s-small">
                  Follow one plan down. Answers in bold differ from the plan before it.
                </p>
                <p className={styles['routes']}>
                  <Link href={SUBSCRIPTION_GUIDE.path}>
                    Compare a multi-model plan with separate AI subscriptions
                  </Link>
                  <Link href="/ai-models">See every model by plan</Link>
                  <Link href="/compare">Compare with other AI apps</Link>
                </p>
              </div>
              <div
                className={styles['scroller']}
                role="region"
                aria-labelledby="pricing-compare-title"
                tabIndex={0}
              >
                <PlanComparisonTable
                  labelledBy="pricing-compare-title"
                  plans={comparisonPlans}
                  groups={comparisonGroups}
                  pickedPlanId={pickedPlan}
                  onPick={setPickedPlan}
                />
              </div>
              <div className={styles['compareNotes']}>
                <p data-part="local-note">
                  {t('compareLocalByokNote', {
                    localLabel,
                    byokLabel,
                    surface: SURFACE_NAMES.cli,
                    status: pricingSurfaceStatus('cli', t),
                  })}
                </p>
                {premiumSeatUsage ? (
                  <p>
                    {t('seatPremiumName')}: {premiumSeatUsage}
                  </p>
                ) : null}
              </div>
            </section>

            <section className={styles['questions']} aria-labelledby="pricing-faq-title">
              <h2 id="pricing-faq-title" className="s-h2">
                {t('faqHeading')}
              </h2>
              <div>
                <dl className={styles['answers']}>
                  {faqEntries.map((entry) => (
                    <div key={entry.id}>
                      <dt data-part="question">{entry.question}</dt>
                      {entry.answers.map((answer) => (
                        <dd key={answer}>{answer}</dd>
                      ))}
                    </div>
                  ))}
                </dl>
                <Link href="/faq" className={`s-link ${styles['more']}`}>
                  Read the FAQ
                </Link>
              </div>
            </section>
          </div>
        </div>
      </SitePage>
      <UpgradeConfirmDialog
        request={upgradeConfirm}
        onCancel={() => setUpgradeConfirm(null)}
        onConfirmed={() => {
          setUpgradeConfirm(null);
          toast.success('Your plan has been upgraded.');
          void settleUpgradedPlan();
        }}
      />
      <UpgradeWaitlistDialog
        request={waitlistRequest}
        joinOnOpen={joinWaitlistOnOpen}
        onClose={() => setWaitlistRequest(null)}
        onAccessGranted={startInitialCheckout}
      />
      <DowngradeReviewDialog
        open={downgradePlan !== null}
        initialPlan={downgradePlan}
        onClose={() => setDowngradePlan(null)}
        onScheduled={(state) => {
          setDowngradePlan(null);
          const change = state.scheduledChange;
          if (!change) return;
          toast.success(
            t('downgradeScheduledToast', {
              plan: BILLING_PLAN_PRICING[change.plan].label,
              date: formatBillingDate(change.effectiveAt) ?? '',
            }),
          );
        }}
      />
    </>
  );
}

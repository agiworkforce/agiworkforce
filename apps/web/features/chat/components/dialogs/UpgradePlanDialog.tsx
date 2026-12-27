'use client';

import { useCallback, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  BILLING_PLAN_PRICING,
  isBillingPlanTier,
  isEnterprisePlanTier,
  isFreeBillingPlanTier,
  isFreeOfChargePlanTier,
  isPlanSelectableOnSurface,
  isTeamPlanTier,
  subscriptionPlanTierOf,
  upgradeOfferTiers,
  type SelfServeIndividualPlanTier,
} from '@agiworkforce/types';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Badge,
  Button,
} from '@agiworkforce/ui';
import { cn } from '@shared/lib/utils';
import { ServiceNotices } from '@shared/components/ServiceNotices';
import { useUpgradeWaitlistStatus } from '@features/billing/hooks/use-upgrade-waitlist';
import { useAuthStore } from '@shared/stores/authentication-store';
import { sessionStanding } from '@shared/stores/session-standing';
import {
  resolveUpgradeAccess,
  type UpgradeAccess,
} from '@features/billing/services/upgrade-waitlist';
import type { SelectablePaidPlan } from '@features/billing/lib/plan-display';
import { useLocalizedPricing } from '@features/billing/hooks/use-localized-pricing';
import {
  CHECKOUT_AVAILABILITY_ERROR_NOTICE,
  CHECKOUT_AVAILABILITY_LOADING_NOTICE,
  CHECKOUT_DISABLED_NOTICE,
  checkoutState,
  checkoutUnavailableNotice,
  localizedFreePrice,
  localizedPricePerMonth,
  planCheckoutReady,
  teamBillingInterval,
  type CheckoutState,
  type LocalizedPlanPrices,
  type LocalizedPricingStatus,
} from '@features/billing/lib/localized-pricing';
import {
  BUSINESS_PLAN_CARDS,
  INDIVIDUAL_PLAN_CARDS,
  enterprisePlanFeatures,
  individualPlanFeatures,
  planCtaLabel,
  planFeatureLead,
  planTierBody,
  pricingUsageExplainer,
  teamPlanFeatures,
  teamSeatRows,
  type BusinessPlanCard,
  type PlanCard,
  type PricingT,
  type TeamSeatRow,
} from '@features/billing/lib/plan-card-copy';

export type UpgradeTarget = SelectablePaidPlan;
export type UpgradeAction = 'checkout' | 'join-waitlist' | 'open-waitlist';
export interface UpgradeContext {
  reason?: string;
}
type DialogUpgradeAccess = 'checking' | UpgradeAccess;

interface UpgradePlanDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentTier?: string;
  targetTier?: UpgradeTarget | null;
  reason?: string | null;
  waitlistApplies?: boolean;
  onUpgrade: (plan: UpgradeTarget, action: UpgradeAction) => void;
}

type Audience = 'individual' | 'business';
type Relationship = 'current' | 'upgrade' | 'included' | 'none';

interface PlanCardModel {
  id: PlanCard;
  name: string;
  price: string | null;
  priceSub: string;
  billing: string | null;
  seats: TeamSeatRow[];
  body: string;
  lead: string | null;
  features: string[];
}

const PLAN_ORDER: readonly PlanCard[] = [...INDIVIDUAL_PLAN_CARDS, ...BUSINESS_PLAN_CARDS].filter(
  (plan) => isPlanSelectableOnSurface(plan, 'web'),
);

const PAID_INDIVIDUAL_PLANS = PLAN_ORDER.filter(
  (plan): plan is SelfServeIndividualPlanTier =>
    !isFreeBillingPlanTier(plan) && !isBusinessPlan(plan),
);

const CARD_LINK_CLASS =
  'flex h-9 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground';

function isBusinessPlan(plan: string): plan is BusinessPlanCard {
  return (BUSINESS_PLAN_CARDS as readonly string[]).includes(plan);
}

function planRelationship(current: string | undefined, plan: PlanCard): Relationship {
  const currentIndex = current ? PLAN_ORDER.indexOf(current as PlanCard) : -1;
  if (currentIndex < 0) return isFreeBillingPlanTier(plan) ? 'none' : 'upgrade';
  if (plan === current) return 'current';
  if (isBusinessPlan(current as PlanCard) && !isBusinessPlan(plan)) return 'none';
  if (PLAN_ORDER.indexOf(plan) > currentIndex) return 'upgrade';
  return isBusinessPlan(plan) ? 'none' : 'included';
}

function buildPlanCard(
  plan: PlanCard,
  t: PricingT,
  plans: LocalizedPlanPrices | undefined,
): PlanCardModel {
  const name = BILLING_PLAN_PRICING[plan].label;
  if (isEnterprisePlanTier(plan)) {
    return {
      id: plan,
      name,
      price: t('custom'),
      priceSub: t('customPricingSub'),
      billing: null,
      seats: [],
      body: planTierBody(plan, t),
      lead: null,
      features: enterprisePlanFeatures(t),
    };
  }
  if (isTeamPlanTier(plan)) {
    const interval = teamBillingInterval(plans, true);
    return {
      id: plan,
      name,
      price: null,
      priceSub: t('perSeatPricingSub'),
      billing: interval === 'yearly' ? t('billedYearly') : t('billedMonthly'),
      seats: teamSeatRows(t, plans, interval, undefined),
      body: planTierBody(plan, t),
      lead: null,
      features: teamPlanFeatures(t, 'summary'),
    };
  }
  return {
    id: plan,
    name,
    price: isFreeBillingPlanTier(plan)
      ? localizedFreePrice(plans, undefined)
      : localizedPricePerMonth(plans, plan, 'monthly', undefined),
    priceSub: t('perMonth'),
    billing: null,
    seats: [],
    body: planTierBody(plan, t),
    lead: planFeatureLead(plan, t),
    features: individualPlanFeatures(plan, t, 'summary'),
  };
}

function checkoutNotices(
  hasPaidPlan: boolean,
  pricingStatus: LocalizedPricingStatus,
  checkout: CheckoutState,
  plans: LocalizedPlanPrices | undefined,
): string[] {
  if (checkout === 'closed') return [CHECKOUT_DISABLED_NOTICE];
  if (hasPaidPlan) return [];
  if (pricingStatus === 'loading') return [CHECKOUT_AVAILABILITY_LOADING_NOTICE];
  if (pricingStatus === 'error') return [CHECKOUT_AVAILABILITY_ERROR_NOTICE];
  return PAID_INDIVIDUAL_PLANS.filter((plan) => !planCheckoutReady(plans, plan, 'monthly')).map(
    checkoutUnavailableNotice,
  );
}

function FeatureRow({ label }: { label: string }) {
  return (
    <li className="flex items-start gap-2 text-sm text-muted-foreground">
      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
      <span>{label}</span>
    </li>
  );
}

interface PlanCardViewProps {
  plan: PlanCardModel;
  relationship: Relationship;
  recommended: boolean;
  checkoutBlocked: boolean;
  upgradeAccess: DialogUpgradeAccess;
  waitlisted: boolean;
  t: PricingT;
  onUpgrade: (plan: UpgradeTarget, action: UpgradeAction) => void;
}

function PlanCardAction({
  plan,
  relationship,
  checkoutBlocked,
  upgradeAccess,
  waitlisted,
  t,
  onUpgrade,
}: PlanCardViewProps) {
  if (isTeamPlanTier(plan.id) && (relationship === 'current' || relationship === 'upgrade')) {
    return (
      <a
        className={CARD_LINK_CLASS}
        href="/pricing#pricing-team-title"
        target="_blank"
        rel="noopener noreferrer"
      >
        {relationship === 'current' ? t('changeSeatsCta') : planCtaLabel('team', t)}
      </a>
    );
  }
  if (relationship === 'current') {
    return (
      <Button className="h-9 w-full rounded-xl text-sm" variant="outline" disabled>
        Your current plan
      </Button>
    );
  }
  if (isEnterprisePlanTier(plan.id) && relationship === 'upgrade') {
    return (
      <a
        className={CARD_LINK_CLASS}
        href="/contact-sales"
        target="_blank"
        rel="noopener noreferrer"
      >
        {t('contactSalesCta')}
      </a>
    );
  }
  if (relationship === 'upgrade' && !isFreeBillingPlanTier(plan.id) && !isBusinessPlan(plan.id)) {
    const target = plan.id;
    if (upgradeAccess === 'checking') {
      return (
        <Button
          className="h-9 w-full rounded-xl text-sm"
          disabled
          aria-label={`Checking upgrade access for ${plan.name}`}
        >
          Checking access
        </Button>
      );
    }
    if (upgradeAccess === 'waitlist') {
      return (
        <div className="flex flex-col gap-2">
          {waitlisted ? (
            <p className="text-center text-sm text-foreground">{t('onPlanWaitlistNote')}</p>
          ) : null}
          <Button
            className="h-9 w-full rounded-xl text-sm"
            variant={waitlisted ? 'outline' : 'default'}
            aria-label={waitlisted ? t('enterAccessCodeForPlan', { plan: plan.name }) : undefined}
            onClick={() => onUpgrade(target, waitlisted ? 'open-waitlist' : 'join-waitlist')}
          >
            {waitlisted ? t('enterAccessCodeCta') : t('joinPlanWaitlistCta', { plan: plan.name })}
          </Button>
        </div>
      );
    }
    return (
      <Button
        className="h-9 w-full rounded-xl text-sm"
        disabled={checkoutBlocked}
        onClick={() => onUpgrade(target, 'checkout')}
      >
        {planCtaLabel(target, t)}
      </Button>
    );
  }
  if (relationship === 'included') {
    return (
      <Button className="h-9 w-full rounded-xl text-sm" variant="outline" disabled>
        Included
      </Button>
    );
  }
  return null;
}

function PlanCardView(props: PlanCardViewProps) {
  const { plan, recommended } = props;
  return (
    <div
      data-testid={`plan-card-${plan.id}`}
      data-recommended={recommended || undefined}
      className={cn(
        'relative flex flex-col rounded-2xl border bg-background p-4 sm:p-5',
        recommended ? 'border-primary/40' : 'border-border/60',
      )}
    >
      <div className="mb-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-h4 text-foreground">{plan.name}</h3>
          {recommended ? (
            <Badge variant="secondary" className="shrink-0 text-sm">
              Recommended
            </Badge>
          ) : null}
        </div>
        {plan.price === null ? null : (
          <div className="mt-1 flex flex-wrap items-baseline gap-x-1">
            <span className="text-2xl font-bold text-foreground">{plan.price}</span>
            <span className="text-sm text-muted-foreground">{plan.priceSub}</span>
          </div>
        )}
        <p className="mt-2 text-sm text-muted-foreground max-sm:hidden">{plan.body}</p>
      </div>

      {plan.seats.length > 0 ? (
        <div className="mb-4">
          <ul className="divide-y divide-border/60 border-y border-border/60">
            {plan.seats.map((seat) => (
              <li key={seat.type} className="space-y-0.5 py-3">
                <h4 className="text-sm font-medium text-foreground">{seat.name}</h4>
                <p className="flex flex-wrap items-baseline gap-x-1">
                  <span className="text-xl font-bold text-foreground">{seat.price}</span>
                  <span className="text-sm text-muted-foreground">{plan.priceSub}</span>
                </p>
                <p className="text-sm text-muted-foreground">{seat.description}</p>
                {seat.alternate ? (
                  <p className="text-sm text-muted-foreground">{seat.alternate}</p>
                ) : null}
              </li>
            ))}
          </ul>
          {plan.billing ? (
            <p className="mt-2 text-sm text-muted-foreground">{plan.billing}</p>
          ) : null}
        </div>
      ) : null}

      <div className="mb-3">
        <PlanCardAction {...props} />
      </div>

      <ul className="space-y-2">
        {plan.lead ? <li className="text-sm font-medium text-foreground">{plan.lead}</li> : null}
        {plan.features.map((feature) => (
          <FeatureRow key={feature} label={feature} />
        ))}
      </ul>
    </div>
  );
}

export function UpgradePlanDialog({
  open,
  onOpenChange,
  // Not defaulted to 'free': `undefined` means the plan is not known yet
  // (`/api/me` is refreshing or answered 401), which must stay distinct from
  // "the user is on Free", or a paid subscriber is shown Free as their plan.
  currentTier: reportedTier,
  targetTier = null,
  reason = null,
  waitlistApplies = false,
  onUpgrade,
}: UpgradePlanDialogProps) {
  const { t } = useTranslation('pricing');
  const [expanded, setExpanded] = useState(false);
  const [audienceChoice, setAudienceChoice] = useState<Audience | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { localizedPricing, pricingStatus } = useLocalizedPricing(open);
  const checkout = checkoutState(localizedPricing);
  const plans = localizedPricing?.plans;

  const currentTier = isFreeOfChargePlanTier(reportedTier)
    ? 'free'
    : isBillingPlanTier(reportedTier)
      ? subscriptionPlanTierOf(reportedTier)
      : reportedTier;
  const tierKnown = typeof currentTier === 'string' && currentTier.length > 0;
  const hasPaidPlan = tierKnown && !isFreeOfChargePlanTier(currentTier);
  const { status: waitlistStatus, checking: checkingAccess } = useUpgradeWaitlistStatus({
    enabled: open && waitlistApplies,
  });
  const resolvingAccount = useAuthStore((state) => sessionStanding(state) === 'checking');
  const upgradeAccess: DialogUpgradeAccess = !waitlistApplies
    ? 'checkout'
    : !waitlistStatus && (checkingAccess || resolvingAccount)
      ? 'checking'
      : resolveUpgradeAccess(waitlistStatus);
  const waitlistedPlans = waitlistStatus?.joinedPlans ?? [];

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      onOpenChange(nextOpen);
      if (!nextOpen) {
        window.setTimeout(() => {
          setExpanded(false);
          setAudienceChoice(null);
        }, 200);
      }
    },
    [onOpenChange],
  );

  const cards = PLAN_ORDER.map((plan) => buildPlanCard(plan, t, plans));
  const currentPlan = cards.find((plan) => plan.id === currentTier);
  const offerCards = upgradeOfferTiers(tierKnown ? currentTier : null, targetTier).flatMap((tier) =>
    cards.filter((plan) => plan.id === tier),
  );
  const defaultCards =
    offerCards.length > 0 ? offerCards : currentPlan ? [currentPlan] : cards.slice(0, 1);

  const showAll = expanded || !tierKnown;
  const defaultAudience: Audience =
    (tierKnown && isBusinessPlan(currentTier)) || (targetTier && isBusinessPlan(targetTier))
      ? 'business'
      : 'individual';
  const audience = audienceChoice ?? defaultAudience;
  const visibleCards = showAll
    ? cards.filter((plan) => isBusinessPlan(plan.id) === (audience === 'business'))
    : defaultCards;

  const recommendedTier: string | null =
    tierKnown || targetTier ? (offerCards[0]?.id ?? null) : null;

  const checkoutBlocked = (plan: PlanCard) =>
    checkout === 'closed' ||
    upgradeAccess === 'unknown' ||
    (!hasPaidPlan &&
      (pricingStatus !== 'ready' ||
        !PAID_INDIVIDUAL_PLANS.some(
          (paidPlan) => paidPlan === plan && planCheckoutReady(plans, paidPlan, 'monthly'),
        )));
  const notices =
    upgradeAccess === 'unknown'
      ? checkoutNotices(false, 'error', checkout, plans)
      : upgradeAccess === 'checkout'
        ? checkoutNotices(hasPaidPlan, pricingStatus, checkout, plans)
        : [];
  const focusedPlanLabel = targetTier ? BILLING_PLAN_PRICING[targetTier].label : null;
  const title = focusedPlanLabel ? `Upgrade to ${focusedPlanLabel}` : 'Upgrade your plan';

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className={cn(
          // One height cap for the whole card: the plans scroll and the footer
          // with the refund and compare links stays inside the viewport.
          'flex max-h-[min(90dvh,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden border-border/70 bg-background p-0 sm:rounded-2xl',
          showAll ? 'w-[min(98vw,56rem)]' : 'w-[min(94vw,38rem)]',
        )}
        closeLabel="Close upgrade plan dialog"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          headingRef.current?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t('compareHeading')}</DialogDescription>
        </DialogHeader>

        <div
          data-testid="upgrade-dialog-body"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6"
        >
          {/* pe-10: DialogContent paints its own close control absolutely at
              end-4 with an h-8 w-8 hit area, so it covers the first 3rem of
              this row. Without the reserved gutter the × lands on top of the
              heading. Same reservation DialogHeader makes. */}
          <div className="mb-4 flex items-start justify-between pe-10">
            <div>
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="text-h2 text-foreground focus-visible:outline-none"
              >
                {title}
              </h2>
              {reason ? <p className="mt-2 text-sm text-muted-foreground">{reason}</p> : null}
            </div>
          </div>

          {showAll ? (
            <div
              className="mb-5 inline-flex rounded-full border border-border/60 p-1"
              role="group"
              aria-label={t('audienceLabel')}
            >
              {(['individual', 'business'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={audience === option}
                  onClick={() => setAudienceChoice(option)}
                  className={cn(
                    'rounded-full px-4 py-1.5 text-sm font-medium',
                    audience === option
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {option === 'individual' ? t('audienceIndividual') : t('audienceBusiness')}
                </button>
              ))}
            </div>
          ) : null}

          {upgradeAccess === 'waitlist' ? (
            <p className="mb-3 text-sm text-muted-foreground">
              Paid upgrades are opening in stages. Join a waitlist or use an access code.
            </p>
          ) : null}
          {upgradeAccess === 'checkout' ? (
            <div className="mb-4 flex flex-col gap-2 empty:hidden">
              <ServiceNotices scope="billing" />
            </div>
          ) : null}
          {notices.map((notice) => (
            <p key={notice} role="status" className="mb-3 text-sm text-muted-foreground">
              {notice}
            </p>
          ))}

          <div
            className={cn(
              'grid gap-3 sm:gap-4',
              showAll && audience === 'individual'
                ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                : visibleCards.length === 1
                  ? 'grid-cols-1'
                  : 'grid-cols-1 sm:grid-cols-2',
            )}
          >
            {visibleCards.map((plan) => {
              const relationship = planRelationship(tierKnown ? currentTier : undefined, plan.id);
              return (
                <PlanCardView
                  key={plan.id}
                  plan={plan}
                  relationship={relationship}
                  recommended={plan.id === recommendedTier && relationship === 'upgrade'}
                  checkoutBlocked={checkoutBlocked(plan.id)}
                  upgradeAccess={upgradeAccess}
                  waitlisted={waitlistedPlans.some((joined) => joined === plan.id)}
                  t={t}
                  onUpgrade={onUpgrade}
                />
              );
            })}
          </div>

          {tierKnown ? (
            <div className="mt-5 flex justify-center">
              <button
                type="button"
                onClick={() => setExpanded((value) => !value)}
                className="text-sm font-medium text-primary underline-offset-4 hover:underline"
              >
                {expanded ? 'Show fewer plans' : 'See all plans'}
              </button>
            </div>
          ) : null}

          <div
            data-testid="upgrade-dialog-fine-print"
            className="mt-5 space-y-2 text-sm text-muted-foreground"
          >
            <p>{pricingUsageExplainer(t)}</p>
            <p>{t('pricingFootnote')}</p>
          </div>
        </div>

        <div
          data-testid="upgrade-dialog-footer"
          className="shrink-0 border-t border-border/60 px-6 py-3 text-sm text-muted-foreground"
        >
          <p className="flex justify-center gap-x-6 whitespace-nowrap">
            <a
              className="underline underline-offset-4"
              href="/refund-policy"
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('refundPolicyLink')}
            </a>
            <a
              className="underline underline-offset-4"
              href="/pricing"
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('compareHeading')}
            </a>
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

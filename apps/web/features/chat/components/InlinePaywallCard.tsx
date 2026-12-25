'use client';

import { memo, useEffect, useState } from 'react';
import {
  Video,
  Brain,
  Monitor,
  Search,
  Image as ImageIcon,
  Database,
  Server,
  Globe,
  Timer,
  Gauge,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@agiworkforce/ui';
import {
  LOWEST_PAID_PLAN_TIER,
  getBillingPlanPricing,
  getPlanPriceUsd,
  isFreeOfChargePlanTier,
  normalizePaywallFeature,
  normalizeBillingPlanTier,
  normalizeUIPlanTier,
  paywallLimitHeadline,
  paywallUpgradeLabel,
  tierAtLeast,
  type BillingPlanTier,
  type PaywallFeature,
} from '@agiworkforce/types';

export { normalizePaywallFeature };
import { FreeLimitSchema, type FreeLimitReason } from '@agiworkforce/cloud-contracts';
import type { PaywallRecoveryAction } from '@/features/chat/types/message-metadata';
import { cn } from '@shared/lib/utils';
import { formatCatalogPrice, planUsageComparisonLabel } from '@features/billing/lib/plan-display';
import {
  formatFreeCapacityCountdown,
  freeCapacityRetryRemainingMs,
} from '@features/chat/lib/freeCapacityRecovery';

export type { PaywallFeature };

export type UserTier = BillingPlanTier;
export type RequiredTier = Exclude<BillingPlanTier, 'local-only' | 'byok' | 'free'>;
export type { PaywallRecoveryAction };

/**
 * The free lane ran out of shared capacity, which is not a plan limit.
 *
 * Three ways out instead of the usual one, because none of them is the obvious
 * answer: wait for the pool, pay to leave it, or bring a key and stop depending
 * on it. `retryAt` absent means the server could not name an instant, and the
 * card must not invent one, it offers the retry immediately instead.
 */
export interface FreeCapacityRecovery {
  retryAt?: string;
  byokHref?: string;
  onRetry: () => void;
}

export interface FreeLimitRecovery {
  modelName: string;
  reason: FreeLimitReason;
  alternativeModel?: { id: string; name: string };
  onSwitchModel?: (modelId: string) => void;
  byokHref?: string;
}

export interface InlinePaywallCardProps {
  feature: PaywallFeature;
  currentTier: UserTier;
  requiredTier: RequiredTier;
  /** e.g. "10/10 images used this month" */
  reason?: string;
  /** False for a refusal upgrading cannot fix, such as a plain rate limit. */
  showUpgradeCta?: boolean;
  /** The proprietary share also clears by picking an open model. */
  suggestStandardModel?: boolean;
  /**
   * Already-formatted "when this clears" copy, passed only when the server sent
   * an instant, so the card cannot invent a reset time.
   */
  resetLabel?: string;
  /** Server refusal recovery: upgrade, subscribe, repair billing, or inspect usage/reset. */
  recoveryAction?: PaywallRecoveryAction;
  /** Present only for the free lane's capacity refusal; selects that variant. */
  freeCapacity?: FreeCapacityRecovery;
  freeLimit?: FreeLimitRecovery;
  onUpgrade: () => void;
  onDismiss: () => void;
  alternativeModel?: { id: string; name: string };
  onSwitchModel?: (modelId: string) => void;
}

const EMPTY_REASON = '';

export function normalizeRequiredTier(value: string): RequiredTier {
  const tier = normalizeBillingPlanTier(value);
  if (isFreeOfChargePlanTier(tier)) return LOWEST_PAID_PLAN_TIER;
  return tier;
}

/**
 * Returns '' for a tier with no published amount: Enterprise is contract-priced
 * and `getPlanPriceUsd` returns null for it on purpose, so printing a number
 * would show "$0". Team is per-seat, so its suffix says "/seat/mo".
 */
function tierPriceSuffix(tier: RequiredTier): string {
  const monthlyUsd = getPlanPriceUsd(tier, 'monthly');
  if (monthlyUsd === null) return '';
  const amount = formatCatalogPrice(monthlyUsd);
  return getBillingPlanPricing(tier).perSeat === true ? `, ${amount}/seat/mo` : `, ${amount}/mo`;
}

interface FeatureIconProps {
  feature: PaywallFeature;
  className?: string;
}

const FeatureIcon = memo(function FeatureIcon({ feature, className }: FeatureIconProps) {
  const iconClass = cn('h-5 w-5', className);

  return feature === 'video_generation' ? (
    <Video className={iconClass} aria-hidden="true" />
  ) : feature === 'opus_5' ? (
    <Brain className={iconClass} aria-hidden="true" />
  ) : feature === 'computer_use' ? (
    <Monitor className={iconClass} aria-hidden="true" />
  ) : feature === 'deep_research' ? (
    <Search className={iconClass} aria-hidden="true" />
  ) : feature === 'image_quota' ? (
    <ImageIcon className={iconClass} aria-hidden="true" />
  ) : feature === 'token_cap' ? (
    <Database className={iconClass} aria-hidden="true" />
  ) : feature === 'mcp' ? (
    <Server className={iconClass} aria-hidden="true" />
  ) : feature === 'rolling_capacity' ? (
    <Timer className={iconClass} aria-hidden="true" />
  ) : feature === 'request_rate' ? (
    <Gauge className={iconClass} aria-hidden="true" />
  ) : (
    <Globe className={iconClass} aria-hidden="true" />
  );
});
FeatureIcon.displayName = 'FeatureIcon';

interface TierBadgeProps {
  tier: RequiredTier;
}

const TierBadge = memo(function TierBadge({ tier }: TierBadgeProps) {
  return (
    <Badge variant="secondary" className="ms-2 text-xs font-semibold">
      {getBillingPlanPricing(tier).label}
    </Badge>
  );
});
TierBadge.displayName = 'TierBadge';

interface CtaButtonsProps {
  requiredTier: RequiredTier;
  showUpgradeCta: boolean;
  recoveryAction: PaywallRecoveryAction;
  onUpgrade: () => void;
  onDismiss: () => void;
}

/**
 * The label on a paywall's primary way out. Exported because the account-wide
 * banner above the composer offers the same recoveries as this card and must
 * name them identically; two copies of this ladder would drift.
 */
export function paywallRecoveryLabel(
  recoveryAction: PaywallRecoveryAction,
  requiredTier: RequiredTier,
): string {
  if (recoveryAction === 'manage_billing') return 'Manage billing';
  if (recoveryAction === 'contact_support') return 'Contact support';
  if (recoveryAction === 'view_usage') return 'View usage';
  if (recoveryAction === 'top_up') return 'Buy credits';
  const tier = `${getBillingPlanPricing(requiredTier).label}${tierPriceSuffix(requiredTier)}`;
  return recoveryAction === 'subscribe' ? `Subscribe to ${tier}` : `Upgrade to ${tier}`;
}

const CtaButtons = memo(function CtaButtons({
  requiredTier,
  showUpgradeCta,
  recoveryAction,
  onUpgrade,
  onDismiss,
}: CtaButtonsProps) {
  return (
    <div className="flex flex-wrap gap-2">
      {showUpgradeCta ? (
        <Button type="button" size="sm" className="font-semibold" onClick={onUpgrade}>
          {paywallRecoveryLabel(recoveryAction, requiredTier)}
        </Button>
      ) : null}

      <Button variant="ghost" size="sm" onClick={onDismiss}>
        Try later
      </Button>
    </div>
  );
});
CtaButtons.displayName = 'CtaButtons';

const BYOK_LABEL = 'Use your own key';

const freeLimitReached = (modelName: string) => `Free limit reached for ${modelName}`;

const FREE_LIMIT_HEADLINE: Readonly<Record<FreeLimitReason, (modelName: string) => string>> = {
  allowance_used: freeLimitReached,
  allowance_ended: (modelName) => `The free offer for ${modelName} has ended`,
  shared_pool_used: freeLimitReached,
  daily_limit_reached: () => "Today's free limit reached",
};

function freeLimitHeadline({ reason, modelName }: FreeLimitRecovery): string {
  const known = FreeLimitSchema.shape.reason.safeParse(reason);
  return known.success ? FREE_LIMIT_HEADLINE[known.data](modelName) : freeLimitReached(modelName);
}

interface FreeLimitActionsProps {
  freeLimit: FreeLimitRecovery;
  resetKnown: boolean;
  showUpgradeCta: boolean;
  requiredTier: RequiredTier;
  onUpgrade: () => void;
  onDismiss: () => void;
}

const FreeLimitActions = memo(function FreeLimitActions({
  freeLimit,
  resetKnown,
  showUpgradeCta,
  requiredTier,
  onUpgrade,
  onDismiss,
}: FreeLimitActionsProps) {
  const { alternativeModel, onSwitchModel } = freeLimit;
  const waitingHelps = resetKnown || freeLimit.reason === 'shared_pool_used';
  return (
    <div className="flex flex-wrap gap-2">
      {alternativeModel && onSwitchModel ? (
        <Button
          type="button"
          size="sm"
          className="font-semibold"
          onClick={() => onSwitchModel(alternativeModel.id)}
        >
          {`Switch to ${alternativeModel.name}`}
        </Button>
      ) : null}

      {showUpgradeCta ? (
        <Button type="button" variant="outline" size="sm" onClick={onUpgrade}>
          {paywallRecoveryLabel('upgrade', requiredTier)}
        </Button>
      ) : null}

      {freeLimit.byokHref ? (
        <Button asChild variant="outline" size="sm">
          <a href={freeLimit.byokHref}>{BYOK_LABEL}</a>
        </Button>
      ) : null}

      <Button variant="ghost" size="sm" onClick={onDismiss}>
        {waitingHelps ? 'Try later' : 'Not now'}
      </Button>
    </div>
  );
});
FreeLimitActions.displayName = 'FreeLimitActions';

const COUNTDOWN_TICK_MS = 1_000;
const FREE_CAPACITY_HEADLINE = 'No free capacity right now';
const FREE_CAPACITY_RETRY_LABEL = 'Try again';

/**
 * Milliseconds left on the pool's own clock, re-read once a second.
 *
 * Driven off the wall clock rather than a decrementing counter so a backgrounded
 * tab, a throttled timer or a machine that slept all resolve to the truth on the
 * next tick instead of accumulating drift. Stops ticking the moment it reaches
 * zero, so a card left on screen is not a permanent interval.
 */
function useFreeCapacityCountdown(retryAt: string | undefined): number | null {
  const [remainingMs, setRemainingMs] = useState(() =>
    freeCapacityRetryRemainingMs(retryAt, Date.now()),
  );

  useEffect(() => {
    const read = () => freeCapacityRetryRemainingMs(retryAt, Date.now());
    const initial = read();
    setRemainingMs(initial);
    if (initial === null || initial <= 0) return;

    const timer = setInterval(() => {
      const next = read();
      setRemainingMs(next);
      if (next === null || next <= 0) clearInterval(timer);
    }, COUNTDOWN_TICK_MS);
    return () => clearInterval(timer);
  }, [retryAt]);

  return remainingMs;
}

interface FreeCapacityActionsProps {
  freeCapacity: FreeCapacityRecovery;
  showUpgradeCta: boolean;
  requiredTier: RequiredTier;
  onUpgrade: () => void;
  onDismiss: () => void;
}

const FreeCapacityActions = memo(function FreeCapacityActions({
  freeCapacity,
  showUpgradeCta,
  requiredTier,
  onUpgrade,
  onDismiss,
}: FreeCapacityActionsProps) {
  const remainingMs = useFreeCapacityCountdown(freeCapacity.retryAt);
  const waiting = remainingMs !== null && remainingMs > 0;

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        size="sm"
        className="font-semibold"
        disabled={waiting}
        onClick={freeCapacity.onRetry}
      >
        {waiting
          ? `${FREE_CAPACITY_RETRY_LABEL} in ${formatFreeCapacityCountdown(remainingMs)}`
          : FREE_CAPACITY_RETRY_LABEL}
      </Button>

      {showUpgradeCta ? (
        <Button type="button" variant="outline" size="sm" onClick={onUpgrade}>
          {`Upgrade to ${getBillingPlanPricing(requiredTier).label}${tierPriceSuffix(requiredTier)}`}
        </Button>
      ) : null}

      {freeCapacity.byokHref ? (
        <Button asChild variant="outline" size="sm">
          <a href={freeCapacity.byokHref}>{BYOK_LABEL}</a>
        </Button>
      ) : null}

      <Button variant="ghost" size="sm" onClick={onDismiss}>
        Try later
      </Button>
    </div>
  );
});
FreeCapacityActions.displayName = 'FreeCapacityActions';

const InlinePaywallCardComponent = function InlinePaywallCard({
  feature,
  currentTier,
  requiredTier,
  reason = EMPTY_REASON,
  showUpgradeCta = true,
  suggestStandardModel = false,
  resetLabel = EMPTY_REASON,
  recoveryAction = 'upgrade',
  freeCapacity,
  freeLimit,
  onUpgrade,
  onDismiss,
  alternativeModel,
  onSwitchModel,
}: InlinePaywallCardProps) {
  const alreadyEntitled = tierAtLeast(
    normalizeUIPlanTier(currentTier, 'free'),
    normalizeUIPlanTier(requiredTier, LOWEST_PAID_PLAN_TIER),
  );
  const effectiveAction: PaywallRecoveryAction =
    alreadyEntitled && (recoveryAction === 'upgrade' || recoveryAction === 'subscribe')
      ? 'view_usage'
      : recoveryAction;

  // A refusal upgrading cannot fix must not be headlined "Upgrade to…".
  //
  // The free lane's refusal is not a limit the reader reached, so it borrows
  // none of that copy: every `paywallLimitHeadline` says "you have reached
  // your…", which would blame a user whose only mistake was arriving while a
  // shared pool was busy.
  const headline = freeLimit
    ? freeLimitHeadline(freeLimit)
    : freeCapacity
      ? FREE_CAPACITY_HEADLINE
      : !showUpgradeCta
        ? paywallLimitHeadline(feature)
        : effectiveAction === 'manage_billing'
          ? `Update billing to continue ${paywallUpgradeLabel(feature)}`
          : effectiveAction === 'view_usage' || effectiveAction === 'contact_support'
            ? paywallLimitHeadline(feature)
            : effectiveAction === 'subscribe'
              ? `Subscribe to ${getBillingPlanPricing(requiredTier).label}${tierPriceSuffix(requiredTier)} for ${paywallUpgradeLabel(feature)}`
              : `Upgrade to ${getBillingPlanPricing(requiredTier).label}${tierPriceSuffix(requiredTier)} for ${paywallUpgradeLabel(feature)}`;
  const sellsPlan =
    showUpgradeCta &&
    !freeCapacity &&
    !freeLimit &&
    (effectiveAction === 'upgrade' || effectiveAction === 'subscribe');
  const requiredPlanUsage = sellsPlan ? planUsageComparisonLabel(requiredTier) : null;

  return (
    <Card
      as="section"
      aria-labelledby="paywall-card-title"
      className="my-2 border-warning-fill/40 bg-warning-fill/5"
    >
      <CardHeader className="pb-3">
        <div className="flex items-center">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-warning-fill/10 text-warning-text">
            {freeLimit ? (
              <Gauge className="h-5 w-5" aria-hidden="true" />
            ) : (
              <FeatureIcon feature={feature} />
            )}
          </span>
          <CardTitle
            id="paywall-card-title"
            as="h3"
            className="ms-3 text-base font-semibold leading-snug"
          >
            {headline}
            {showUpgradeCta &&
            !freeCapacity &&
            !freeLimit &&
            recoveryAction !== 'manage_billing' &&
            recoveryAction !== 'contact_support' &&
            recoveryAction !== 'view_usage' ? (
              <TierBadge tier={requiredTier} />
            ) : null}
          </CardTitle>
        </div>
      </CardHeader>

      <CardContent className="pb-0">
        {reason !== EMPTY_REASON ? <p className="text-sm text-muted-foreground">{reason}</p> : null}
        {requiredPlanUsage ? (
          <p className="mt-2 text-sm text-muted-foreground">{`${requiredPlanUsage}.`}</p>
        ) : null}
        {suggestStandardModel && alternativeModel && onSwitchModel ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <p className="text-sm text-muted-foreground">
              {`${alternativeModel.name} is not limited by this and can answer now.`}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onSwitchModel(alternativeModel.id)}
            >
              {`Switch to ${alternativeModel.name}`}
            </Button>
          </div>
        ) : suggestStandardModel ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Switching to an open model clears this now.
          </p>
        ) : null}
        {resetLabel !== EMPTY_REASON ? (
          <p className="mt-2 text-sm text-muted-foreground">{resetLabel}</p>
        ) : null}
      </CardContent>

      <CardFooter className="pt-4">
        {freeLimit ? (
          <FreeLimitActions
            freeLimit={freeLimit}
            resetKnown={resetLabel !== EMPTY_REASON}
            showUpgradeCta={showUpgradeCta}
            requiredTier={requiredTier}
            onUpgrade={onUpgrade}
            onDismiss={onDismiss}
          />
        ) : freeCapacity ? (
          <FreeCapacityActions
            freeCapacity={freeCapacity}
            showUpgradeCta={showUpgradeCta}
            requiredTier={requiredTier}
            onUpgrade={onUpgrade}
            onDismiss={onDismiss}
          />
        ) : (
          <CtaButtons
            requiredTier={requiredTier}
            showUpgradeCta={showUpgradeCta}
            recoveryAction={effectiveAction}
            onUpgrade={onUpgrade}
            onDismiss={onDismiss}
          />
        )}
      </CardFooter>
    </Card>
  );
};

export const InlinePaywallCard = memo(InlinePaywallCardComponent);
InlinePaywallCard.displayName = 'InlinePaywallCard';

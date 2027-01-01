'use client';

import { Fragment } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check } from 'lucide-react';
import {
  isFreeBillingPlanTier,
  managedUsageBucketLabel,
  upgradeOfferTiers,
} from '@agiworkforce/types';
import { Badge, Button, Progress, Spinner } from '@agiworkforce/ui';
import { PlanOwnerNotice } from '@features/billing/components/PlanOwnerNotice';
import { useBillingData } from '@features/billing/hooks/use-billing-queries';
import { useRecheckWhile } from '@features/billing/hooks/use-recheck-while';
import { heldPlanOf } from '@features/billing/lib/held-plan';
import { useAuthStore } from '@shared/stores/authentication-store';
import { isBillingPolicyReady } from '@shared/stores/billing-policy';
import { sessionStanding } from '@shared/stores/session-standing';
import { useBillingStore } from '@shared/stores/web-auth-store';
import {
  getBillingPlanDisplay,
  formatCatalogPrice,
  planProgrammerFeatures,
  planUsageComparisonLabel,
} from '@features/billing/lib/plan-display';
import { formatBillingDateFromSeconds } from '@features/billing/lib/billing-format';
import {
  planPeriodEndKind,
  type PlanPeriodEndKind,
} from '@features/billing/lib/subscription-owner-presentation';
import { PageTitle } from '@shared/components/PaneTitle';

function priceLabel(usd: number | null): string {
  if (usd === null) return 'Custom';
  if (usd === 0) return 'Free';
  return `${formatCatalogPrice(usd)}/month`;
}

const PERIOD_END_LABEL: Record<PlanPeriodEndKind, string> = {
  trial: 'Trial ends',
  ends: 'Access ends',
  renews: 'Renews',
  period: 'Current period ends',
  lapsed: 'Period ended',
};

const secondaryLinkClassName =
  'font-medium underline underline-offset-2 transition-colors hover:text-foreground';
const panelActionClassName =
  'mt-4 inline-flex h-10 items-center justify-center rounded-lg border border-border px-4 text-sm font-medium transition-colors hover:bg-muted';

export function UpgradeChooser() {
  const { data: billing, isLoading, refetch: refetchBilling } = useBillingData();
  const subscription = useBillingStore((s) => s.subscription);
  const billingPolicyReady = useBillingStore(isBillingPolicyReady);

  const accountError = useBillingStore((s) => s.error);
  const accountReading = useBillingStore((s) => s.isLoading);
  const refreshBillingAccount = useBillingStore((s) => s.refreshUser);
  const session = useAuthStore(sessionStanding);
  const retrySession = useAuthStore((s) => s.retrySession);

  const held = heldPlanOf(billing, subscription);
  const ready = !isLoading && billingPolicyReady && held !== null;
  const failed =
    !ready && !isLoading && session !== 'checking' && (session !== 'signed-in' || !!accountError);
  const checkAgain = () => {
    if (session !== 'signed-in') void retrySession();
    void refreshBillingAccount();
    void refetchBilling();
  };
  useRecheckWhile(failed && session === 'signed-in', checkAgain);

  const currentPlan = held?.plan;
  const hasActivePaidPlan =
    held !== null &&
    !isFreeBillingPlanTier(held.plan) &&
    ['active', 'trialing'].includes(held.status);
  const ownerBlocked = hasActivePaidPlan && subscription?.subscription_source !== 'stripe';
  const paymentOverdue =
    held !== null &&
    !isFreeBillingPlanTier(held.plan) &&
    ['past_due', 'unpaid'].includes(held.status);

  const currentDisplay = getBillingPlanDisplay(currentPlan ?? 'free');
  const [nextTier = null, ...secondaryTiers] = ready ? upgradeOfferTiers(currentPlan) : [];
  const nextDisplay = nextTier ? getBillingPlanDisplay(nextTier) : null;
  const newFeatures = nextDisplay
    ? nextDisplay.features.filter((feature) => !currentDisplay.features.includes(feature))
    : [];
  const programmerFeatures = nextTier
    ? planProgrammerFeatures(nextTier).filter((feature) => newFeatures.includes(feature))
    : [];
  const changes = [
    {
      title: 'What changes',
      features: newFeatures.filter((feature) => !programmerFeatures.includes(feature)),
    },
    { title: 'Tools for programmers', features: programmerFeatures },
  ];
  const nextUsageComparison = nextTier ? planUsageComparisonLabel(nextTier) : null;

  const showProrationNote = ready && !ownerBlocked && hasActivePaidPlan && nextTier !== null;

  const rawUsedPercent = billing?.usage?.usedPercent;
  const usedPercent =
    !isFreeBillingPlanTier(currentPlan) &&
    typeof rawUsedPercent === 'number' &&
    Number.isFinite(rawUsedPercent)
      ? Math.max(0, Math.min(100, Math.round(rawUsedPercent)))
      : null;
  const periodEndKind = planPeriodEndKind(subscription);
  const renewalDate = periodEndKind
    ? formatBillingDateFromSeconds(subscription?.current_period_end ?? null)
    : null;
  // The allowance resets only on a period that is still running and will renew. A period that
  // ended, ends with the plan, or ends a trial says what happens then in its own line below.
  const periodResetSeconds = Date.parse(billing?.current_period_end ?? '') / 1000;
  const periodResets =
    periodEndKind !== 'ends' &&
    periodEndKind !== 'lapsed' &&
    periodEndKind !== 'trial' &&
    Number.isFinite(periodResetSeconds) &&
    periodResetSeconds * 1000 > Date.now();
  const periodResetDate = periodResets ? formatBillingDateFromSeconds(periodResetSeconds) : null;
  const endingPaidPlan = periodEndKind === 'ends' && !isFreeBillingPlanTier(currentPlan);

  return (
    <div className="mx-auto w-full max-w-2xl px-6 max-md:px-4">
      <Link
        href="/chat"
        className="text-sm text-muted-foreground transition-colors hover:text-foreground pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center gap-1.5 inline-flex items-center"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back
      </Link>

      <PageTitle className="mt-6">Upgrade</PageTitle>
      {showProrationNote ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Upgrading starts a new billing period today, with credit for unused time on your plan.
        </p>
      ) : null}

      {failed ? (
        <div role="alert" className="mt-12 flex flex-col items-start gap-3 text-sm">
          <p className="text-danger-text">
            We couldn’t load your billing account. Nothing has been charged.
          </p>
          <Button
            variant="outline"
            size="sm"
            aria-busy={accountReading || undefined}
            aria-disabled={accountReading || undefined}
            onClick={() => {
              if (!accountReading) checkAgain();
            }}
          >
            {accountReading && <Spinner size="sm" aria-hidden="true" />}
            Try again
          </Button>
        </div>
      ) : !ready ? (
        <div
          className="mt-12 flex items-center gap-3 text-sm text-muted-foreground"
          role="status"
          aria-live="polite"
        >
          <Spinner size="sm" aria-hidden="true" />
          <span>Checking your plan…</span>
        </div>
      ) : (
        <div className="mt-10 flex flex-col gap-6">
          <section
            data-testid="upgrade-current-plan"
            className="rounded-xl border border-border bg-card p-5"
          >
            <p className="text-xs font-medium text-muted-foreground">Your plan</p>
            <div className="mt-2 flex items-baseline justify-between gap-4">
              <h2 className="text-h1">{currentDisplay.pricing.label}</h2>
              <span className="text-sm text-muted-foreground">
                {priceLabel(currentDisplay.monthlyPriceUsd)}
              </span>
            </div>

            {usedPercent !== null ? (
              <div className="mt-5">
                <div className="flex items-baseline justify-between gap-4 text-sm">
                  <span className="text-muted-foreground">{managedUsageBucketLabel('period')}</span>
                  <span className="font-medium tabular-nums" data-testid="upgrade-usage-percent">
                    {usedPercent}%
                  </span>
                </div>
                <Progress
                  value={usedPercent}
                  className="mt-2 h-1.5"
                  aria-label={`${usedPercent}% of this billing period's usage used`}
                />
                {periodResetDate ? (
                  <p
                    className="mt-2 text-xs text-muted-foreground"
                    data-testid="upgrade-usage-reset"
                  >
                    Resets {periodResetDate}
                  </p>
                ) : null}
              </div>
            ) : null}

            {periodEndKind && renewalDate ? (
              <p className="mt-4 text-sm text-muted-foreground" data-testid="upgrade-renewal">
                {PERIOD_END_LABEL[periodEndKind]} {renewalDate}
              </p>
            ) : null}
            {endingPaidPlan && renewalDate ? (
              <p className="mt-1 text-sm text-muted-foreground">
                You keep {currentDisplay.pricing.label} until then. After that, your account moves
                to Free; your chats, projects and files stay.
              </p>
            ) : null}
          </section>

          {ownerBlocked ? (
            <PlanOwnerNotice plan={subscription} />
          ) : paymentOverdue ? (
            <section className="rounded-xl border border-border bg-card p-5">
              <p className="text-sm text-foreground">
                Your last {currentDisplay.pricing.label} payment didn&rsquo;t go through. Settle it
                in Billing, then upgrade.
              </p>
              <Link href="/settings/billing" className={panelActionClassName}>
                Open billing
              </Link>
            </section>
          ) : !nextTier || !nextDisplay ? (
            <section className="rounded-xl border border-border bg-card p-5">
              <p className="text-sm text-foreground">
                You&rsquo;re on our top self-serve plan. Change or cancel it any time in Billing.
              </p>
              <Link href="/settings/billing" className={panelActionClassName}>
                Manage billing
              </Link>
            </section>
          ) : (
            <>
              <section
                data-testid={`upgrade-recommended-${nextTier}`}
                aria-labelledby="upgrade-recommended-title"
                className="flex flex-col rounded-xl border border-border bg-card p-6"
              >
                <div className="flex items-start justify-between gap-4">
                  <h2 id="upgrade-recommended-title" className="text-h2">
                    {nextDisplay.pricing.label}
                  </h2>
                  <Badge variant="secondary" className="shrink-0 text-sm">
                    Recommended
                  </Badge>
                </div>
                <p className="mt-1 text-lg font-semibold tracking-tight">
                  {priceLabel(nextDisplay.monthlyPriceUsd)}
                </p>
                {nextUsageComparison ? (
                  <p className="mt-1 text-sm text-muted-foreground">{nextUsageComparison}</p>
                ) : null}

                {newFeatures.length > 0 ? (
                  <ul className="mt-5 flex flex-col gap-2 text-sm text-muted-foreground">
                    {changes
                      .filter(({ features }) => features.length > 0)
                      .map(({ title, features }) => (
                        <Fragment key={title}>
                          <li className="text-xs font-medium text-muted-foreground">{title}</li>
                          {features.map((feature) => (
                            <li key={feature} className="flex gap-2.5">
                              <Check
                                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                              <span>{feature}</span>
                            </li>
                          ))}
                        </Fragment>
                      ))}
                  </ul>
                ) : null}

                <Link
                  href={`/upgrade/${nextTier}`}
                  className="mt-6 flex h-10 items-center justify-center rounded-lg bg-primary text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
                >
                  Continue with {nextDisplay.pricing.label}
                </Link>
              </section>

              {secondaryTiers.length > 0 ? (
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-1 text-sm">
                  <span className="text-muted-foreground">Or jump ahead:</span>
                  {secondaryTiers.map((plan) => {
                    const display = getBillingPlanDisplay(plan);
                    const usage = planUsageComparisonLabel(plan);
                    return (
                      <span key={plan} className="text-muted-foreground">
                        <Link href={`/upgrade/${plan}`} className={secondaryLinkClassName}>
                          {display.pricing.label}, {priceLabel(display.monthlyPriceUsd)}
                        </Link>
                        {usage ? ` ${usage}` : null}
                      </span>
                    );
                  })}
                </div>
              ) : null}
            </>
          )}
        </div>
      )}
    </div>
  );
}

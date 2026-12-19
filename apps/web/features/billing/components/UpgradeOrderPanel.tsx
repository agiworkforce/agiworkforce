'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@agiworkforce/ui';
import { useAuthStore } from '@shared/stores/authentication-store';
import { useBillingStore, type SubscriptionPlan } from '@shared/stores/web-auth-store';
import { isBillingPolicyReady } from '@shared/stores/billing-policy';
import {
  getPublishedMonthlyPriceUsd,
  isFreeOfChargePlanTier,
  type SelfServeIndividualPlanTier,
} from '@agiworkforce/types';
import {
  CheckoutRequiredError,
  fetchSavedPaymentMethods,
  openBillingPortal,
  previewUpgrade,
  startPlanCheckout,
  upgradePlanMidCycle,
  type CheckoutTrialTerms,
  type SavedPaymentMethod,
  type UpgradeChargeBreakdown,
  type UpgradePromotionSummary,
  type UpgradeRecurringTerms,
} from '../services/stripe-payments';
import { getBillingPlanDisplay, formatCatalogPrice } from '../lib/plan-display';
import { UpgradePromotionCode } from './UpgradePromotionCode';
import { describeUpgradeLine } from '../lib/upgrade-line-labels';
import {
  formatBillingDate,
  formatBillingMoney,
  formatRecurringMoney,
  formatRenewalTerms,
} from '../lib/billing-format';
import type { LocalizedPriceEntry } from '@agiworkforce/cloud-contracts';
import { readLocalizedPricing } from '../services/localized-pricing';
import { toUserMessage } from '@/lib/user-error-message';
import { ServiceNotices } from '@shared/components/ServiceNotices';
import { useUpgradeWaitlistStatus } from '../hooks/use-upgrade-waitlist';
import { upgradeNeedsWaitlist, type UpgradeWaitlistStatus } from '../services/upgrade-waitlist';
import { UpgradeWaitlistPanel } from './UpgradeWaitlistDialog';

type OrderAccess =
  'checking' | 'unavailable' | 'signed-out' | 'current-plan' | 'waitlist' | 'order';

interface OrderAccessInputs {
  sessionReady: boolean;
  billingReady: boolean;
  billingSettled: boolean;
  billingSignedOut: boolean;
  paidPlan: boolean;
  onThisPlan: boolean;
  accessCodeRedeemed: boolean;
  waitlistStatus: UpgradeWaitlistStatus | null;
  checkingAccess: boolean;
}

function holdsActivePaidPlan(subscription: SubscriptionPlan | null): boolean {
  return (
    subscription !== null &&
    !isFreeOfChargePlanTier(subscription.tier) &&
    ['active', 'trialing'].includes(subscription.status)
  );
}

function resolveOrderAccess(inputs: OrderAccessInputs): OrderAccess {
  if (!inputs.sessionReady) return 'checking';
  if (!inputs.billingReady) {
    if (!inputs.billingSettled) return 'checking';
    return inputs.billingSignedOut ? 'signed-out' : 'unavailable';
  }
  if (inputs.onThisPlan) return 'current-plan';
  if (inputs.paidPlan || inputs.accessCodeRedeemed) return 'order';
  if (inputs.waitlistStatus) {
    return upgradeNeedsWaitlist(inputs.waitlistStatus) ? 'waitlist' : 'order';
  }
  return inputs.checkingAccess ? 'checking' : 'waitlist';
}

export interface UpgradeOrderPanelProps {
  plan: SelfServeIndividualPlanTier;
  returnPath: string;
  onUpgraded?: () => void;
}

function formatMoney(cents: number, currency: string): string {
  return formatBillingMoney(cents, currency);
}

function formatRenewalDate(iso: string): string {
  return formatBillingDate(iso) ?? '';
}

/**
 * Names the method Stripe will charge rather than calling it "your saved card".
 * Link and bank methods carry no card object, so falling back to the type keeps
 * the label truthful instead of inventing a card that is not there.
 */
function describePaymentMethod(method: SavedPaymentMethod): string {
  if (method.card) {
    const brand = method.card.brand.replace(/\b\w/g, (c) => c.toUpperCase());
    return `${brand} ending in ${method.card.last4}`;
  }
  if (method.type === 'link') return 'Link by Stripe';
  return method.type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function UpgradeOrderPanel({ plan, returnPath, onUpgraded }: UpgradeOrderPanelProps) {
  const [amountDue, setAmountDue] = useState<{
    cents: number;
    currency: string;
    previewToken: string;
    charge: UpgradeChargeBreakdown | null;
    recurring: UpgradeRecurringTerms;
  } | null>(null);
  const [previewing, setPreviewing] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [checkoutRequired, setCheckoutRequired] = useState<{
    cents: number;
    currency: string;
    trial: CheckoutTrialTerms | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<SavedPaymentMethod | null>(null);
  const [paymentMethodsLoaded, setPaymentMethodsLoaded] = useState(false);
  const [paymentMethodError, setPaymentMethodError] = useState<string | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const [replacesScheduledChange, setReplacesScheduledChange] = useState(false);
  const [grandfatheredNotice, setGrandfatheredNotice] = useState<string | null>(null);
  const [promotion, setPromotion] = useState<UpgradePromotionSummary | null>(null);
  const [promotionPending, setPromotionPending] = useState(false);
  const [promotionError, setPromotionError] = useState<string | null>(null);

  /**
   * Returning from the Stripe portal is a fresh page load, and Clerk has not
   * rehydrated the session on the first render. Firing the preview then makes
   * getAuthToken() return null, and the screen greets the user with
   * "User not authenticated" and an empty order box for an account that is
   * signed in perfectly well.
   */
  const authInitialized = useAuthStore((s) => s.initialized);
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const billingReady = useBillingStore(isBillingPolicyReady);
  const billingSettled = useBillingStore((s) => s.initialized && !s.isLoading);
  const billingSignedOut = useBillingStore((s) => s.unauthenticated);
  const refreshBillingAccount = useBillingStore((s) => s.refreshUser);
  const paidPlan = useBillingStore((s) => holdsActivePaidPlan(s.subscription));
  const heldTier = useBillingStore((s) =>
    holdsActivePaidPlan(s.subscription) ? s.subscription?.tier : null,
  );
  const { status: waitlistStatus, checking: checkingAccess } = useUpgradeWaitlistStatus({
    enabled: billingReady && !paidPlan,
  });
  const [accessCodeRedeemed, setAccessCodeRedeemed] = useState(false);
  const [waitlistPrice, setWaitlistPrice] = useState<LocalizedPriceEntry | null>(null);

  const access = resolveOrderAccess({
    sessionReady: authInitialized,
    billingReady,
    billingSettled,
    billingSignedOut,
    paidPlan,
    onThisPlan: heldTier === plan,
    accessCodeRedeemed,
    waitlistStatus,
    checkingAccess,
  });
  const ordering = access === 'order' && signedIn;

  const display = getBillingPlanDisplay(plan);
  const planLabel = display.pricing.label;
  const recurringUsd = getPublishedMonthlyPriceUsd(plan);

  useEffect(() => {
    if (!ordering) return;
    let cancelled = false;
    setPreviewing(true);
    setError(null);
    setPromotion(null);
    previewUpgrade({ plan, billingInterval: 'monthly' })
      .then((r) => {
        if (cancelled) return;
        setAmountDue({
          cents: r.amountDueNowCents,
          currency: r.currency,
          previewToken: r.previewToken,
          charge: r.charge,
          recurring: r.recurring,
        });
        setReplacesScheduledChange(r.replacesScheduledChange);
        setGrandfatheredNotice(r.grandfatheredNotice);
      })
      .catch((e) => {
        if (cancelled) return;
        if (e instanceof CheckoutRequiredError) {
          if (e.amountDueNowCents !== null && e.currency) {
            setCheckoutRequired({
              cents: e.amountDueNowCents,
              currency: e.currency,
              trial: e.trial ?? null,
            });
          } else {
            setError('Could not verify the full checkout price. Please refresh and try again.');
          }
        } else {
          setError(toUserMessage(e, 'Could not calculate the upgrade cost.'));
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [plan, ordering, previewKey]);

  useEffect(() => {
    if (access !== 'waitlist') return;
    const controller = new AbortController();
    setWaitlistPrice(null);
    readLocalizedPricing(controller.signal)
      .then((catalog) => setWaitlistPrice(catalog.plans[plan].monthly ?? null))
      .catch(() => undefined);
    return () => controller.abort();
  }, [access, plan]);

  useEffect(() => {
    if (!ordering) return;
    let cancelled = false;
    setPaymentMethodError(null);
    fetchSavedPaymentMethods()
      .then((methods) => {
        if (cancelled) return;
        setPaymentMethod(methods.find((m) => m.isDefault) ?? methods[0] ?? null);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setPaymentMethodError(toUserMessage(e, 'We could not load your payment method.'));
      })
      .finally(() => {
        if (!cancelled) setPaymentMethodsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [ordering]);

  const changePaymentMethod = useCallback(async () => {
    try {
      await openBillingPortal(returnPath);
    } catch (e) {
      setError(toUserMessage(e, 'Could not open the billing portal.'));
    }
  }, [returnPath]);

  async function applyPromotion(code: string) {
    setPromotionPending(true);
    setPromotionError(null);
    try {
      const result = await previewUpgrade({
        plan,
        billingInterval: 'monthly',
        promotionCode: code,
      });
      setAmountDue({
        cents: result.amountDueNowCents,
        currency: result.currency,
        previewToken: result.previewToken,
        charge: result.charge,
        recurring: result.recurring,
      });
      setReplacesScheduledChange(result.replacesScheduledChange);
      setPromotion(result.promotion);
    } catch (cause) {
      setPromotionError(toUserMessage(cause, 'That promotion code could not be applied.'));
    } finally {
      setPromotionPending(false);
    }
  }

  function removePromotion() {
    setPromotion(null);
    setPromotionError(null);
    setPreviewKey((value) => value + 1);
  }

  async function handleSubscribe() {
    setConfirming(true);
    setError(null);
    try {
      if (checkoutRequired) {
        const outcome = await startPlanCheckout({ plan, billingInterval: 'monthly' });
        if (outcome === 'handed-off') setConfirming(false);
        return;
      }
      if (!amountDue) throw new Error('Preview the upgrade price before subscribing.');
      const upgrade = await upgradePlanMidCycle({
        plan,
        billingInterval: 'monthly',
        previewToken: amountDue.previewToken,
        ...(promotion ? { promotionCode: promotion.code } : {}),
      });
      if (upgrade.activation === 'payment_handed_off') {
        if (upgrade.handoff === 'handed-off') setConfirming(false);
        return;
      }
      onUpgraded?.();
    } catch (e) {
      setError(toUserMessage(e, 'Upgrade failed. Your current plan is unchanged.'));
      setConfirming(false);
    }
  }

  const charge = amountDue?.charge ?? null;
  const currency = amountDue?.currency ?? 'usd';
  const renewalPrice = amountDue
    ? formatRenewalTerms(amountDue.recurring, 'monthly')
    : `${formatCatalogPrice(recurringUsd)}/month + tax`;
  const waitingForSession = !authInitialized;

  return (
    <div className="flex flex-col gap-4">
      {access === 'order' ? <ServiceNotices scope="billing" /> : null}
      <section
        aria-label="Order details"
        aria-busy={access === 'checking' || (access === 'order' && previewing)}
        aria-live="polite"
        className="rounded-2xl border border-border bg-card p-5 text-sm"
      >
        <h2 className="mb-4 text-h4">Order details</h2>

        {access === 'checking' ? (
          <p className="text-muted-foreground">Loading your account…</p>
        ) : access === 'signed-out' ? (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="text-danger-text">
              Your session expired before we could read your plan. Nothing has been charged.
            </p>
            <Link
              href={`/login?redirectTo=${encodeURIComponent(returnPath)}`}
              className="font-medium underline underline-offset-2"
            >
              Sign in again
            </Link>
          </div>
        ) : access === 'unavailable' ? (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="text-danger-text">
              We couldn’t load your billing account. Nothing has been charged.
            </p>
            <Button variant="outline" size="sm" onClick={() => void refreshBillingAccount()}>
              Try again
            </Button>
          </div>
        ) : access === 'current-plan' ? (
          <div className="flex flex-col items-start gap-3">
            <p className="font-semibold">You are already on {planLabel}.</p>
            <p className="text-muted-foreground">
              Nothing to buy here. Change or cancel your plan, and see your invoices, in billing
              settings.
            </p>
            <Link href="/settings/billing" className="font-medium underline underline-offset-2">
              Go to billing settings
            </Link>
          </div>
        ) : access === 'waitlist' ? (
          <dl className="flex justify-between gap-4 font-semibold">
            <dt>{planLabel}</dt>
            {waitlistPrice ? (
              <dd className="tabular-nums">
                {`${formatRecurringMoney(waitlistPrice.amountMinor, waitlistPrice.currency, 'monthly')} + tax`}
              </dd>
            ) : null}
          </dl>
        ) : previewing ? (
          <p className="text-muted-foreground">Calculating your prorated cost…</p>
        ) : checkoutRequired?.trial ? (
          <div className="flex flex-col gap-2">
            <dl className="flex flex-col gap-2">
              <div className="flex justify-between gap-4 font-semibold">
                <dt>Due today</dt>
                <dd className="tabular-nums">
                  {formatMoney(checkoutRequired.cents, checkoutRequired.currency)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">
                  From {formatRenewalDate(checkoutRequired.trial.convertsAt)}
                </dt>
                <dd className="tabular-nums">
                  {`${formatMoney(checkoutRequired.trial.amountCents, checkoutRequired.currency)}/month + tax`}
                </dd>
              </div>
            </dl>
            <p className="text-xs text-muted-foreground">
              {checkoutRequired.trial.days}-day free trial. Checkout asks for a card.
            </p>
          </div>
        ) : checkoutRequired ? (
          /*
            Not "Total due today". Starting a plan goes through Stripe Checkout,
            which calculates tax on its own page, so the figure here is the plan
            price and naming it a total would understate what gets charged.
          */
          <div className="flex flex-col gap-2">
            <dl className="flex justify-between gap-4 font-semibold">
              <dt>{planLabel}</dt>
              <dd className="tabular-nums">
                {formatMoney(checkoutRequired.cents, checkoutRequired.currency)}
              </dd>
            </dl>
            <p className="text-xs text-muted-foreground">Tax is calculated at checkout.</p>
          </div>
        ) : charge ? (
          <dl className="flex flex-col gap-2">
            {charge.lineItems.map((item, index) => (
              <div key={`${index}-${item.description}`} className="flex justify-between gap-4">
                <dt className="text-muted-foreground">
                  {describeUpgradeLine(item, { currentPlan: heldTier, targetPlan: plan })}
                </dt>
                <dd className="tabular-nums">{formatMoney(item.amountCents, currency)}</dd>
              </div>
            ))}
            <div className="mt-1 flex justify-between gap-4 border-t border-border pt-2">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="tabular-nums">{formatMoney(charge.subtotalCents, currency)}</dd>
            </div>
            {charge.discountCents !== 0 ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">
                  Discount{promotion ? ` (${promotion.code})` : ''}
                </dt>
                <dd className="tabular-nums">{formatMoney(-charge.discountCents, currency)}</dd>
              </div>
            ) : null}
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Tax</dt>
              <dd className="tabular-nums">{formatMoney(charge.taxCents, currency)}</dd>
            </div>
            {charge.appliedBalanceCents !== 0 ? (
              <>
                <div className="mt-1 flex justify-between gap-4 border-t border-border pt-2">
                  <dt className="text-muted-foreground">Total</dt>
                  <dd className="tabular-nums">{formatMoney(charge.totalCents, currency)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Applied balance</dt>
                  <dd className="tabular-nums">
                    {formatMoney(charge.appliedBalanceCents, currency)}
                  </dd>
                </div>
              </>
            ) : null}
            <div className="mt-2 flex justify-between gap-4 border-t border-border pt-3 text-base font-semibold">
              <dt>Total due today</dt>
              <dd className="tabular-nums">{formatMoney(charge.totalDueTodayCents, currency)}</dd>
            </div>
            {charge.creditToBalanceCents > 0 ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Credit toward future invoices</dt>
                <dd className="tabular-nums">
                  {formatMoney(charge.creditToBalanceCents, currency)}
                </dd>
              </div>
            ) : null}
          </dl>
        ) : amountDue ? (
          <dl className="flex justify-between gap-4 font-semibold">
            <dt>Total due today</dt>
            <dd className="tabular-nums">{formatMoney(amountDue.cents, currency)}</dd>
          </dl>
        ) : (
          /*
            Every branch above needs a figure the preview returned, so a failed
            preview fell through to nothing and left a titled card with an empty
            body, which reads as a panel still loading rather than one that
            gave up. The reason is already stated below in the error line; this
            says only that there is no order to show.
          */
          <p className="text-muted-foreground">
            No charge could be calculated for this plan right now.
          </p>
        )}
      </section>

      {access === 'order' ? (
        <>
          {!previewing && amountDue && !checkoutRequired ? (
            <UpgradePromotionCode
              inputId="upgrade-promotion-code"
              promotion={promotion}
              pending={promotionPending}
              error={promotionError}
              onApply={(code) => void applyPromotion(code)}
              onRemove={removePromotion}
            />
          ) : null}

          {!previewing && replacesScheduledChange ? (
            <p className="text-sm text-muted-foreground">
              Upgrading cancels the plan change you scheduled for your renewal.
            </p>
          ) : null}

          {!previewing && grandfatheredNotice && !checkoutRequired ? (
            <p className="text-sm text-muted-foreground">{grandfatheredNotice}</p>
          ) : null}

          {!previewing && (charge || amountDue || checkoutRequired) ? (
            <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
              {checkoutRequired?.trial
                ? `Your free trial ends on ${formatRenewalDate(checkoutRequired.trial.convertsAt)}. You will then be charged ${formatMoney(checkoutRequired.trial.amountCents, checkoutRequired.currency)}/month + tax until you cancel. Cancel before ${formatRenewalDate(checkoutRequired.trial.convertsAt)} in Settings > Billing and you won't be charged.`
                : charge?.renewsAt
                  ? `Your subscription will auto renew on ${formatRenewalDate(charge.renewsAt)}. You will be charged ${renewalPrice}.`
                  : `Your subscription will auto renew at ${renewalPrice}.`}
            </p>
          ) : null}

          {/*
            Named, not assumed. The previous flow charged whatever Stripe had on file
            without ever showing it, so the only way to find out which card was billed
            was the receipt afterwards.
          */}
          {checkoutRequired ? null : (
            <section
              aria-label="Payment method"
              className="rounded-2xl border border-border bg-card p-4"
            >
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-h5">Payment method</h2>
                  {paymentMethodError ? (
                    <p role="alert" className="mt-1 text-sm text-danger">
                      {paymentMethodError}
                    </p>
                  ) : (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {!paymentMethodsLoaded
                        ? 'Loading…'
                        : paymentMethod
                          ? describePaymentMethod(paymentMethod)
                          : 'No payment method on file'}
                    </p>
                  )}
                </div>
                <Button variant="outline" size="sm" onClick={() => void changePaymentMethod()}>
                  {paymentMethodsLoaded && !paymentMethod && !paymentMethodError ? 'Add' : 'Change'}
                </Button>
              </div>
            </section>
          )}

          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}

          {/*
            A recurring charge needs assent to the recurrence, not just to the number
            above it. Gating the button on this is what makes the agreement a
            deliberate act rather than a line of small print.
          */}
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(event) => setAgreed(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
            />
            <span>
              You agree that AGI Workforce will charge{' '}
              {checkoutRequired
                ? 'the payment method you provide at checkout'
                : 'your payment method'}{' '}
              {checkoutRequired?.trial
                ? `${formatMoney(checkoutRequired.trial.amountCents, checkoutRequired.currency)} plus tax on ${formatRenewalDate(checkoutRequired.trial.convertsAt)}, when your free trial ends, and on a recurring monthly basis after that`
                : 'in the amount above now and on a recurring monthly basis'}{' '}
              until you cancel in accordance with our{' '}
              <Link
                href="/terms"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2"
              >
                terms
              </Link>
              . You can cancel at any time in your account settings.
            </span>
          </label>

          <Button
            size="lg"
            onClick={() => void handleSubscribe()}
            disabled={
              waitingForSession ||
              previewing ||
              confirming ||
              !agreed ||
              (!amountDue && !checkoutRequired)
            }
          >
            {confirming
              ? 'Subscribing…'
              : checkoutRequired?.trial
                ? 'Start free trial'
                : `Subscribe to ${planLabel}`}
          </Button>
        </>
      ) : null}

      {access === 'waitlist' ? (
        <UpgradeWaitlistPanel
          key={plan}
          request={{ plan, billingInterval: 'monthly' }}
          onAccessGranted={async () => setAccessCodeRedeemed(true)}
        />
      ) : null}
    </div>
  );
}

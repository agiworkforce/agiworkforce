'use client';

import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Button,
  Spinner,
} from '@agiworkforce/ui';
import { getPublishedPlanPriceUsd } from '@agiworkforce/types';
import {
  CheckoutRequiredError,
  previewUpgrade,
  startPlanCheckout,
  upgradePlanMidCycle,
  UpgradeQuoteStaleError,
  previewSeatReduction,
  reduceTeamSeats,
  type CheckoutTrialTerms,
  type SeatReductionQuote,
  type UpgradeChargeBreakdown,
  type UpgradePromotionSummary,
  type UpgradeRecurringTerms,
} from '../services/stripe-payments';
import { UpgradePromotionCode } from './UpgradePromotionCode';
import {
  getBillingPlanDisplay,
  formatCatalogPrice,
  type SelectablePaidPlan,
} from '../lib/plan-display';
import {
  formatBillingDate,
  formatBillingMoney,
  formatRecurringMoney,
  formatRenewalTerms,
} from '../lib/billing-format';
import { unusedTimeNote } from '../lib/upgrade-line-labels';
import { toUserMessage } from '@/lib/user-error-message';
import { ENGLISH_ONLY } from '@shared/lib/english-only';

export interface UpgradeConfirmRequest {
  plan: SelectablePaidPlan;
  billingInterval: 'monthly' | 'yearly';
  seats?: number;
  /** The plan is already a per-seat plan, so this changes the seat count rather than upgrading. */
  seatChange?: boolean;
  /** Lowers the seat count of this workspace; credited, never charged. */
  seatReduction?: { organizationId: string };
}

interface UpgradeConfirmDialogProps {
  request: UpgradeConfirmRequest | null;
  onCancel: () => void;
  onConfirmed: () => void;
}

function totalSeatsOf(seats: { standard: number; premium: number }): number {
  return seats.standard + seats.premium;
}

function formatMoney(cents: number, currency: string): string {
  return formatBillingMoney(cents, currency);
}

function formatRenewalDate(iso: string): string {
  return formatBillingDate(iso) ?? '';
}

function describeTrial(input: {
  planLabel: string;
  trial: CheckoutTrialTerms;
  dueTodayCents: number;
  currency: string;
  intervalWord: string;
}): string {
  const { planLabel, trial, currency } = input;
  const convertsOn = formatRenewalDate(trial.convertsAt);
  return (
    `${planLabel} is free for ${trial.days} days, so you pay ` +
    `${formatMoney(input.dueTodayCents, currency)} today. ` +
    `Checkout asks for a card, and on ${convertsOn} it is charged ` +
    `${formatMoney(trial.amountCents, currency)} plus tax, then every ${input.intervalWord} ` +
    `until you cancel. Cancel before ${convertsOn} in Settings > Billing and you won't be charged.`
  );
}

export function UpgradeConfirmDialog({
  request,
  onCancel,
  onConfirmed,
}: UpgradeConfirmDialogProps) {
  const [amountDue, setAmountDue] = useState<{
    cents: number;
    currency: string;
    previewToken: string;
    charge: UpgradeChargeBreakdown | null;
    recurring: UpgradeRecurringTerms;
    grandfatheredNotice: string | null;
  } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [checkoutRequired, setCheckoutRequired] = useState<{
    cents: number;
    currency: string;
    trial: CheckoutTrialTerms | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [staleQuote, setStaleQuote] = useState<string | null>(null);
  const [promotion, setPromotion] = useState<UpgradePromotionSummary | null>(null);
  const [promotionPending, setPromotionPending] = useState(false);
  const [promotionError, setPromotionError] = useState<string | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const [reduction, setReduction] = useState<SeatReductionQuote | null>(null);

  useEffect(() => {
    setReduction(null);
    if (!request?.seatReduction) return;
    const { organizationId } = request.seatReduction;
    const seats = request.seats ?? 0;
    let cancelled = false;
    setPreviewing(true);
    setError(null);
    previewSeatReduction({ organizationId, seats })
      .then((quote) => {
        if (!cancelled) setReduction(quote);
      })
      .catch((e) => {
        if (!cancelled) setError(toUserMessage(e, 'Could not calculate the seat change.'));
      })
      .finally(() => {
        if (!cancelled) setPreviewing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [request]);

  useEffect(() => {
    if (request?.seatReduction) return;
    setPromotion(null);
    setPromotionError(null);
    if (!request) {
      setAmountDue(null);
      setError(null);
      setStaleQuote(null);
      setConfirming(false);
      setCheckoutRequired(null);
      return;
    }
    let cancelled = false;
    setPreviewing(true);
    setError(null);
    setAmountDue(null);
    setCheckoutRequired(null);
    previewUpgrade({
      plan: request.plan,
      billingInterval: request.billingInterval,
      ...(request.seats === undefined ? {} : { seats: request.seats }),
    })
      .then((r) => {
        if (!cancelled) {
          setAmountDue({
            cents: r.amountDueNowCents,
            currency: r.currency,
            previewToken: r.previewToken,
            charge: r.charge,
            recurring: r.recurring,
            grandfatheredNotice: r.grandfatheredNotice,
          });
        }
      })
      .catch((e) => {
        if (!cancelled) {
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
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [request, previewKey]);

  if (!request) return null;

  const display = getBillingPlanDisplay(request.plan);
  const planLabel = display.pricing.label;
  const unitPriceUsd = getPublishedPlanPriceUsd(request.plan, request.billingInterval);
  const intervalWord = request.billingInterval === 'yearly' ? 'year' : 'month';
  const isSeatChange = request.seatChange === true || request.seatReduction !== undefined;
  // A seat change may include Premium seats at their own price, so the Standard catalog price
  // times the seat count would misquote it; the figure comes from the preview or is not shown.
  const catalogRecurringPrice =
    unitPriceUsd === null || isSeatChange
      ? `the ${request.billingInterval} ${planLabel} price`
      : `${formatCatalogPrice(unitPriceUsd * (request.seats ?? 1))}/${intervalWord}`;
  const renewalTerms = amountDue
    ? formatRenewalTerms(amountDue.recurring, request.billingInterval)
    : `${catalogRecurringPrice} plus tax`;

  const summaryPrice = amountDue
    ? formatRecurringMoney(
        amountDue.recurring.amountCents,
        amountDue.recurring.currency,
        request.billingInterval,
      )
    : unitPriceUsd === null || isSeatChange
      ? null
      : catalogRecurringPrice;
  const summaryBillingLine = checkoutRequired?.trial
    ? `First charge ${formatRenewalDate(checkoutRequired.trial.convertsAt)}`
    : amountDue?.charge?.renewsAt
      ? `Renews ${formatRenewalDate(amountDue.charge.renewsAt)}`
      : `Billed ${request.billingInterval}`;

  const reductionDescription = previewing
    ? 'Calculating your seat change…'
    : reduction
      ? `Your workspace goes from ${totalSeatsOf(reduction.currentSeats)} to ${totalSeatsOf(reduction.seats)} seats. Unused time on the removed seats is credited toward the next invoice, and nothing is refunded to a card. Seats in use, including pending invitations, are kept.`
      : 'Review the seat change before it is applied.';

  async function applyPromotion(code: string) {
    if (!request) return;
    setPromotionPending(true);
    setPromotionError(null);
    try {
      const result = await previewUpgrade({
        plan: request.plan,
        billingInterval: request.billingInterval,
        ...(request.seats === undefined ? {} : { seats: request.seats }),
        promotionCode: code,
      });
      setAmountDue({
        cents: result.amountDueNowCents,
        currency: result.currency,
        previewToken: result.previewToken,
        charge: result.charge,
        recurring: result.recurring,
        grandfatheredNotice: result.grandfatheredNotice,
      });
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

  async function handleConfirm() {
    if (!request) return;
    setConfirming(true);
    setError(null);
    setStaleQuote(null);
    try {
      if (request.seatReduction) {
        if (!reduction) throw new Error('Preview the seat change before confirming.');
        await reduceTeamSeats({
          organizationId: request.seatReduction.organizationId,
          seats: request.seats ?? 0,
          prorationDate: reduction.prorationDate,
        });
        onConfirmed();
        return;
      }
      if (checkoutRequired) {
        const outcome = await startPlanCheckout({
          plan: request.plan,
          billingInterval: request.billingInterval,
          ...(request.seats === undefined ? {} : { seats: request.seats }),
        });
        if (outcome === 'handed-off') {
          setConfirming(false);
          onCancel();
        }
        return;
      }
      if (!amountDue) throw new Error('Preview the upgrade price before confirming.');
      const upgrade = await upgradePlanMidCycle({
        plan: request.plan,
        billingInterval: request.billingInterval,
        previewToken: amountDue.previewToken,
        ...(request.seats === undefined ? {} : { seats: request.seats }),
        ...(promotion ? { promotionCode: promotion.code } : {}),
      });
      if (upgrade.activation === 'payment_handed_off') {
        if (upgrade.handoff === 'handed-off') {
          setConfirming(false);
          onCancel();
        }
        return;
      }
      onConfirmed();
    } catch (e) {
      if (e instanceof UpgradeQuoteStaleError) {
        setStaleQuote(toUserMessage(e, 'The price changed. Nothing was charged. Check it again.'));
        setPreviewKey((value) => value + 1);
        setConfirming(false);
        return;
      }
      setError(
        toUserMessage(
          e,
          isSeatChange
            ? 'The seat change failed. Your seats are unchanged.'
            : 'Upgrade failed. Your current plan is unchanged.',
        ),
      );
      setConfirming(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !confirming) onCancel();
      }}
    >
      <DialogContent {...ENGLISH_ONLY} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isSeatChange ? 'Change seats' : `Upgrade to ${planLabel}`}</DialogTitle>
          <DialogDescription>
            {request.seatReduction
              ? reductionDescription
              : previewing
                ? 'Calculating your prorated cost…'
                : checkoutRequired?.trial
                  ? describeTrial({
                      planLabel,
                      trial: checkoutRequired.trial,
                      dueTodayCents: checkoutRequired.cents,
                      currency: checkoutRequired.currency,
                      intervalWord,
                    })
                  : checkoutRequired
                    ? `Your current plan has no paid Stripe charge to credit, so this is not a prorated upgrade. Starting ${planLabel} costs ${formatMoney(checkoutRequired.cents, checkoutRequired.currency)} today. Your existing AGI usage will carry over after checkout completes.`
                    : amountDue
                      ? amountDue.charge
                        ? 'Review the charge before it goes to your saved card.'
                        : `You'll be charged ${formatMoney(amountDue.cents, amountDue.currency)} today. After that, ${planLabel} renews at ${renewalTerms}.`
                      : 'Review your upgrade before it is charged to your saved card.'}
          </DialogDescription>
        </DialogHeader>

        {previewing || request.seatReduction ? null : (
          <section
            aria-label="Plan summary"
            className="flex items-start justify-between gap-4 rounded-lg bg-muted/40 p-4 text-sm"
          >
            <div>
              <p className="font-semibold">{planLabel}</p>
              <p className="mt-0.5 text-[color:var(--text-2)]">{summaryBillingLine}</p>
            </div>
            {summaryPrice ? <p className="font-semibold tabular-nums">{summaryPrice}</p> : null}
          </section>
        )}

        {reduction ? (
          <section aria-label="Seat change" className="rounded-lg border border-border p-4 text-sm">
            <dl className="flex flex-col gap-2">
              <div className="flex justify-between gap-4">
                <dt className="text-[color:var(--text-2)]">Seats</dt>
                <dd className="tabular-nums">
                  {totalSeatsOf(reduction.currentSeats)} to {totalSeatsOf(reduction.seats)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[color:var(--text-2)]">In use or invited</dt>
                <dd className="tabular-nums">{reduction.seatsInUse}</dd>
              </div>
              {reduction.seats.premium > 0 ? (
                <div className="flex justify-between gap-4">
                  <dt className="text-[color:var(--text-2)]">Premium seats kept</dt>
                  <dd className="tabular-nums">{reduction.seats.premium}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-4">
                <dt className="text-[color:var(--text-2)]">Credit toward next invoice</dt>
                <dd className="tabular-nums">
                  {formatMoney(reduction.creditCents, reduction.currency)}
                </dd>
              </div>
              <div className="mt-1 flex justify-between gap-4 border-t pt-2 font-semibold">
                <dt>New renewal price</dt>
                <dd className="tabular-nums">
                  {formatRecurringMoney(
                    reduction.recurringCents,
                    reduction.currency,
                    reduction.interval,
                  )}
                </dd>
              </div>
            </dl>
            {reduction.renewsAt ? (
              <p className="mt-3 text-xs text-[color:var(--text-3)]">
                Renews {formatRenewalDate(reduction.renewsAt)}. Plus tax where it applies.
              </p>
            ) : null}
          </section>
        ) : null}

        {/*
          An itemized receipt rather than one number in a sentence. Every row is
          a real Stripe proration line, so what is listed here is what the
          invoice will hold: the new plan for the period being started, minus a
          credit for unused time on the old one, then tax.
        */}
        {amountDue?.charge ? (
          <section
            aria-label="Order details"
            className="rounded-lg border border-border p-4 text-sm"
          >
            <h3 className="mb-3 font-medium">Order details</h3>
            <dl className="flex flex-col gap-2">
              {amountDue.charge.lineItems.map((item) => (
                <div key={item.description} className="flex justify-between gap-4">
                  <dt className="text-[color:var(--text-2)]">{item.description}</dt>
                  <dd className="tabular-nums">
                    {formatMoney(item.amountCents, amountDue.currency)}
                  </dd>
                </div>
              ))}
              <div className="mt-1 flex justify-between gap-4 border-t pt-2">
                <dt className="text-[color:var(--text-2)]">Subtotal</dt>
                <dd className="tabular-nums">
                  {formatMoney(amountDue.charge.subtotalCents, amountDue.currency)}
                </dd>
              </div>
              {amountDue.charge.discountCents !== 0 ? (
                <div className="flex justify-between gap-4">
                  <dt className="text-[color:var(--text-2)]">
                    Discount{promotion ? ` (${promotion.code})` : ''}
                  </dt>
                  <dd className="tabular-nums">
                    {formatMoney(-amountDue.charge.discountCents, amountDue.currency)}
                  </dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-4">
                <dt className="text-[color:var(--text-2)]">Tax</dt>
                <dd className="tabular-nums">
                  {formatMoney(amountDue.charge.taxCents, amountDue.currency)}
                </dd>
              </div>
              {/*
                Total and Total due today are different numbers whenever the
                account carries a Stripe balance, so both are shown rather than
                collapsing them and leaving the difference unexplained.
              */}
              {amountDue.charge.appliedBalanceCents !== 0 ? (
                <>
                  <div className="mt-1 flex justify-between gap-4 border-t pt-2">
                    <dt className="text-[color:var(--text-2)]">Total</dt>
                    <dd className="tabular-nums">
                      {formatMoney(amountDue.charge.totalCents, amountDue.currency)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-[color:var(--text-2)]">Applied balance</dt>
                    <dd className="tabular-nums">
                      {formatMoney(amountDue.charge.appliedBalanceCents, amountDue.currency)}
                    </dd>
                  </div>
                </>
              ) : null}
              <div className="mt-1 flex justify-between gap-4 border-t pt-2 font-semibold">
                <dt>Total due today</dt>
                <dd className="tabular-nums">
                  {formatMoney(amountDue.charge.totalDueTodayCents, amountDue.currency)}
                </dd>
              </div>
              {amountDue.charge.creditToBalanceCents > 0 ? (
                <div className="flex justify-between gap-4">
                  <dt className="text-[color:var(--text-2)]">Credit toward future invoices</dt>
                  <dd className="tabular-nums">
                    {formatMoney(amountDue.charge.creditToBalanceCents, amountDue.currency)}
                  </dd>
                </div>
              ) : null}
            </dl>
            {unusedTimeNote(amountDue.charge, isSeatChange) ? (
              <p className="mt-3 text-xs text-[color:var(--text-3)]">
                {unusedTimeNote(amountDue.charge, isSeatChange)}
              </p>
            ) : null}
            {/*
              Always stated, date or not. What recurs afterwards is the part a
              user is most likely to be surprised by later, so it must not be
              conditional on Stripe having returned a period end.
            */}
            <p className="mt-3 text-xs text-[color:var(--text-3)]">
              {amountDue.charge.renewsAt
                ? `Renews ${formatRenewalDate(amountDue.charge.renewsAt)}, then ${renewalTerms}.`
                : `Then ${renewalTerms} at each renewal.`}
            </p>
          </section>
        ) : null}

        {amountDue && !previewing && !checkoutRequired ? (
          <UpgradePromotionCode
            inputId="upgrade-dialog-promotion-code"
            promotion={promotion}
            pending={promotionPending}
            error={promotionError}
            onApply={(code) => void applyPromotion(code)}
            onRemove={removePromotion}
          />
        ) : null}

        {amountDue?.grandfatheredNotice ? (
          <p className="text-sm text-[color:var(--text-2)]">{amountDue.grandfatheredNotice}</p>
        ) : null}

        {error || staleQuote ? (
          <p role="alert" className="text-sm text-danger">
            {error ?? staleQuote}
          </p>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={confirming}>
            Cancel
          </Button>
          <Button
            onClick={handleConfirm}
            isLoading={confirming}
            disabled={
              previewing ||
              confirming ||
              (request.seatReduction ? !reduction : !amountDue && !checkoutRequired)
            }
          >
            {confirming ? (
              <>
                <Spinner size="sm" aria-hidden="true" />
                {isSeatChange ? 'Changing seats…' : 'Upgrading…'}
              </>
            ) : request.seatReduction ? (
              reduction ? (
                `Confirm · ${totalSeatsOf(reduction.seats)} seats`
              ) : (
                'Confirm'
              )
            ) : checkoutRequired?.trial ? (
              'Start free trial'
            ) : checkoutRequired ? (
              `Start ${planLabel} · pay ${formatMoney(checkoutRequired.cents, checkoutRequired.currency)}`
            ) : amountDue ? (
              `Confirm and pay ${formatMoney(amountDue.cents, amountDue.currency)}`
            ) : (
              'Confirm'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

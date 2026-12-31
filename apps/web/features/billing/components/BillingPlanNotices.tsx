'use client';

import type { ReactNode } from 'react';
import { Button } from '@agiworkforce/ui';
import { getBillingPlanPricing, grandfatheredYearlyBillingNotice } from '@agiworkforce/types';
import type { OpenDispute, PlanChangeState } from '../lib/billing-account-types';
import {
  formatBillingDate,
  formatBillingDateFromSeconds,
  formatBillingMoney,
  formatRecurringMoney,
} from '../lib/billing-format';

const DAY_MS = 24 * 60 * 60 * 1000;
const PAYMENT_FAILURE_HELP_HREF = '/payment-failure';

export interface OpenInvoiceLink {
  amountCents: number;
  currency: string;
  url: string;
}

export interface BillingPlanNoticesProps {
  planLabel: string;
  status: string;
  billingSource: string | null;
  isEnterprise: boolean;
  periodEndSeconds: number | null;
  cancelAtPeriodEnd: boolean;
  planState: PlanChangeState | null;
  catalogPriceLabel: string | null;
  paymentMethodLabel: string | null;
  openInvoice: OpenInvoiceLink | null;
  /** An open card dispute; it replaces the failed-payment and ending notices. */
  dispute?: OpenDispute | null;
  /** The dispute lookup failed, so a past-due plan may really be a dispute hold. */
  disputeUnknown?: boolean;
  actionPending: boolean;
  actionError: string | null;
  portalPending: boolean;
  onResume: () => void;
  onOpenPortal: () => void;
  onSwitchToMonthly?: () => void;
}

function Notice({
  tone,
  children,
  actions,
}: {
  tone: 'neutral' | 'destructive';
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div
      role={tone === 'destructive' ? 'alert' : undefined}
      className={
        tone === 'destructive'
          ? 'flex flex-col gap-3 rounded-md border border-border bg-card p-3 text-[13px] leading-relaxed text-[color:var(--settings-destructive-text)]'
          : 'flex flex-col gap-3 rounded-md border border-border bg-card p-3 text-[13px] leading-relaxed'
      }
    >
      <div className="flex flex-col gap-1.5">{children}</div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

function trialLengthDays(state: PlanChangeState | null): number | null {
  if (!state?.trialStart || !state.trialEnd) return null;
  const days = Math.round((Date.parse(state.trialEnd) - Date.parse(state.trialStart)) / DAY_MS);
  return Number.isFinite(days) && days > 0 ? days : null;
}

export function BillingPlanNotices({
  planLabel,
  status,
  billingSource,
  isEnterprise,
  periodEndSeconds,
  cancelAtPeriodEnd,
  planState,
  catalogPriceLabel,
  paymentMethodLabel,
  openInvoice,
  dispute = null,
  disputeUnknown = false,
  actionPending,
  actionError,
  portalPending,
  onResume,
  onOpenPortal,
  onSwitchToMonthly,
}: BillingPlanNoticesProps) {
  const stripeBilled = billingSource === 'stripe';
  const periodEnd =
    formatBillingDate(planState?.periodEnd) ?? formatBillingDateFromSeconds(periodEndSeconds);
  const endsOn = formatBillingDate(planState?.cancelAt) ?? (cancelAtPeriodEnd ? periodEnd : null);
  const endingSoon = planState ? planState.cancelAt !== null : cancelAtPeriodEnd;
  const renewalPrice = planState?.price
    ? `${formatRecurringMoney(planState.price.amountCents, planState.price.currency, planState.price.interval)} plus tax`
    : catalogPriceLabel;
  const scheduled = planState?.scheduledChange ?? null;
  const notices: ReactNode[] = [];

  const resumeButton = (label: string) => (
    <Button
      key="resume"
      size="sm"
      variant="outline"
      className="pointer-coarse:h-11"
      onClick={onResume}
      disabled={actionPending}
      isLoading={actionPending}
    >
      {label}
    </Button>
  );

  if (dispute && !isEnterprise) {
    const disputedAmount = formatBillingMoney(dispute.amountCents, dispute.currency);
    const openedOn = formatBillingDate(dispute.openedAt);
    return (
      <div className="flex flex-col gap-3">
        <Notice tone="destructive">
          <p className="font-medium">
            A {disputedAmount} payment is disputed with your bank
            {openedOn ? `, opened on ${openedOn}` : ''}.
          </p>
          <p>
            During a dispute, your account has Free limits and your {planLabel} credits are on hold.
            Your chats, projects and files stay. If you win, your plan and credits come back.
          </p>
          <p>
            <a href="/support" className="font-medium underline underline-offset-2">
              Contact support about this dispute
            </a>
          </p>
        </Notice>
      </div>
    );
  }

  if ((status === 'past_due' || status === 'unpaid') && !isEnterprise) {
    notices.push(
      <Notice
        key="past-due"
        tone="destructive"
        actions={
          stripeBilled && !disputeUnknown ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="pointer-coarse:h-11"
                onClick={onOpenPortal}
                disabled={portalPending}
                isLoading={portalPending}
              >
                Update payment method
              </Button>
              {openInvoice ? (
                <a
                  href={openInvoice.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center rounded-md border border-border px-3 font-medium pointer-coarse:h-11"
                >
                  Pay {formatBillingMoney(openInvoice.amountCents, openInvoice.currency)} now
                </a>
              ) : null}
            </>
          ) : null
        }
      >
        <p className="font-medium">
          Your last {planLabel} payment failed, so the plan is{' '}
          {status === 'unpaid' ? 'unpaid' : 'past due'}.
        </p>
        {disputeUnknown ? (
          <p>
            We couldn’t check for a card dispute, so payment actions are hidden. Reload this page or
            contact support.
          </p>
        ) : stripeBilled ? (
          <p>
            Updating your payment method does not retry the payment by itself.
            {openInvoice
              ? ` After you update it, use Pay ${formatBillingMoney(openInvoice.amountCents, openInvoice.currency)} now, or wait for the next automatic try.`
              : ' After you update it, the next automatic retry uses the new method.'}
          </p>
        ) : null}
        <p>
          Self-serve plans have no grace period: paid features stop at the first failed renewal and
          come back as soon as the payment succeeds. Your chats and files stay. See{' '}
          <a
            href={PAYMENT_FAILURE_HELP_HREF}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium underline underline-offset-2"
          >
            why a payment fails and what to do
          </a>
          .
        </p>
      </Notice>,
    );
  }

  if (status === 'trialing') {
    const days = trialLengthDays(planState);
    const trialEnd = formatBillingDate(planState?.trialEnd) ?? periodEnd;
    notices.push(
      <Notice
        key="trial"
        tone="neutral"
        actions={
          stripeBilled && endingSoon ? resumeButton(`Continue ${planLabel} after the trial`) : null
        }
      >
        <p className="font-medium">
          {days ? `Your ${days}-day free trial of ${planLabel}` : `Your ${planLabel} trial`}
          {trialEnd ? ` ends on ${trialEnd}.` : ' is active.'}
        </p>
        {billingSource === 'manual' ? (
          <p>After that you’re on Free. Your chats, projects and files stay.</p>
        ) : !stripeBilled ? null : endingSoon ? (
          <p>
            You won’t be charged. After the trial you’re on Free. Your chats, projects and files
            stay.
          </p>
        ) : (
          <p>
            {planLabel} renews {renewalPrice ? ` at ${renewalPrice}` : ''} on{' '}
            {paymentMethodLabel ?? 'your payment method'} unless you cancel before{' '}
            {trialEnd ?? 'it ends'}.
          </p>
        )}
      </Notice>,
    );
  } else if (endingSoon && endsOn) {
    notices.push(
      <Notice
        key="ending"
        tone="neutral"
        actions={stripeBilled ? resumeButton(`Resume ${planLabel}`) : null}
      >
        <p className="font-medium">
          Your {planLabel} plan ends on {endsOn}.
        </p>
        <p>
          You keep {planLabel} until then. After that you’re on Free. Your chats, projects and files
          stay.
        </p>
      </Notice>,
    );
  }

  const currentInterval = planState?.price?.interval ?? null;

  if (scheduled) {
    const nextLabel = getBillingPlanPricing(scheduled.plan).label;
    const switchOn = formatBillingDate(scheduled.effectiveAt);
    const nextInterval = scheduled.price?.interval ?? null;
    const cadenceOnly =
      scheduled.plan === planState?.plan &&
      nextInterval !== null &&
      currentInterval !== null &&
      nextInterval !== currentInterval;
    notices.push(
      <Notice
        key="scheduled"
        tone="neutral"
        actions={resumeButton(
          cadenceOnly ? `Keep ${currentInterval} billing` : `Keep ${planLabel}`,
        )}
      >
        <p className="font-medium">
          {cadenceOnly
            ? `Your ${planLabel} plan switches to ${nextInterval} billing`
            : `Your plan switches to ${nextLabel}`}
          {switchOn ? ` on ${switchOn}` : ''}
          {scheduled.price
            ? `, at ${formatRecurringMoney(scheduled.price.amountCents, scheduled.price.currency, scheduled.price.interval)} plus tax`
            : ''}
          .
        </p>
        <p>
          {cadenceOnly
            ? `You keep ${currentInterval} billing until then.`
            : `You keep ${planLabel} and its credits until then.`}
        </p>
      </Notice>,
    );
  }

  const grandfatheredNotice =
    currentInterval === 'yearly' && planState
      ? grandfatheredYearlyBillingNotice(planState.plan)
      : null;
  if (grandfatheredNotice && !endingSoon && !scheduled) {
    notices.push(
      <Notice
        key="grandfathered"
        tone="neutral"
        actions={
          stripeBilled && planState?.cadenceSwitch && onSwitchToMonthly ? (
            <Button
              size="sm"
              variant="outline"
              className="pointer-coarse:h-11"
              onClick={onSwitchToMonthly}
              disabled={actionPending}
              isLoading={actionPending}
            >
              Switch to monthly billing
            </Button>
          ) : null
        }
      >
        <p>{grandfatheredNotice}</p>
      </Notice>,
    );
  }

  if (notices.length === 0 && !actionError) return null;

  return (
    <div className="flex flex-col gap-3">
      {notices}
      {actionError ? (
        <p role="alert" className="text-[13px] text-destructive-text">
          {actionError}
        </p>
      ) : null}
    </div>
  );
}

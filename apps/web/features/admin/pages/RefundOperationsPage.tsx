'use client';

import { useCallback, useEffect, useState } from 'react';
import { Spinner, translateUiPlural, useConfirmAction } from '@agiworkforce/ui';
import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import { toUserMessage } from '@/lib/user-error-message';
import { requestJson } from '@/shared/utils/request-json';
import {
  OPERATOR_REFUND_STRIPE_REASONS,
  REFUND_REQUEST_REASON_LABELS,
  formatPaymentAmount,
  paymentFractionDigits,
  refundingStoreOf,
  type OperatorRefundRequestView,
  type OperatorRefundStripeReason,
  type RefundAssessment,
  type RefundableChargeView,
  type RefundingStore,
} from '@/lib/billing/refund-requests';
import type {
  OperatorAccountBillingView,
  OperatorRefundableChargeView,
  PendingRefundRequestView,
  StatutoryRepaymentClock,
} from '@/lib/services/billing-refund-service';
import { formatDateTime } from '../lib/operator-format';
import { ACTION_CLASS, DESTRUCTIVE_CLASS } from '../lib/operator-styles';
import { sendWithStepUp } from '../components/staff-admin-request';
import { PageTitle } from '@shared/components/PaneTitle';

const ENDPOINT = '/api/admin/billing-refunds';

const CARD_CLASS = 'rounded-xl border border-border bg-card p-5';
const FIELD_CLASS =
  'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-border';

const ASSESSMENT_LABEL: Record<RefundAssessment, string> = {
  statutory_withdrawal: 'Statutory withdrawal',
  unused_within_policy: 'Unused, inside the 7-day window',
  needs_review: 'Needs a decision',
};

const STRIPE_REASON_LABEL: Record<OperatorRefundStripeReason, string> = {
  requested_by_customer: 'Requested by the customer',
  duplicate: 'Duplicate charge',
  fraudulent: 'Fraudulent charge',
};

interface RefundTarget {
  charge: Pick<RefundableChargeView, 'id' | 'kind' | 'refundableCents' | 'currency'>;
  requestId: string | null;
  statutoryCents: number | null;
  minimumCents: number;
  /** What a 14-day withdrawal is owed; paying less needs an override reason. */
  owedCents: number | null;
  repayment: StatutoryRepaymentClock | null;
}

interface RefundOutcome {
  refundId: string;
  refundStatus: string | null;
  amountCents: number;
  currency: string;
  planEnded: boolean;
}

interface DecisionOutcome {
  customerNotified: boolean;
}

const NOT_NOTIFIED_NOTICE =
  'The decision is saved, but the customer notification could not be recorded, so they have not been told. Write to them yourself.';

function toMinorUnits(value: string, currency: string): number | null {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return Math.round(amount * 10 ** paymentFractionDigits(currency));
}

function toMajorUnits(amount: number, currency: string): string {
  return (amount / 10 ** paymentFractionDigits(currency)).toString();
}

function owedOnWithdrawal(request: PendingRefundRequestView): number | null {
  return request.statutory?.floorCents ?? null;
}

function describeRepaymentClock(clock: StatutoryRepaymentClock): string {
  const days = Math.abs(clock.daysRemaining);
  if (clock.overdue) {
    return translateUiPlural('settings', 'counts.daysOverdue', days, {
      one: '{{count}} day overdue',
      other: '{{count}} days overdue',
    });
  }
  if (clock.daysRemaining === 0) return 'due today';
  return translateUiPlural('settings', 'counts.daysLeft', days, {
    one: '{{count}} day left',
    other: '{{count}} days left',
  });
}

function requestTarget(request: PendingRefundRequestView): RefundTarget {
  return {
    charge: {
      id: request.chargeId,
      kind: request.chargeKind,
      refundableCents: request.chargeAmountCents,
      currency: request.chargeCurrency,
    },
    requestId: request.id,
    statutoryCents: request.statutory?.minimumCents ?? null,
    minimumCents:
      request.assessment === 'statutory_withdrawal' ? (request.assessedRefundCents ?? 0) : 0,
    owedCents: owedOnWithdrawal(request),
    repayment: request.statutory?.repayment ?? null,
  };
}

function chargeTarget(charge: OperatorRefundableChargeView): RefundTarget {
  return {
    charge,
    requestId: null,
    statutoryCents: charge.withdrawalEligible ? charge.statutoryOwedCents : null,
    minimumCents: 0,
    owedCents: null,
    repayment: null,
  };
}

function RequestRow({
  request,
  onRefund,
  onStoreRefund,
  onDecline,
}: {
  request: PendingRefundRequestView;
  onRefund: (target: RefundTarget) => void;
  onStoreRefund: (request: OperatorRefundRequestView, store: RefundingStore) => void;
  onDecline: (request: PendingRefundRequestView) => void;
}) {
  const store = refundingStoreOf(request.chargeId);
  const statutory = request.statutory;
  return (
    <li className="flex flex-col gap-2 py-3 md:flex-row md:items-start md:justify-between">
      <div className="min-w-0 space-y-1 text-sm">
        <p className="text-foreground">
          {formatPaymentAmount(request.chargeAmountCents, request.chargeCurrency)}{' '}
          {request.chargeKind === 'plan' ? 'plan payment' : 'credit top-up'} on{' '}
          {formatDateTime(request.chargeCreatedAt)}
        </p>
        <p className="text-sm text-muted-foreground">
          {REFUND_REQUEST_REASON_LABELS[request.reason]}, {ASSESSMENT_LABEL[request.assessment]}
          {request.assessedRefundCents !== null
            ? `, assessed ${formatPaymentAmount(request.assessedRefundCents, request.chargeCurrency)}`
            : ''}
          {request.billingCountry ? `, billed in ${request.billingCountry}` : ''}, asked{' '}
          {formatDateTime(request.createdAt)}
        </p>
        {statutory ? (
          <p className="text-sm" data-overdue={statutory.repayment.overdue ? 'true' : 'false'}>
            <span className="text-muted-foreground">
              14-day withdrawal: owed{' '}
              {statutory.minimumCents !== null
                ? formatPaymentAmount(statutory.minimumCents, request.chargeCurrency)
                : 'an amount the records could not work out, so the whole payment unless you record why not'}
              , refund by {formatDateTime(statutory.repayment.dueAt)},{' '}
            </span>
            <span
              className={
                statutory.repayment.overdue ? 'font-medium text-danger' : 'text-muted-foreground'
              }
            >
              {describeRepaymentClock(statutory.repayment)}
            </span>
          </p>
        ) : null}
        {request.details ? (
          <p className="break-words text-sm text-muted-foreground">“{request.details}”</p>
        ) : null}
        <p className="font-mono text-sm text-muted-foreground">
          {request.userId}, {request.chargeId}
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        {store ? (
          <button
            type="button"
            className={ACTION_CLASS}
            onClick={() => onStoreRefund(request, store)}
          >
            Record {store} refund
          </button>
        ) : (
          <button
            type="button"
            className={ACTION_CLASS}
            onClick={() => onRefund(requestTarget(request))}
          >
            Refund
          </button>
        )}
        <button type="button" className={ACTION_CLASS} onClick={() => onDecline(request)}>
          Decline
        </button>
      </div>
    </li>
  );
}

export default function RefundOperationsPage() {
  const { confirm, dialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();
  const [pending, setPending] = useState<PendingRefundRequestView[]>([]);
  const [loadingPending, setLoadingPending] = useState(true);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [account, setAccount] = useState<OperatorAccountBillingView | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [target, setTarget] = useState<RefundTarget | null>(null);
  const [refundKey, setRefundKey] = useState('');
  const [amount, setAmount] = useState('');
  const [stripeReason, setStripeReason] =
    useState<OperatorRefundStripeReason>('requested_by_customer');
  const [note, setNote] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [endPlan, setEndPlan] = useState(true);
  const [declining, setDeclining] = useState<PendingRefundRequestView | null>(null);
  const [declineNote, setDeclineNote] = useState('');
  const [declineOverride, setDeclineOverride] = useState('');
  const [holdReason, setHoldReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadPending = useCallback(async () => {
    setLoadingPending(true);
    try {
      const body = await requestJson<{ pending: PendingRefundRequestView[] }>(ENDPOINT);
      setPending(body.pending);
      setPendingError(null);
    } catch (loadError) {
      setPendingError(toUserMessage(loadError, 'The refund queue could not be loaded.'));
    } finally {
      setLoadingPending(false);
    }
  }, []);

  useEffect(() => {
    void loadPending();
  }, [loadPending]);

  // The founder console links here with the account it was looking at.
  useEffect(() => {
    const preset = new URLSearchParams(window.location.search).get('account');
    if (preset) {
      setQuery(preset);
      void lookUp(preset);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once for the link's account
  }, []);

  async function lookUp(search = query) {
    const candidate = search.trim();
    if (!candidate) {
      setError('Enter an email, account id, customer id, payment intent id or charge id.');
      return;
    }
    setLookingUp(true);
    setError(null);
    try {
      const body = await requestJson<{ account: OperatorAccountBillingView }>(
        `${ENDPOINT}?q=${encodeURIComponent(candidate)}`,
      );
      setAccount(body.account);
    } catch (lookupError) {
      setAccount(null);
      setError(toUserMessage(lookupError, 'No account matches that lookup.'));
    } finally {
      setLookingUp(false);
    }
  }

  function openRefund(next: RefundTarget) {
    setTarget(next);
    setRefundKey(crypto.randomUUID());
    setAmount(
      toMajorUnits(
        next.requestId !== null && next.statutoryCents !== null && next.statutoryCents > 0
          ? Math.min(next.statutoryCents, next.charge.refundableCents)
          : next.charge.refundableCents,
        next.charge.currency,
      ),
    );
    setStripeReason('requested_by_customer');
    setNote('');
    setOverrideReason('');
    setEndPlan(next.charge.kind === 'plan');
    setNotice(null);
    setError(null);
  }

  // The proof is bound to the payment or request the action decides, which is
  // the id the route passes to its own check.
  function post<T>(
    payload: Record<string, unknown>,
    resourceId: string,
    fallback: string,
    idempotencyKey?: string,
  ): Promise<T> {
    return sendWithStepUp<T>(
      withStepUp,
      ENDPOINT,
      'POST',
      payload,
      resourceId,
      fallback,
      idempotencyKey ? { 'Idempotency-Key': `agi.refund.admin.${idempotencyKey}` } : {},
    );
  }

  function submitRefund() {
    if (!target) return;
    const recordedNote = note.trim();
    const amountCents = toMinorUnits(amount, target.charge.currency);
    if (!recordedNote) {
      setError('A reason is required; it is written to the audit log with your account.');
      return;
    }
    if (amountCents === null || amountCents > target.charge.refundableCents) {
      setError(
        `Enter an amount up to ${formatPaymentAmount(target.charge.refundableCents, target.charge.currency)}.`,
      );
      return;
    }
    if (amountCents < Math.min(target.minimumCents, target.charge.refundableCents)) {
      setError(
        `This is a statutory withdrawal, so refund at least ${formatPaymentAmount(target.minimumCents, target.charge.currency)}.`,
      );
      return;
    }
    const owed =
      target.owedCents === null ? 0 : Math.min(target.owedCents, target.charge.refundableCents);
    const statutoryOverride = amountCents < owed ? overrideReason.trim() : '';
    if (amountCents < owed && !statutoryOverride) {
      setError(
        `This 14-day withdrawal is owed ${formatPaymentAmount(owed, target.charge.currency)}. Refund that much, or record why you are paying less.`,
      );
      return;
    }
    const ending = target.charge.kind === 'plan' && endPlan;
    confirm({
      title: `Refund ${formatPaymentAmount(amountCents, target.charge.currency)}?`,
      description:
        `Stripe sends ${formatPaymentAmount(amountCents, target.charge.currency)} back to the card that paid, and it cannot be taken back. ` +
        (target.charge.kind === 'top_up'
          ? 'The credits bought with this payment are removed in proportion when Stripe confirms. '
          : 'The plan credits for the current period are removed in proportion when Stripe confirms. ') +
        (ending
          ? 'The subscription is canceled now, so the customer loses the plan today and is not billed again. '
          : '') +
        'Your account, the reason and the time are written to the audit log.',
      confirmLabel: 'Refund',
      onConfirm: async () => {
        setError(null);
        try {
          const outcome = await post<RefundOutcome>(
            {
              action: 'refund',
              chargeId: target.charge.id,
              amountCents: amountCents === target.charge.refundableCents ? null : amountCents,
              note: recordedNote,
              stripeReason,
              requestId: target.requestId,
              endPlan: ending,
              statutoryOverride: statutoryOverride || null,
            },
            target.charge.id,
            'The refund was not issued.',
            refundKey,
          );
          setNotice(
            `Refund ${outcome.refundId} for ${formatPaymentAmount(outcome.amountCents, outcome.currency)} is ${outcome.refundStatus ?? 'submitted'}${outcome.planEnded ? ', and the subscription is canceled' : ''}.`,
          );
          setTarget(null);
          await loadPending();
          if (account) await lookUp(account.userId);
        } catch (refundError) {
          if (!isStepUpCancelled(refundError)) {
            setError(toUserMessage(refundError, 'The refund was not issued.'));
          }
        }
      },
    });
  }

  function submitStoreRefund(request: OperatorRefundRequestView, store: RefundingStore) {
    const refunded = formatPaymentAmount(request.chargeAmountCents, request.chargeCurrency);
    confirm({
      title: `Record this as refunded by ${store}?`,
      description: `This closes the request as refunded for ${refunded} and tells the customer ${store} returned their money. It moves no money and cannot be reopened, so do it only after ${store} shows the refund.`,
      confirmLabel: 'Record refund',
      onConfirm: async () => {
        setError(null);
        try {
          const { customerNotified } = await post<DecisionOutcome>(
            {
              action: 'store_refund',
              requestId: request.id,
              amountCents: null,
              note: `Refunded through ${store}.`,
            },
            request.id,
            'The refund was not recorded.',
          );
          setNotice(
            `The request is closed as refunded by ${store}. ${customerNotified ? 'The customer was told.' : NOT_NOTIFIED_NOTICE}`,
          );
          await loadPending();
          if (account) await lookUp(account.userId);
        } catch (storeRefundError) {
          if (!isStepUpCancelled(storeRefundError)) {
            setError(toUserMessage(storeRefundError, 'The refund was not recorded.'));
          }
        }
      },
    });
  }

  function releaseCreditHold(userId: string, chargeId: string) {
    const recordedReason = holdReason.trim();
    if (!recordedReason) {
      setError('Write how you checked this purchase. The reason goes to the audit log.');
      return;
    }
    confirm({
      title: 'Clear this hold?',
      description: `Bought credits can be spent again once nothing else holds them (${chargeId}). If the cardholder disputes the payment later, credits already spent cannot be taken back.`,
      confirmLabel: 'Clear hold',
      onConfirm: async () => {
        setError(null);
        try {
          const { creditsPayAgain } = await post<{ creditsPayAgain: boolean }>(
            {
              action: 'release_credit_hold',
              userId,
              chargeId,
              note: recordedReason,
            },
            chargeId,
            'The hold was not cleared.',
          );
          setNotice(
            creditsPayAgain
              ? 'The hold is cleared and the credits can be spent again.'
              : 'The hold is cleared. The credits stay on hold for another reason.',
          );
          setHoldReason('');
          await lookUp(userId);
        } catch (releaseError) {
          if (!isStepUpCancelled(releaseError)) {
            setError(toUserMessage(releaseError, 'The hold was not cleared.'));
          }
        }
      },
    });
  }

  function submitDecline() {
    if (!declining) return;
    const recordedNote = declineNote.trim();
    if (!recordedNote) {
      setError('Say why. The customer sees this reason in their notification.');
      return;
    }
    const owed = owedOnWithdrawal(declining);
    const statutoryOverride = owed !== null && owed > 0 ? declineOverride.trim() : '';
    if (owed !== null && owed > 0 && !statutoryOverride) {
      setError(
        'This 14-day withdrawal is owed a refund. Record why it is declined; the reason goes to the audit log.',
      );
      return;
    }
    const request = declining;
    confirm({
      title: 'Decline this refund request?',
      description:
        'The customer is told the request was declined, with your reason. No money moves. They can still write to support, and a statutory right the law gives them is not affected by this decision.',
      confirmLabel: 'Decline',
      onConfirm: async () => {
        setError(null);
        try {
          const { customerNotified } = await post<DecisionOutcome>(
            {
              action: 'decline',
              requestId: request.id,
              note: recordedNote,
              statutoryOverride: statutoryOverride || null,
            },
            request.id,
            'The request was not declined.',
          );
          setNotice(
            `The request was declined. ${customerNotified ? 'The customer was told why.' : NOT_NOTIFIED_NOTICE}`,
          );
          setDeclining(null);
          setDeclineNote('');
          setDeclineOverride('');
          await loadPending();
          if (account) await lookUp(account.userId);
        } catch (declineError) {
          if (!isStepUpCancelled(declineError)) {
            setError(toUserMessage(declineError, 'The request was not declined.'));
          }
        }
      },
    });
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <main id="main-content" className="mx-auto flex max-w-5xl flex-col gap-8 px-6 py-12">
        <header>
          <PageTitle>Refunds and disputes</PageTitle>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Refund a payment in full or in part through Stripe, and decide the refund requests
            customers filed. A charge taken by the App Store or Google Play is refunded there and
            recorded here. Every refund and decline is written to the security audit log. The plan
            and credits follow from the Stripe refund event, not from this page.
          </p>
        </header>

        {dialog}
        {stepUpDialog}

        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="text-sm text-foreground">
            {notice}
          </p>
        ) : null}

        <section className="flex flex-col gap-3" aria-labelledby="refund-queue-title">
          <h2 id="refund-queue-title" className="text-h5">
            Requests waiting for a decision
          </h2>
          <div className={CARD_CLASS}>
            {pendingError && !loadingPending ? (
              <div className="flex flex-col items-start gap-3">
                <p role="alert" className="text-sm text-danger">
                  {pendingError} Someone may be waiting for a refund
                  {pending.length > 0 ? ', and the requests below may be out of date' : ''}.
                </p>
                <button type="button" className={ACTION_CLASS} onClick={() => void loadPending()}>
                  Try again
                </button>
              </div>
            ) : null}
            {loadingPending ? (
              <div className="flex items-center gap-3">
                <Spinner size="sm" />
                <span className="text-sm text-muted-foreground">Loading the queue…</span>
              </div>
            ) : pending.length === 0 ? (
              pendingError ? null : (
                <p className="text-sm text-muted-foreground">No refund request is waiting.</p>
              )
            ) : (
              <ul className="divide-y divide-border">
                {pending.map((request) => (
                  <RequestRow
                    key={request.id}
                    request={request}
                    onRefund={openRefund}
                    onStoreRefund={submitStoreRefund}
                    onDecline={(next) => {
                      setDeclining(next);
                      setDeclineNote('');
                      setDeclineOverride('');
                    }}
                  />
                ))}
              </ul>
            )}
          </div>
        </section>

        {declining ? (
          <section className={CARD_CLASS} aria-labelledby="refund-decline-title">
            <h2 id="refund-decline-title" className="text-h5">
              Decline the request for {declining.chargeId}
            </h2>
            <label className="mt-3 flex flex-col gap-1 text-sm text-muted-foreground">
              Reason, sent to the customer
              <textarea
                value={declineNote}
                onChange={(event) => setDeclineNote(event.target.value)}
                maxLength={1000}
                rows={3}
                className={FIELD_CLASS}
              />
            </label>
            {(owedOnWithdrawal(declining) ?? 0) > 0 ? (
              <label className="mt-3 flex flex-col gap-1 text-sm text-muted-foreground">
                Why this 14-day withdrawal gets nothing, recorded on the audit entry
                <textarea
                  value={declineOverride}
                  onChange={(event) => setDeclineOverride(event.target.value)}
                  maxLength={1000}
                  rows={2}
                  className={FIELD_CLASS}
                />
              </label>
            ) : null}
            <div className="mt-3 flex gap-2">
              <button type="button" className={DESTRUCTIVE_CLASS} onClick={submitDecline}>
                Decline
              </button>
              <button type="button" className={ACTION_CLASS} onClick={() => setDeclining(null)}>
                Cancel
              </button>
            </div>
          </section>
        ) : null}

        <section className="flex flex-col gap-3" aria-labelledby="refund-lookup-title">
          <h2 id="refund-lookup-title" className="text-h5">
            Find an account
          </h2>
          <div className={CARD_CLASS}>
            <form
              className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end"
              onSubmit={(event) => {
                event.preventDefault();
                void lookUp();
              }}
            >
              <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                Email, account id, customer id, payment intent id or charge id
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className={FIELD_CLASS}
                />
              </label>
              <button type="submit" disabled={lookingUp} className={ACTION_CLASS}>
                {lookingUp ? 'Looking up…' : 'Look up'}
              </button>
            </form>

            {account ? (
              <div className="mt-4 space-y-4 border-t border-border pt-4">
                <dl className="grid gap-3 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-sm text-muted-foreground">Email</dt>
                    <dd className="mt-1 break-words">{account.email ?? 'none'}</dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">Account</dt>
                    <dd className="mt-1 break-words font-mono text-sm">{account.userId}</dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">Plan</dt>
                    <dd className="mt-1">
                      {account.planTier ?? 'none'}, {account.subscriptionStatus ?? 'no status'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">Stripe customer</dt>
                    <dd className="mt-1 break-words font-mono text-sm">
                      {account.stripeCustomerId ?? 'none'}
                    </dd>
                  </div>
                </dl>

                <div>
                  <h3 className="text-sm font-medium text-muted-foreground">Payments</h3>
                  {account.charges.length === 0 ? (
                    <p className="mt-2 text-sm text-muted-foreground">No completed payments.</p>
                  ) : (
                    <ul className="mt-2 divide-y divide-border">
                      {account.charges.map((charge) => (
                        <li
                          key={charge.id}
                          className="flex flex-col gap-2 py-2 text-sm md:flex-row md:items-center md:justify-between"
                        >
                          <span>
                            {formatPaymentAmount(charge.amountCents, charge.currency)}{' '}
                            {charge.kind === 'plan' ? 'plan payment' : 'credit top-up'} on{' '}
                            {formatDateTime(charge.createdAt)}
                            {charge.refundedCents > 0
                              ? `, ${formatPaymentAmount(charge.refundedCents, charge.currency)} refunded`
                              : ''}
                            {charge.disputed ? ', disputed' : ''}
                            {charge.withdrawalEligible
                              ? charge.statutoryOwedCents !== null
                                ? `, 14-day withdrawal owed ${formatPaymentAmount(charge.statutoryOwedCents, charge.currency)}${charge.statutoryOwedProrated ? ', prorated by use' : ', in full: no consent to immediate access'}${charge.withdrawalRefundCents === null ? ', decided by a person' : ''}`
                                : ', inside the 14-day withdrawal window'
                              : ''}
                            <span className="ms-2 font-mono text-sm text-muted-foreground">
                              {charge.id}
                            </span>
                          </span>
                          <button
                            type="button"
                            className={ACTION_CLASS}
                            disabled={charge.refundableCents <= 0 || charge.disputed}
                            onClick={() => openRefund(chargeTarget(charge))}
                          >
                            Refund
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {account.creditHoldChargeIds.length > 0 ? (
                  <div>
                    <h3 className="text-sm font-medium text-muted-foreground">Credits on hold</h3>
                    <p className="mt-2 text-sm text-muted-foreground">
                      Bought credits pay for nothing while one of these is open: a purchase the card
                      network warned about, a dispute, or a purchase past a new buyer&apos;s limit.
                    </p>
                    <label className="mt-3 flex flex-col gap-1 text-sm">
                      How you checked it, for the audit log
                      <input
                        type="text"
                        value={holdReason}
                        maxLength={1000}
                        onChange={(event) => setHoldReason(event.target.value)}
                        className={FIELD_CLASS}
                      />
                    </label>
                    <ul className="mt-2 divide-y divide-border">
                      {account.creditHoldChargeIds.map((chargeId) => (
                        <li
                          key={chargeId}
                          className="flex flex-col gap-2 py-2 text-sm md:flex-row md:items-center md:justify-between"
                        >
                          <span className="break-all font-mono text-sm">{chargeId}</span>
                          <button
                            type="button"
                            className={ACTION_CLASS}
                            onClick={() => releaseCreditHold(account.userId, chargeId)}
                          >
                            Clear hold
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {account.disputes.length > 0 ? (
                  <div>
                    <h3 className="text-sm font-medium text-muted-foreground">Disputes</h3>
                    <ul className="mt-2 divide-y divide-border">
                      {account.disputes.map((dispute) => (
                        <li key={dispute.id} className="py-2 text-sm">
                          {formatPaymentAmount(dispute.amountCents, dispute.currency)},{' '}
                          {dispute.outcome} ({dispute.stripeStatus}), opened{' '}
                          {formatDateTime(dispute.openedAt)}
                          {dispute.restoredAt
                            ? `, restored ${formatDateTime(dispute.restoredAt)}`
                            : ''}
                          <span className="ms-2 font-mono text-sm text-muted-foreground">
                            {dispute.id}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {account.requests.length > 0 ? (
                  <div>
                    <h3 className="text-sm font-medium text-muted-foreground">Refund requests</h3>
                    <ul className="mt-2 divide-y divide-border">
                      {account.requests.map((request) => (
                        <li key={request.id} className="py-2 text-sm">
                          {request.chargeId}, {REFUND_REQUEST_REASON_LABELS[request.reason]},{' '}
                          {request.status}
                          {request.refundAmountCents !== null
                            ? `, ${formatPaymentAmount(request.refundAmountCents, request.chargeCurrency)}`
                            : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>

        {target ? (
          <section className={CARD_CLASS} aria-labelledby="refund-form-title">
            <h2 id="refund-form-title" className="text-h5">
              Refund {target.charge.id}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Up to {formatPaymentAmount(target.charge.refundableCents, target.charge.currency)} can
              still be refunded.
              {target.statutoryCents !== null
                ? ` An EU, EEA or UK customer withdrawing within 14 days is owed ${formatPaymentAmount(target.statutoryCents, target.charge.currency)}: prorated by the credits used when they asked for immediate access at purchase, the whole payment otherwise.`
                : target.owedCents !== null
                  ? ' This is a 14-day withdrawal the records could not price, so the whole payment is owed unless you record why less is.'
                  : ''}
              {target.repayment
                ? ` Refund it by ${formatDateTime(target.repayment.dueAt)} (${describeRepaymentClock(target.repayment)}).`
                : ''}
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                Amount ({target.charge.currency.toUpperCase()})
                <input
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  inputMode="decimal"
                  className={FIELD_CLASS}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                Reason Stripe records
                <select
                  value={stripeReason}
                  onChange={(event) =>
                    setStripeReason(event.target.value as OperatorRefundStripeReason)
                  }
                  className={FIELD_CLASS}
                >
                  {OPERATOR_REFUND_STRIPE_REASONS.map((reason) => (
                    <option key={reason} value={reason}>
                      {STRIPE_REASON_LABEL[reason]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm text-muted-foreground sm:col-span-2">
                Reason, recorded on the audit entry
                <input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  maxLength={1000}
                  className={FIELD_CLASS}
                />
              </label>
              {target.owedCents !== null ? (
                <label className="flex flex-col gap-1 text-sm text-muted-foreground sm:col-span-2">
                  Why you refund less than is owed, if you do, recorded on the audit entry
                  <input
                    value={overrideReason}
                    onChange={(event) => setOverrideReason(event.target.value)}
                    maxLength={1000}
                    className={FIELD_CLASS}
                  />
                </label>
              ) : null}
              {target.charge.kind === 'plan' ? (
                <label className="flex items-center gap-2 text-sm sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={endPlan}
                    onChange={(event) => setEndPlan(event.target.checked)}
                  />
                  Cancel the subscription now, so it is not billed again
                </label>
              ) : null}
            </div>
            <div className="mt-4 flex gap-2">
              <button type="button" className={DESTRUCTIVE_CLASS} onClick={submitRefund}>
                Refund
              </button>
              <button type="button" className={ACTION_CLASS} onClick={() => setTarget(null)}>
                Cancel
              </button>
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );
}

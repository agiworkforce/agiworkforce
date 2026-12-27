'use client';

import { useId, useState } from 'react';
import { toUserMessage } from '@/lib/user-error-message';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import {
  SUPPORT_DESK_REFUND_REVIEWS_PATH,
  type SupportRefundReviewDecisionResponse as RefundReviewDecisionResponse,
  type SupportRefundReviewEntry as RefundReviewEntry,
  type SupportRefundReviewListResponse as RefundReviewListResponse,
} from '@agiworkforce/cloud-contracts/support';

import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { sendWithStepUp } from '@/features/admin/components/staff-admin-request';
import { refundDecisionStepUpTarget } from '@/lib/support/tickets/step-up-targets';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import {
  REFUND_ASSESSMENT_LABELS,
  REFUND_REQUEST_STATUS_LABELS,
  paymentFractionDigits,
  providerRefundFailureLabel,
  providerRefundStatusLabel,
} from '@/lib/billing/refund-requests';
import { apiErrorMessage } from '@/shared/utils/api-error';

import { newClientId } from '../lib/desk-api';
import { formatDateTime, formatMoney } from '../lib/desk-format';
import { PageTitle } from '@shared/components/PaneTitle';

const POLL_MS = 30_000;
const FIELD =
  'min-h-9 w-full rounded-lg border border-border bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const BUTTON =
  'inline-flex min-h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm hover:bg-muted disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

async function fetchReviews(): Promise<RefundReviewListResponse> {
  const response = await fetch(SUPPORT_DESK_REFUND_REVIEWS_PATH, { cache: 'no-store' });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(apiErrorMessage(body, 'The refund reviews could not be loaded.'));
  return body as RefundReviewListResponse;
}

function toMinorUnits(value: string, currency: string): number | null {
  const amount = Number(value);
  if (!value.trim() || !Number.isFinite(amount) || amount <= 0) return null;
  return Math.round(amount * 10 ** paymentFractionDigits(currency));
}

/**
 * Refunds a support case is waiting on. Finance (within its limits) and the CEO decide;
 * Support sees the same requests read-only in the case. Each decision names the amount
 * and the consequence before it runs, asks for a fresh step-up, and is sent with one
 * key per open form, so a second click is the same decision.
 */
export default function RefundReviewDesk({ canDecide }: { canDecide: boolean }) {
  const reviews = useQuery({
    queryKey: ['support-desk', 'refund-reviews'],
    queryFn: fetchReviews,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
  });

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 py-8">
      <div>
        <PageTitle>Refund review</PageTitle>
        <p className="mt-1 text-sm text-muted-foreground">
          Refund requests support cases are waiting on. The customer sees the outcome in their
          conversation.
          {canDecide ? '' : ' You can read these; Finance or the CEO decides them.'}
        </p>
      </div>
      {reviews.isPending ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner size="sm" /> Loading refund reviews
        </div>
      ) : reviews.isError ? (
        <div role="alert" className="flex items-center gap-3 text-sm">
          {toUserMessage(reviews.error, 'The refund reviews could not be loaded.')}
          <button type="button" className={BUTTON} onClick={() => void reviews.refetch()}>
            Try again
          </button>
        </div>
      ) : reviews.data.reviews.length === 0 ? (
        <p className="text-sm text-muted-foreground">No case is waiting on a refund decision.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {reviews.data.reviews.map((entry) => (
            <li key={entry.case.ticketId}>
              <ReviewCard entry={entry} canDecide={canDecide} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ReviewCard({ entry, canDecide }: { entry: RefundReviewEntry; canDecide: boolean }) {
  const review = entry.review;
  const client = useQueryClient();
  const { confirm, dialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();
  const ids = useId();
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [override, setOverride] = useState('');
  const [endPlan, setEndPlan] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(newClientId);

  if (!review) {
    return (
      <article className="rounded-xl border border-border p-4 text-sm">
        <p className="font-medium">
          <span className="font-mono text-xs">{entry.case.reference}</span> {entry.case.title}
        </p>
        <p className="mt-1 text-muted-foreground">
          This case was opened for a refund review but has no refund request on it. Support asks the
          customer which payment they mean.
        </p>
      </article>
    );
  }

  const currency = review.chargeCurrency;
  const typed = toMinorUnits(amount, currency);
  const amountCents = amount.trim() ? typed : null;
  const shownAmount = amountCents ?? review.assessedRefundCents;
  const floor = review.statutory?.floorCents ?? null;
  const belowFloor = floor !== null && shownAmount !== null && shownAmount < floor;
  const undecided = review.status === 'pending';

  const decide = (decision: 'approve' | 'decline') => {
    if (!note.trim()) {
      setMessage({
        tone: 'error',
        text: 'Write the note the customer will read with the decision.',
      });
      return;
    }
    if (decision === 'approve' && amount.trim() && typed === null) {
      setMessage({ tone: 'error', text: 'Enter the amount as a number, or leave it empty.' });
      return;
    }
    const needsOverride = floor !== null && (decision === 'decline' || belowFloor);
    if (needsOverride && !override.trim()) {
      setMessage({
        tone: 'error',
        text: `This is a statutory withdrawal: refunding less than ${formatMoney(floor, currency)}, or declining, needs a reason.`,
      });
      return;
    }
    const amountText =
      shownAmount === null ? 'the whole refundable balance' : formatMoney(shownAmount, currency);
    confirm({
      title: decision === 'approve' ? `Refund ${amountText}?` : 'Decline this refund?',
      description:
        decision === 'approve'
          ? `${review.store ? `This records the refund ${review.store} made; nothing is sent to Stripe.` : `${amountText} goes back to the customer's payment method. A refund cannot be undone.`}${review.chargeKind === 'plan' && endPlan ? ' Their plan ends at once.' : review.chargeKind === 'plan' ? " Their plan and this period's usage allowance keep running to the end of the period." : ''} The customer sees the outcome and your note in their conversation.`
          : 'The customer sees that the refund was declined, with your note, in their conversation. They can reply to ask again.',
      confirmLabel: decision === 'approve' ? 'Refund' : 'Decline',
      destructive: decision === 'approve',
      onConfirm: async () => {
        setBusy(true);
        setMessage(null);
        try {
          const result = await sendWithStepUp<RefundReviewDecisionResponse>(
            withStepUp,
            `${SUPPORT_DESK_REFUND_REVIEWS_PATH}/${encodeURIComponent(entry.case.ticketId)}/decision`,
            'POST',
            {
              requestId: review.requestId,
              decision,
              amountCents: decision === 'approve' ? amountCents : null,
              note: note.trim(),
              statutoryOverride: needsOverride ? override.trim() : null,
              endPlan: decision === 'approve' && review.chargeKind === 'plan' && endPlan,
              idempotencyKey,
            },
            refundDecisionStepUpTarget({
              requestId: review.requestId,
              decision,
              amountCents: decision === 'approve' ? amountCents : null,
            }),
            'The decision was not recorded.',
          );
          setMessage({
            tone: 'ok',
            text:
              result.outcome === 'refunded'
                ? 'Refunded. The payment provider confirmed it.'
                : result.outcome === 'processing'
                  ? 'Refund sent. The payment provider has not confirmed it yet; the case shows when it does.'
                  : 'Declined.',
          });
          setIdempotencyKey(newClientId());
          void client.invalidateQueries({ queryKey: ['support-desk'] });
        } catch (error) {
          if (isStepUpCancelled(error)) {
            setMessage({
              tone: 'error',
              text: 'Nothing was decided: the identity check was closed.',
            });
          } else {
            setMessage({
              tone: 'error',
              text: toUserMessage(error, 'The decision was not recorded.'),
            });
          }
        } finally {
          setBusy(false);
        }
      },
    });
  };

  return (
    <article className="flex flex-col gap-3 rounded-xl border border-border p-4 text-sm">
      {dialog}
      {stepUpDialog}
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium">
          <span className="font-mono text-xs">{entry.case.reference}</span> {entry.case.title}
        </p>
        <span className={undecided ? 'text-warning-text' : 'text-muted-foreground'}>
          {REFUND_REQUEST_STATUS_LABELS[review.status]}
        </span>
      </header>
      {entry.issue ? <p className="text-muted-foreground">{entry.issue}</p> : null}
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-muted-foreground">Charge</dt>
        <dd>
          {formatMoney(review.chargeAmountCents, currency)}{' '}
          {review.chargeKind === 'plan' ? 'plan' : 'top-up'},{' '}
          {formatDateTime(review.chargeCreatedAt)}
          {review.store ? ` (billed by ${review.store})` : ''}
        </dd>
        <dt className="text-muted-foreground">Reason</dt>
        <dd>
          {review.reasonLabel}
          {review.details ? `: ${review.details}` : ''}
        </dd>
        <dt className="text-muted-foreground">Assessment</dt>
        <dd>
          <span title={review.assessment}>{REFUND_ASSESSMENT_LABELS[review.assessment]}</span>
          {review.assessedRefundCents !== null
            ? `, ${formatMoney(review.assessedRefundCents, currency)}`
            : ''}
        </dd>
        {review.statutory ? (
          <>
            <dt className="text-muted-foreground">Withdrawal</dt>
            <dd className={review.statutory.overdue ? 'text-destructive-text' : ''}>
              At least {formatMoney(review.statutory.floorCents, currency)} by{' '}
              {formatDateTime(review.statutory.dueAt)}
              {review.statutory.overdue
                ? ' (overdue)'
                : ` (${review.statutory.daysRemaining} days left)`}
            </dd>
          </>
        ) : null}
        {review.provider.refundStatus ? (
          <>
            <dt className="text-muted-foreground">Provider</dt>
            <dd>
              <span title={review.provider.refundStatus}>
                {providerRefundStatusLabel(review.provider.refundStatus)}
              </span>
              {review.provider.failureReason ? (
                <span title={review.provider.failureReason}>
                  : {providerRefundFailureLabel(review.provider.failureReason)}
                </span>
              ) : null}
            </dd>
          </>
        ) : null}
        {review.decidedAt ? (
          <>
            <dt className="text-muted-foreground">Decided</dt>
            <dd>
              {formatDateTime(review.decidedAt)}
              {review.refundAmountCents !== null
                ? `, ${formatMoney(review.refundAmountCents, currency)}`
                : ''}
              {review.decisionNote ? `: ${review.decisionNote}` : ''}
            </dd>
          </>
        ) : null}
      </dl>

      {canDecide && undecided ? (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">
              Amount ({currency.toUpperCase()}); empty refunds{' '}
              {review.assessedRefundCents !== null
                ? formatMoney(review.assessedRefundCents, currency)
                : 'the whole refundable balance'}
            </span>
            <input
              id={`${ids}-amount`}
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className={FIELD}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Note to the customer</span>
            <textarea
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className={FIELD}
            />
          </label>
          {review.chargeKind === 'plan' && !review.store ? (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={endPlan}
                onChange={(event) => setEndPlan(event.target.checked)}
              />
              Also end the plan this payment covers, at once
            </label>
          ) : null}
          {floor !== null ? (
            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">
                Reason for paying less than the statutory amount, or declining
              </span>
              <input
                value={override}
                onChange={(event) => setOverride(event.target.value)}
                className={FIELD}
              />
            </label>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={BUTTON}
              disabled={busy}
              onClick={() => decide('approve')}
            >
              {busy ? <Spinner size="sm" /> : null}
              {review.store ? 'Record store refund' : 'Refund'}
            </button>
            <button
              type="button"
              className={BUTTON}
              disabled={busy}
              onClick={() => decide('decline')}
            >
              Decline
            </button>
          </div>
        </div>
      ) : null}
      {message ? (
        <p
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={message.tone === 'error' ? 'text-destructive-text' : 'text-success-text'}
        >
          {message.text}
        </p>
      ) : null}
    </article>
  );
}

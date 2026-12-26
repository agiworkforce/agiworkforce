import 'server-only';

import Stripe from 'stripe';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { logger } from '@/lib/logger';
import { clearReportedCheckout } from '@/lib/services/credit-purchase-service';
import {
  endPlanCreditPeriod,
  holdUsageCredits,
  lockCreditAccount,
} from '@/lib/services/prepaid-credit-service';
import { recordNotification } from '@/lib/services/notification-service';
import { logSecurityEvent, recordAuditEvent } from '@/lib/security-audit';
import {
  handleCreditTopUp,
  upsertSubscriptionFromSession,
  updateSubscriptionFromStripeSubscription,
} from './db';
import { toStoredSubscriptionStatus } from './subscription-status';
import { readPreDebitWindow, readUnrecoverableMandateCode } from './india-mandate';
import { AUTO_RELOAD_EVENT_TYPES, handleAutoReloadEvent } from './auto-reload-events';
import { handleDisputeCreated, handleDisputeOutcome, hasOpenDisputeHold } from './dispute-events';
import { handleReferralChargeReversal, handleReferralInvoicePaid } from './referral-events';
import { handleChargeRefunded, handleRefundStateChanged } from './refund-events';
import { recordWithdrawalConsent } from './withdrawal-consent-events';
import { stripeIdOf } from './stripe-ref';
import { releaseOrganizationSeatsOfEndedSubscription } from './seats';
import {
  endEnterpriseContractIfPresent,
  recordEnterpriseInvoiceEvent,
  syncEnterpriseContractFromSubscription,
} from '@/lib/services/enterprise-billing-service';

function getInvoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  return (
    stripeIdOf(invoice.parent?.subscription_details?.subscription) ??
    (invoice as unknown as { subscription?: string | null }).subscription ??
    null
  );
}

async function notifyInvoicePaymentFailed(
  db: DatabaseAdapter,
  invoice: Stripe.Invoice,
  stripeSubId: string | null,
  stripeCustomerId: string | null,
): Promise<void> {
  if (!invoice.id || (!stripeSubId && !stripeCustomerId)) return;
  let owner: { user_id: string | null } | undefined;
  try {
    [owner] = await db.query<{ user_id: string | null }>(
      `select user_id from subscriptions
        where ($1::text is not null and stripe_subscription_id = $1)
           or ($2::text is not null and stripe_customer_id = $2)
        limit 1`,
      [stripeSubId, stripeCustomerId],
    );
  } catch (error) {
    logger.warn({ error, invoiceId: invoice.id }, 'Payment failure notice owner lookup failed');
    return;
  }
  if (!owner?.user_id) return;
  await recordNotification(db, {
    userId: owner.user_id,
    category: 'billing',
    severity: 'error',
    title: 'Your payment did not go through',
    message:
      'The card on file was declined for your latest invoice. Update your payment method to keep your plan.',
    target: { kind: 'settings', id: 'billing' },
    dedupeKey: `invoice-payment-failed:${invoice.id}:${invoice.attempt_count ?? 0}`,
  });
}

/** Events that change what a customer holds: a plan, credits, or the money behind them. */
export const MONEY_EVENT_TYPES: ReadonlySet<string> = new Set([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
  'customer.subscription.created',
  'customer.subscription.pending_update_applied',
  'customer.subscription.updated',
  'invoice.paid',
  'invoice.payment_succeeded',
  'customer.subscription.deleted',
  'invoice.payment_failed',
  'payment_intent.payment_failed',
  'charge.refunded',
  'refund.created',
  'refund.updated',
  'refund.failed',
  'charge.refund.updated',
  'charge.dispute.created',
  'charge.dispute.updated',
  'charge.dispute.closed',
  'charge.dispute.funds_reinstated',
  'radar.early_fraud_warning.created',
  ...AUTO_RELOAD_EVENT_TYPES,
]);

/** Every event type `dispatchStripeEvent` acts on. */
export const HANDLED_EVENT_TYPES: ReadonlySet<string> = new Set([
  ...MONEY_EVENT_TYPES,
  'invoice.created',
  'invoice.finalized',
  'invoice.updated',
  'invoice.marked_uncollectible',
  'invoice.voided',
  'invoice.overdue',
  'checkout.session.expired',
  'payment_intent.processing',
]);

export async function dispatchStripeEvent(
  db: DatabaseAdapter,
  stripe: Stripe,
  event: Stripe.Event,
): Promise<void> {
  if (await handleAutoReloadEvent(db, event)) return;
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;
      await recordWithdrawalConsent(stripe, session, event.created);
      if (session.metadata?.['type'] === 'credit_topup') {
        logger.info({ sessionId: session.id }, 'Processing credit top-up checkout');
        if (session.payment_status === 'unpaid') {
          logger.info(
            { sessionId: session.id },
            'Credit top-up awaits asynchronous payment confirmation',
          );
        } else {
          await handleCreditTopUp(db, stripe, session);
        }
      } else if (session.payment_status === 'unpaid') {
        // An asynchronous method (SEPA, bank debit, a card needing action)
        // completes the checkout before it completes the payment. Provisioning
        // here would allocate a period of credits the user could spend before
        // async_payment_failed ever arrives. checkout.session.async_payment_succeeded
        // provisions instead, exactly as the top-up path above already does.
        logger.info(
          { sessionId: session.id },
          'Subscription entitlement awaits asynchronous payment confirmation',
        );
      } else {
        await upsertSubscriptionFromSession(db, stripe, session);
      }
      break;
    }
    case 'checkout.session.async_payment_succeeded': {
      const session = event.data.object as Stripe.Checkout.Session;
      logger.info({ sessionId: session.id }, 'Async payment succeeded');
      if (session.metadata?.['type'] === 'credit_topup') {
        await handleCreditTopUp(db, stripe, session);
      } else {
        await upsertSubscriptionFromSession(db, stripe, session);
      }
      break;
    }
    case 'checkout.session.async_payment_failed': {
      const session = event.data.object as Stripe.Checkout.Session;
      const stripeSubId = session.subscription as string | null;
      const stripeCustomerId = session.customer as string | null;
      logger.warn({ sessionId: session.id }, 'Async payment failed');

      if (session.metadata?.['type'] === 'credit_topup') {
        await clearReportedCheckout(db, session);
        break;
      }

      // The same ordering the subscription writers keep: a snapshot already
      // applied for this second or later is newer than this failure notice, and
      // an ended subscription is never brought back as past due.
      const stampedAt = event.created;
      if (stripeSubId) {
        await db.execute(
          `update subscriptions
              set status = 'past_due',
                  last_stripe_event_at = to_timestamp($2::double precision)
            where stripe_subscription_id = $1
              and status <> 'canceled'
              and (last_stripe_event_at is null or last_stripe_event_at < to_timestamp($2::double precision))`,
          [stripeSubId, stampedAt],
        );
      } else if (stripeCustomerId) {
        await db.execute(
          `update subscriptions
              set status = 'past_due',
                  last_stripe_event_at = to_timestamp($2::double precision)
            where stripe_customer_id = $1
              and status <> 'canceled'
              and (last_stripe_event_at is null or last_stripe_event_at < to_timestamp($2::double precision))`,
          [stripeCustomerId, stampedAt],
        );
      }
      break;
    }
    // An abandoned checkout stops counting against what the account may buy,
    // by checkout and by auto reload.
    case 'checkout.session.expired': {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.metadata?.['type'] === 'credit_topup') await clearReportedCheckout(db, session);
      break;
    }
    case 'customer.subscription.created':
    case 'customer.subscription.pending_update_applied':
    case 'customer.subscription.updated': {
      const subscription = event.data.object as Stripe.Subscription;
      await updateSubscriptionFromStripeSubscription(db, stripe, subscription, {
        eventSequence: event.created,
      });
      await syncEnterpriseContractFromSubscription(db, stripe, subscription, {
        eventCreatedAt: event.created,
      });
      break;
    }
    case 'invoice.paid':
    case 'invoice.payment_succeeded': {
      const invoice = event.data.object as Stripe.Invoice;
      const stripeSubId = getInvoiceSubscriptionId(invoice);

      logger.info({ invoiceId: invoice.id }, 'Payment succeeded for invoice');
      if (stripeSubId) {
        const subscription = await stripe.subscriptions.retrieve(stripeSubId);
        await updateSubscriptionFromStripeSubscription(db, stripe, subscription, {
          eventSequence: event.created,
        });
        await syncEnterpriseContractFromSubscription(db, stripe, subscription, {
          eventCreatedAt: event.created,
        });
      }
      await recordEnterpriseInvoiceEvent(db, invoice, { eventCreatedAt: event.created });
      await handleReferralInvoicePaid(db, stripe, invoice);
      break;
    }
    case 'invoice.created':
    case 'invoice.finalized':
    case 'invoice.updated':
    case 'invoice.marked_uncollectible':
    case 'invoice.voided':
    case 'invoice.overdue': {
      const invoice = event.data.object as Stripe.Invoice;
      await recordEnterpriseInvoiceEvent(db, invoice, { eventCreatedAt: event.created });
      break;
    }
    case 'customer.subscription.deleted': {
      const subscription = event.data.object as Stripe.Subscription;
      const stripeSubId = subscription.id;
      logger.info({ stripeSubId }, 'Subscription deleted');

      // The event's own time, never this server's: a redelivery must write the same row.
      const canceledSeconds = subscription.canceled_at ?? event.created;
      const canceledAt = (
        Number.isFinite(canceledSeconds) ? new Date(canceledSeconds * 1000) : new Date()
      ).toISOString();

      const [ownerRow] = await db.query<{
        id: string;
        user_id: string | null;
        plan_tier: string | null;
      }>(
        'select id, user_id, plan_tier from subscriptions where stripe_subscription_id = $1 limit 1',
        [stripeSubId],
      );
      if (ownerRow?.user_id) await lockCreditAccount(db, ownerRow.user_id);

      await db.execute(
        "update subscriptions set status = 'canceled', plan_tier = 'free', canceled_at = $1 where stripe_subscription_id = $2",
        [canceledAt, stripeSubId],
      );
      if (ownerRow?.user_id) await endPlanCreditPeriod(db, ownerRow.user_id, ownerRow.id);

      await releaseOrganizationSeatsOfEndedSubscription(db, stripeSubId);

      await endEnterpriseContractIfPresent(db, stripeSubId, canceledAt, event.created);

      await recordAuditEvent({
        userId: ownerRow?.user_id ?? null,
        eventType: 'plan_changed',
        endpoint: '/api/stripe-webhook',
        surface: 'stripe_webhook',
        detail: {
          resourceType: 'subscription',
          previousPlanTier: ownerRow?.plan_tier ?? 'unknown',
          planTier: 'free',
          source: 'stripe_webhook',
          status: 'canceled',
        },
      });
      break;
    }
    case 'invoice.payment_failed': {
      const invoice = event.data.object as Stripe.Invoice;
      const stripeCustomerId = invoice.customer as string | null;
      const stripeSubId = getInvoiceSubscriptionId(invoice);
      logger.warn({ invoiceId: invoice.id, stripeSubId }, 'Payment failed for invoice');

      if (await hasOpenDisputeHold(db, stripeCustomerId)) {
        logger.warn(
          { invoiceId: invoice.id, stripeSubId },
          'Payment failure left the disputed plan on hold; the dispute decides its status',
        );
      } else if (stripeSubId) {
        const stripeSubscription = await stripe.subscriptions.retrieve(stripeSubId);
        const actualStatus = toStoredSubscriptionStatus(stripeSubscription.status);

        logger.info(
          { stripeSubId, actualStatus },
          'Retrieved actual subscription status from Stripe after payment failure',
        );

        await db.execute('update subscriptions set status = $1 where stripe_subscription_id = $2', [
          actualStatus,
          stripeSubId,
        ]);
      }
      await recordEnterpriseInvoiceEvent(db, invoice, { eventCreatedAt: event.created });
      // A replayed failure carries the invoice as it is now, and a paid one needs no card.
      if (invoice.status !== 'paid') {
        await notifyInvoicePaymentFailed(db, invoice, stripeSubId, stripeCustomerId);
      }
      break;
    }
    case 'payment_intent.processing': {
      const paymentIntent = event.data.object as Stripe.PaymentIntent;
      const preDebitWindow = readPreDebitWindow(paymentIntent);
      if (!preDebitWindow) break;

      logger.info(
        {
          paymentIntentId: paymentIntent.id,
          customerId: stripeIdOf(paymentIntent.customer),
          approvalRequested: preDebitWindow.approvalRequested,
          completesAt: preDebitWindow.completesAt,
        },
        'India e-mandate pre-debit notification sent; the charge settles after the notification window and cannot be canceled, so entitlement stays untouched until it resolves',
      );
      break;
    }
    case 'payment_intent.payment_failed': {
      const paymentIntent = event.data.object as Stripe.PaymentIntent;
      const mandateCode = readUnrecoverableMandateCode(paymentIntent.last_payment_error);
      if (!mandateCode) break;

      const stripeCustomerId = stripeIdOf(paymentIntent.customer);
      logger.error(
        { paymentIntentId: paymentIntent.id, stripeCustomerId, mandateCode },
        'India e-mandate is no longer chargeable; Stripe retries cannot succeed until the customer authorizes a new mandate through a fresh subscription',
      );
      if (!stripeCustomerId) break;

      const [profile] = await db.query<{ id: string }>(
        'select id from profiles where stripe_customer_id = $1 limit 1',
        [stripeCustomerId],
      );
      if (!profile?.id) break;

      await recordAuditEvent({
        userId: profile.id,
        eventType: 'plan_changed',
        severity: 'warning',
        endpoint: '/api/stripe-webhook',
        surface: 'stripe_webhook',
        detail: {
          resourceType: 'subscription',
          resourceId: paymentIntent.id,
          source: 'stripe_webhook',
          reason: `india_mandate_unrecoverable:${mandateCode}`,
        },
      });
      break;
    }
    case 'charge.refunded': {
      const charge = event.data.object as Stripe.Charge;
      await handleReferralChargeReversal(db, stripe, charge, 'refund');
      await handleChargeRefunded(db, stripe, charge);
      break;
    }
    case 'refund.created':
    case 'refund.updated':
    case 'refund.failed':
    case 'charge.refund.updated': {
      await handleRefundStateChanged(db, event.data.object as Stripe.Refund);
      break;
    }
    case 'charge.dispute.created': {
      const dispute = event.data.object as Stripe.Dispute;
      const charge = await stripe.charges.retrieve(
        typeof dispute.charge === 'string' ? dispute.charge : dispute.charge.id,
      );
      await handleReferralChargeReversal(db, stripe, charge, 'dispute');
      await handleDisputeCreated(db, stripe, dispute, charge);
      break;
    }
    case 'charge.dispute.updated':
    case 'charge.dispute.closed':
    case 'charge.dispute.funds_reinstated':
      await handleDisputeOutcome(db, stripe, event.data.object as Stripe.Dispute, event.created);
      break;
    // A warning is Stripe's issuer-sourced signal that a dispute is likely, not
    // proof of fraud. It is recorded against the owning account with a stable
    // reason code, and when the charge bought credits, bought credits stop
    // paying until the purchase is refunded, a dispute on it is won, or a
    // person clears it (D-2026-12-24-06). The plan is left untouched:
    // `charge.dispute.created` above is what acts on it.
    case 'radar.early_fraud_warning.created': {
      const warning = event.data.object as Stripe.Radar.EarlyFraudWarning;
      const chargeId = typeof warning.charge === 'string' ? warning.charge : warning.charge.id;

      const charge = await stripe.charges.retrieve(chargeId);
      const stripeCustomerId = stripeIdOf(charge.customer);

      const profiles = stripeCustomerId
        ? await db.query<{ id: string; email: string | null }>(
            'select id, email from profiles where stripe_customer_id = $1 limit 1',
            [stripeCustomerId],
          )
        : [];
      const boughtCredits = charge.metadata?.['type'] === 'credit_topup';
      const userId = profiles[0]?.id ?? (boughtCredits ? charge.metadata['user_id'] : undefined);

      const holdsCredits = !!userId && boughtCredits && !charge.refunded;
      if (holdsCredits) await holdUsageCredits(db, userId, chargeId);

      logger.warn(
        { warningId: warning.id, chargeId, fraudType: warning.fraud_type, userId, holdsCredits },
        'Stripe early fraud warning received',
      );

      await logSecurityEvent({
        ...(userId ? { userId } : {}),
        eventType: 'suspicious_activity',
        severity: 'high',
        endpoint: '/api/stripe-webhook',
        details: {
          reason: 'stripe_early_fraud_warning',
          warningId: warning.id,
          chargeId,
          fraudType: warning.fraud_type,
          actionable: warning.actionable,
          appealPath: '/support',
        },
      });
      break;
    }
    default:
      logger.warn({ eventType: event.type }, 'Unhandled Stripe event type');
  }
}

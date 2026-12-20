import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { z } from 'zod';

import {
  formatPaymentAmount,
  refundingStoreOf,
  type RefundRequestView,
} from '@/lib/billing/refund-requests';
import { readBillingOwnerRow, resolveBillingCustomerId } from '@/lib/server/billing-owner-row';
import type { NormalizedCharge } from '@/lib/server/payments/domain';
import {
  isStripeConfigured,
  listStripeCustomerCharges,
  listStripeCustomerPayments,
  readStripeBillingInstrument,
} from '@/lib/server/payments/stripe-provider';
import { isStripeResourceMissing, isStripeSubscriptionId } from '@/lib/server/stripe-resource-ids';
import { listRefundRequests } from '@/lib/services/billing-refund-service';
import {
  storeRefundRouteOf,
  storeSourceOfPlatform,
} from '@/lib/support/account/store-refund-routes';
import { chargeRefOf, customerSafeDeclineCode } from '../redaction';
import {
  SUPPORT_TOOL_MAX_ROWS,
  type SupportToolContext,
  type SupportToolDefinition,
  type SupportToolOutcome,
  type SupportToolRow,
} from '../types';
import { requireAccount } from './subject-account';

const NoInputSchema = z.object({}).strict();
type NoInput = z.infer<typeof NoInputSchema>;

/** How many recent payments the transaction tools read from the provider. */
export const SUPPORT_CHARGE_LOOKBACK = 24;

export interface SubjectBilling {
  userId: string;
  customerId: string | null;
  stripeSubscriptionId: string | null;
  status: string | null;
}

/**
 * The payment customer of the conversation's own account, resolved the way the
 * refund routes resolve it: the account's subscription row, then its profile.
 * A seat member resolves to their own customer, never the organization payer's.
 */
export async function readSubjectBilling(
  db: DatabaseAdapter,
  userId: string,
): Promise<SubjectBilling> {
  const row = await readBillingOwnerRow(db, userId);
  const customerId = await resolveBillingCustomerId(db, userId, row);
  return {
    userId,
    customerId,
    stripeSubscriptionId: isStripeSubscriptionId(row?.stripe_subscription_id)
      ? row.stripe_subscription_id
      : null,
    status: row?.status ?? null,
  };
}

/** The account's settled and failed Stripe charges, newest first; empty when none or unconfigured. */
export async function listSubjectCharges(billing: SubjectBilling): Promise<NormalizedCharge[]> {
  if (!billing.customerId || !isStripeConfigured()) return [];
  let charges: NormalizedCharge[];
  try {
    charges = await listStripeCustomerCharges(billing.customerId, SUPPORT_CHARGE_LOOKBACK);
  } catch (error) {
    // A customer deleted at Stripe has no payments this account can be shown.
    if (isStripeResourceMissing(error)) return [];
    throw error;
  }
  return charges
    .filter((charge) => charge.customerReference === billing.customerId)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

function dayOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function chargeStatusOf(charge: NormalizedCharge): string {
  if (charge.disputed) return 'disputed';
  if (!charge.settled) return 'failed';
  if (charge.refundedMinorUnits >= charge.amount.minorUnits) return 'refunded';
  if (charge.refundedMinorUnits > 0) return 'partially_refunded';
  return 'paid';
}

function requestStateOf(request: RefundRequestView | undefined): string | null {
  return request ? `${request.status}` : null;
}

interface StoreTransactionRow {
  id: string;
  platform: string;
  product_kind: 'subscription' | 'top_up';
  plan_tier: string | null;
  intended_amount_cents: number | string;
  refunded_amount_cents: number | string;
  status: string;
  purchased_at: string | Date | null;
  created_at: string | Date;
}

async function readStoreTransactions(
  db: DatabaseAdapter,
  userId: string,
): Promise<StoreTransactionRow[]> {
  return db.query<StoreTransactionRow>(
    `select id, platform, product_kind, plan_tier, intended_amount_cents, refunded_amount_cents,
            status, purchased_at, created_at
       from public.mobile_iap_transactions
      where user_id = $1 and environment is distinct from 'sandbox'
      order by coalesce(purchased_at, created_at) desc
      limit ${SUPPORT_TOOL_MAX_ROWS}`,
    [userId],
  );
}

/**
 * Two settled payments of the same kind and amount on the same day: a fact
 * worth showing, not a verdict. Whether one is a duplicate is for the refund
 * assessment (billing errors go to review) or a person.
 */
function sameAmountSameDay(charges: readonly NormalizedCharge[]): Set<string> {
  const seen = new Map<string, string[]>();
  for (const charge of charges) {
    if (!charge.settled) continue;
    const key = `${charge.kind}:${charge.amount.currency}:${charge.amount.minorUnits}:${dayOf(charge.createdAt)}`;
    seen.set(key, [...(seen.get(key) ?? []), charge.reference]);
  }
  return new Set([...seen.values()].filter((refs) => refs.length > 1).flat());
}

export const billingTransactionsTool: SupportToolDefinition<NoInput> = {
  name: 'billing.transactions',
  kind: 'read',
  description:
    "The customer's recent payments, newest first: web card payments (with a `ref` such as charge_ab12 you can pass to refund tools) and App Store or Google Play purchases (with the catalog list price; the store's own receipt shows what it charged, and only the store refunds them). Each row has date, kind (plan or top_up), amount, status (paid, failed, refunded, partially_refunded, disputed), any refund request on it and whether another payment of the same amount was taken the same day.",
  input: NoInputSchema,
  needsAccount: true,
  async run(context: SupportToolContext): Promise<SupportToolOutcome> {
    const userId = requireAccount(context);
    const billing = await readSubjectBilling(context.db, userId);
    const [charges, requests, store] = await Promise.all([
      listSubjectCharges(billing),
      listRefundRequests(context.db, userId),
      readStoreTransactions(context.db, userId),
    ]);
    const requestByCharge = new Map(requests.map((request) => [request.chargeId, request]));
    const twins = sameAmountSameDay(charges);

    const rows: SupportToolRow[] = charges.slice(0, SUPPORT_TOOL_MAX_ROWS).map((charge) => ({
      ref: chargeRefOf(context.subject.conversationId, charge.reference),
      billed_by: 'web',
      date: dayOf(charge.createdAt),
      kind: charge.kind === 'top_up' ? 'top_up' : 'plan',
      amount: formatPaymentAmount(charge.amount.minorUnits, charge.amount.currency),
      refunded: charge.refundedMinorUnits
        ? formatPaymentAmount(charge.refundedMinorUnits, charge.amount.currency)
        : null,
      status: chargeStatusOf(charge),
      refund_request: requestStateOf(requestByCharge.get(charge.reference)),
      same_amount_same_day: twins.has(charge.reference),
    }));

    const storeRows: SupportToolRow[] = store.map((row) => {
      const source = storeSourceOfPlatform(row.platform);
      const route = source ? storeRefundRouteOf(source) : null;
      const refunded = Number(row.refunded_amount_cents);
      return {
        ref: null,
        billed_by: route?.store ?? 'store',
        refund_route: route?.refund ?? null,
        date: dayOf(new Date(row.purchased_at ?? row.created_at)),
        kind: row.product_kind === 'top_up' ? 'top_up' : 'plan',
        // The catalog's list price: the store charged its own local price, which only the store's receipt shows.
        amount: null,
        list_price: formatPaymentAmount(Number(row.intended_amount_cents), 'usd'),
        refunded_by_store: refunded > 0,
        status: row.status,
        refund_request: null,
        same_amount_same_day: false,
      };
    });

    const storeBilled = storeRows.length > 0;
    return {
      status: 'succeeded',
      summary: `Read ${charges.length} web payment${charges.length === 1 ? '' : 's'}${storeBilled ? ` and ${storeRows.length} app store purchase${storeRows.length === 1 ? '' : 's'}` : ''}.`,
      findings: {
        web_payment_count: charges.length,
        store_purchase_count: storeRows.length,
        refund_request_count: requests.length,
        pending_refund_requests: requests.filter((request) => request.status === 'pending').length,
        payments: rows,
        store_purchases: storeRows,
      },
    };
  },
};

const FAILED_PAYMENT_STATUSES: ReadonlySet<string> = new Set([
  'requires_payment_method',
  'requires_action',
  'canceled',
]);

export const billingPaymentFailuresTool: SupportToolDefinition<NoInput> = {
  name: 'billing.payment_failures',
  kind: 'read',
  description:
    "Whether the customer's web payments are failing: the subscription's payment status (past_due, unpaid, incomplete), recent payments the bank declined or that wait for the customer to authenticate, with the bank's reason code, and whether a card is on file. Use for 'my payment failed' or 'my plan stopped' questions.",
  input: NoInputSchema,
  needsAccount: true,
  async run(context: SupportToolContext): Promise<SupportToolOutcome> {
    const userId = requireAccount(context);
    const billing = await readSubjectBilling(context.db, userId);
    if (!billing.customerId || !isStripeConfigured()) {
      return {
        status: 'succeeded',
        summary: 'Read billing: the account has no web payment customer, so no web payment failed.',
        findings: { has_web_billing: false, subscription_status: billing.status },
      };
    }
    const [payments, instrument] = await Promise.all([
      listStripeCustomerPayments(billing.customerId, null, SUPPORT_CHARGE_LOOKBACK),
      billing.stripeSubscriptionId
        ? readStripeBillingInstrument(billing.stripeSubscriptionId)
        : Promise.resolve(null),
    ]);
    const failed = payments.filter(
      (payment) =>
        FAILED_PAYMENT_STATUSES.has(payment.status) &&
        (payment.failureCode !== null || payment.status === 'requires_action'),
    );
    const rows: SupportToolRow[] = failed.slice(0, SUPPORT_TOOL_MAX_ROWS).map((payment) => ({
      status: payment.status === 'requires_action' ? 'needs_authentication' : 'declined',
      kind: payment.metadata['type'] === 'credit_topup' ? 'top_up' : 'plan',
      failure_code: payment.failureCode,
      decline_code: customerSafeDeclineCode(payment.declineCode),
    }));
    const delinquent = ['past_due', 'unpaid', 'incomplete'].includes(billing.status ?? '');
    return {
      status: 'succeeded',
      summary: delinquent
        ? `Read billing: the subscription is ${billing.status}; ${rows.length} recent payment problem${rows.length === 1 ? '' : 's'}.`
        : `Read billing: the subscription is ${billing.status ?? 'not active'}; ${rows.length} recent payment problem${rows.length === 1 ? '' : 's'}.`,
      findings: {
        has_web_billing: true,
        subscription_status: billing.status,
        subscription_payment_overdue: delinquent,
        card_on_file: instrument ? instrument.card !== null : null,
        card_brand: instrument?.card?.brand ?? null,
        failed_payments: rows,
        update_payment_method_at: '/settings/billing',
      },
    };
  },
};

/** The store-billed refund explanation for a charge id filed as `mobile_iap:<platform>:...`. */
export function storeRouteOfChargeId(chargeId: string) {
  const store = refundingStoreOf(chargeId);
  if (!store) return null;
  return storeRefundRouteOf(store === 'App Store' ? 'apple' : 'google');
}

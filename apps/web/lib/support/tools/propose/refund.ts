import 'server-only';

import { z } from 'zod';

import { REFUND_REQUEST_REASONS, formatPaymentAmount } from '@/lib/billing/refund-requests';
import type { NormalizedCharge } from '@/lib/server/payments/domain';
import {
  RefundRequestRefusal,
  findRefundRequestForCharge,
  listRefundRequests,
  previewRefundAssessment,
  readRefundRequestLink,
  refreshRefundRequestFromProvider,
} from '@/lib/services/billing-refund-service';
import {
  proposeConversationAction,
  readConversationActionCard,
} from '@/lib/support/actions/conversation-actions';
import {
  existingRequestMessage,
  formatChargeDate,
  postProviderRefundUpdateIn,
  requestRefundAction,
} from '@/lib/support/actions/refund';
import { SupportActionRefusal } from '@/lib/support/actions/types';
import {
  storeRefundRouteOf,
  storeSourceOfPlatform,
} from '@/lib/support/account/store-refund-routes';
import { CHARGE_REF_PATTERN, chargeRefOf } from '../redaction';
import { listSubjectCharges, readSubjectBilling } from '../read/billing';
import { requireAccount } from '../read/subject-account';
import {
  SUPPORT_TOOL_MAX_ROWS,
  SupportToolRefusal,
  type SupportToolContext,
  type SupportToolDefinition,
  type SupportToolOutcome,
  type SupportToolRow,
} from '../types';

const ChargeRef = z.string().regex(CHARGE_REF_PATTERN);

/** The owner's web payment a ref names in this conversation, or a refusal. */
async function chargeOfRef(
  context: SupportToolContext,
  userId: string,
  ref: string,
): Promise<{ charge: NormalizedCharge; customerId: string }> {
  const billing = await readSubjectBilling(context.db, userId);
  const charges = await listSubjectCharges(billing);
  const charge = charges.find(
    (candidate) => chargeRefOf(context.subject.conversationId, candidate.reference) === ref,
  );
  if (!charge || !billing.customerId) {
    throw new SupportToolRefusal(
      'unknown_charge',
      'I can’t find that payment among this account’s recent web payments, so nothing was offered. A person can look it up with you (older payments and payments on another account included).',
    );
  }
  return { charge, customerId: billing.customerId };
}

const EligibilityInputSchema = z
  .object({
    chargeRef: ChargeRef.optional(),
    reason: z.enum(REFUND_REQUEST_REASONS).optional(),
  })
  .strict();
type EligibilityInput = z.infer<typeof EligibilityInputSchema>;

async function eligibilityRow(
  context: SupportToolContext,
  userId: string,
  customerId: string,
  charge: NormalizedCharge,
  reason: (typeof REFUND_REQUEST_REASONS)[number],
): Promise<SupportToolRow> {
  const currency = charge.amount.currency.toLowerCase();
  const base = {
    ref: chargeRefOf(context.subject.conversationId, charge.reference),
    date: formatChargeDate(charge.createdAt),
    kind: charge.kind === 'top_up' ? 'top_up' : 'plan',
    amount: formatPaymentAmount(charge.amount.minorUnits, currency),
    ends_plan: charge.kind !== 'top_up',
  };
  const existing = await findRefundRequestForCharge(context.db, userId, charge.reference);
  if (existing) {
    return {
      ...base,
      outcome:
        existing.status === 'refunded'
          ? 'already_refunded'
          : existing.status === 'pending'
            ? 'pending_request'
            : 'ineligible',
      refund_amount: null,
      full: null,
      reason_code:
        existing.status === 'declined' ? 'declined_before' : `request_${existing.status}`,
      note: existingRequestMessage(existing),
    };
  }
  if (!charge.settled) {
    return {
      ...base,
      outcome: 'ineligible',
      refund_amount: null,
      full: null,
      reason_code: 'payment_failed',
      note: null,
    };
  }
  if (charge.disputed) {
    return {
      ...base,
      outcome: 'disputed',
      refund_amount: null,
      full: null,
      reason_code: 'disputed_with_bank',
      note: null,
    };
  }
  if (charge.refundedMinorUnits >= charge.amount.minorUnits) {
    return {
      ...base,
      outcome: 'already_refunded',
      refund_amount: null,
      full: null,
      reason_code: 'refunded',
      note: null,
    };
  }
  try {
    const { decision } = await previewRefundAssessment({
      db: context.db,
      userId,
      customerId,
      chargeId: charge.reference,
      reason,
      now: context.now,
    });
    const automatic = decision.assessment !== 'needs_review' && (decision.refundCents ?? 0) > 0;
    const refundable = charge.amount.minorUnits - charge.refundedMinorUnits;
    return {
      ...base,
      outcome: automatic ? 'automatic' : 'review',
      refund_amount:
        decision.refundCents !== null && decision.refundCents > 0
          ? formatPaymentAmount(decision.refundCents, currency)
          : null,
      full: decision.refundCents !== null ? decision.refundCents >= refundable : null,
      reason_code: decision.assessment,
      note: null,
    };
  } catch (error) {
    if (error instanceof RefundRequestRefusal) {
      return {
        ...base,
        outcome: 'ineligible',
        refund_amount: null,
        full: null,
        reason_code: 'not_refundable',
        note: error.message,
      };
    }
    throw error;
  }
}

export const refundEligibilityTool: SupportToolDefinition<EligibilityInput> = {
  name: 'refund.eligibility',
  kind: 'read',
  description:
    "Whether each of the customer's recent payments can be refunded under the refund policy, decided by the server: outcome 'automatic' (refunded as soon as the customer confirms), 'review' (billing team decides; billing errors such as duplicate or unrecognized charges always go here), 'ineligible', 'already_refunded', 'pending_request', 'disputed', or 'store_billed' (App Store or Google Play, refunded only by the store: give the customer refund_route). Pass chargeRef to check one payment and reason when the customer gave one. Never promise a refund this did not return as automatic.",
  input: EligibilityInputSchema,
  needsAccount: true,
  async run(context: SupportToolContext, input: EligibilityInput): Promise<SupportToolOutcome> {
    const userId = requireAccount(context);
    const reason = input.reason ?? 'other';
    const billing = await readSubjectBilling(context.db, userId);
    const charges = input.chargeRef
      ? [(await chargeOfRef(context, userId, input.chargeRef)).charge]
      : (await listSubjectCharges(billing)).slice(0, SUPPORT_TOOL_MAX_ROWS);
    const rows: SupportToolRow[] = [];
    if (billing.customerId) {
      for (const charge of charges) {
        rows.push(await eligibilityRow(context, userId, billing.customerId, charge, reason));
      }
    }
    const store = input.chargeRef
      ? []
      : await context.db.query<{
          platform: string;
          product_kind: string;
          purchased_at: string | Date | null;
          created_at: string | Date;
        }>(
          `select platform, product_kind, purchased_at, created_at from public.mobile_iap_transactions
            where user_id = $1 and environment is distinct from 'sandbox'
            order by coalesce(purchased_at, created_at) desc limit 5`,
          [userId],
        );
    for (const purchase of store) {
      const source = storeSourceOfPlatform(purchase.platform);
      if (!source) continue;
      const route = storeRefundRouteOf(source);
      rows.push({
        ref: null,
        date: formatChargeDate(purchase.purchased_at ?? purchase.created_at),
        kind: purchase.product_kind === 'top_up' ? 'top_up' : 'plan',
        amount: null,
        ends_plan: null,
        outcome: 'store_billed',
        refund_amount: null,
        full: null,
        reason_code: source === 'apple' ? 'app_store' : 'google_play',
        note: route.explanation,
        refund_route: route.refund,
      });
    }
    const automatic = rows.filter((row) => row['outcome'] === 'automatic').length;
    return {
      status: 'succeeded',
      summary: `Assessed ${rows.length} payment${rows.length === 1 ? '' : 's'} against the refund policy: ${automatic} refundable automatically.`,
      findings: {
        assessed: rows.length,
        automatic,
        payments: rows.slice(0, SUPPORT_TOOL_MAX_ROWS),
      },
    };
  },
};

const RequestInputSchema = z
  .object({
    chargeRef: ChargeRef,
    reason: z.enum(REFUND_REQUEST_REASONS),
    details: z.string().trim().max(2_000).optional(),
  })
  .strict();
type RequestInput = z.infer<typeof RequestInputSchema>;

export const refundRequestTool: SupportToolDefinition<RequestInput> = {
  name: 'refund.request',
  kind: 'propose',
  description:
    'Offer the customer a refund confirmation card for one web payment (chargeRef from billing.transactions or refund.eligibility) with the reason they gave; never invent a reason. The server re-assesses the payment and the card states the amount, the payment, whether it is refunded at once or reviewed by the billing team, and the consequence (a refunded plan ends at once). Nothing happens until the customer confirms the card. A payment that already has a request returns that request instead.',
  input: RequestInputSchema,
  needsAccount: true,
  async run(context: SupportToolContext, input: RequestInput): Promise<SupportToolOutcome> {
    const userId = requireAccount(context);
    const { charge } = await chargeOfRef(context, userId, input.chargeRef);
    try {
      const proposal = await proposeConversationAction(
        requestRefundAction,
        {
          db: context.db,
          userId,
          conversationId: context.subject.conversationId,
          now: context.now,
        },
        { chargeId: charge.reference, reason: input.reason, details: input.details ?? null },
      );
      return {
        status: 'succeeded',
        summary: `Offered a refund card: ${proposal.summary}`,
        findings: {
          proposal_id: proposal.proposalId,
          card_summary: proposal.summary,
          reversible: proposal.reversible,
        },
        proposal,
      };
    } catch (error) {
      if (error instanceof SupportActionRefusal) {
        return {
          status: 'refused',
          summary: error.message,
          findings: {},
          errorCode: 'not_refundable',
        };
      }
      throw error;
    }
  },
  async rebuildProposal(context, findings) {
    const proposalId = findings['proposal_id'];
    const userId = context.subject.accountUserId;
    if (typeof proposalId !== 'string' || !userId) return undefined;
    const card = await readConversationActionCard(
      context.db,
      { proposalId, userId, conversationId: context.subject.conversationId },
      requestRefundAction,
    );
    return card ?? undefined;
  },
};

const NoInputSchema = z.object({}).strict();
type NoInput = z.infer<typeof NoInputSchema>;

/**
 * Where the customer's refund requests stand, verified with the payment
 * provider: a request whose refund the provider still held is read back from
 * the provider first, so a late or lost webhook never leaves the customer told
 * "processing" after the money moved (or after the refund failed).
 */
export const refundStatusTool: SupportToolDefinition<NoInput> = {
  name: 'refund.status',
  kind: 'read',
  description:
    "The customer's refund requests and where each stands, checked with the payment provider: state 'refunded' (with amount), 'processing' (the provider has not finished), 'failed' (the provider could not complete it; the billing team finishes it), 'in_review' (the billing team decides), 'declined' (with the reason given). Use for 'where is my refund' questions; never say a refund arrived unless this says refunded.",
  input: NoInputSchema,
  needsAccount: true,
  async run(context: SupportToolContext): Promise<SupportToolOutcome> {
    const userId = requireAccount(context);
    const requests = (await listRefundRequests(context.db, userId)).slice(0, SUPPORT_TOOL_MAX_ROWS);
    const rows: SupportToolRow[] = [];
    for (let request of requests) {
      let link = await readRefundRequestLink(context.db, request.id);
      if (request.status === 'pending' && link?.providerRefundId) {
        const refreshed = await refreshRefundRequestFromProvider(context.db, request.id);
        if (refreshed) {
          request = refreshed.request;
          link = refreshed.link;
          await context.db.transaction((tx) => postProviderRefundUpdateIn(tx, refreshed));
        }
      }
      const provider = link?.providerRefundStatus ?? null;
      const state =
        request.status === 'refunded'
          ? 'refunded'
          : request.status === 'declined'
            ? 'declined'
            : provider === 'pending' || provider === 'requires_action'
              ? 'processing'
              : provider === 'failed' || provider === 'canceled'
                ? 'failed'
                : 'in_review';
      rows.push({
        payment: `${request.chargeKind === 'plan' ? 'Plan payment' : 'Credit purchase'} of ${formatPaymentAmount(request.chargeAmountCents, request.chargeCurrency)} on ${formatChargeDate(request.chargeCreatedAt)}`,
        state,
        refunded:
          request.refundAmountCents !== null
            ? formatPaymentAmount(request.refundAmountCents, request.chargeCurrency)
            : null,
        filed: formatChargeDate(request.createdAt),
        decided: request.decidedAt ? formatChargeDate(request.decidedAt) : null,
        decision_note: request.status === 'declined' ? request.decisionNote : null,
        verified_with_provider: provider !== null,
      });
    }
    return {
      status: 'succeeded',
      summary: `Read ${rows.length} refund request${rows.length === 1 ? '' : 's'}, checked with the payment provider.`,
      findings: { requests: rows.length, refund_requests: rows },
    };
  },
};

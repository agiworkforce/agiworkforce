import 'server-only';

import {
  BILLING_BASE_CURRENCY,
  getBillingPlanPricing,
  getPlanPriceCents,
  isPerSeatBillingPlan,
} from '@agiworkforce/types';
import { z } from 'zod';

import { formatPaymentAmount } from '@/lib/billing/refund-requests';
import { isAppError } from '@/lib/errors';
import { getStripeClientOrNull } from '@/lib/server/stripe-client';
import { isUpgrade, readPlanChangeState } from '@/lib/server/stripe-plan-change';
import { requireManagedStripeSubscription } from '@/lib/server/stripe-upgrade-subscription';
import { formatChargeDate } from '@/lib/support/actions/refund';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import {
  proposeConversationAction,
  readConversationActionCard,
  type ConversationActionSpec,
} from '@/lib/support/actions/conversation-actions';
import {
  cancelAtPeriodEndAction,
  resumeSubscriptionAction,
} from '@/lib/support/actions/subscription';
import { SupportActionRefusal } from '@/lib/support/actions/types';
import { BillingIntervalSchema, PlanTierSchema } from '@/lib/validations/checkout';
import { requireAccount } from '../read/subject-account';
import type { SupportToolContext, SupportToolDefinition, SupportToolOutcome } from '../types';

const NoInputSchema = z.object({}).strict();
type NoInput = z.infer<typeof NoInputSchema>;

function proposeTool(
  name: string,
  description: string,
  spec: ConversationActionSpec<Record<string, never>>,
): SupportToolDefinition<NoInput> {
  return {
    name,
    kind: 'propose',
    description,
    input: NoInputSchema,
    needsAccount: true,
    async run(context: SupportToolContext): Promise<SupportToolOutcome> {
      const userId = requireAccount(context);
      try {
        const proposal = await proposeConversationAction(
          spec,
          {
            db: context.db,
            userId,
            conversationId: context.subject.conversationId,
            now: context.now,
          },
          {},
        );
        return {
          status: 'succeeded',
          summary: `Offered a card: ${proposal.summary}`,
          findings: { proposal_id: proposal.proposalId, card_summary: proposal.summary },
          proposal,
        };
      } catch (error) {
        if (error instanceof SupportActionRefusal) {
          return {
            status: 'refused',
            summary: error.message,
            findings: error.control ? { manage_at: error.control.href } : {},
            errorCode: 'not_eligible',
          };
        }
        throw error;
      }
    },
    async rebuildProposal(context, findings) {
      const proposalId = findings['proposal_id'];
      const userId = context.subject.accountUserId;
      if (typeof proposalId !== 'string' || !userId) return undefined;
      return (
        (await readConversationActionCard(
          context.db,
          { proposalId, userId, conversationId: context.subject.conversationId },
          spec,
        )) ?? undefined
      );
    },
  };
}

export const cancelAtPeriodEndTool = proposeTool(
  'subscription.cancel_at_period_end',
  'Offer the customer a card to cancel their web subscription at the end of the current period: they keep the plan until then, the next renewal is not charged, nothing is refunded, and they can resume before the end date. Only when the customer asked to cancel. A store-billed plan or an organization seat is refused with where to manage it. To give money back, that is refund.request, not this.',
  cancelAtPeriodEndAction as ConversationActionSpec<Record<string, never>>,
);

export const resumeSubscriptionTool = proposeTool(
  'subscription.resume',
  'Offer the customer a card to keep a web subscription that is set to end (or has a scheduled downgrade): it renews as usual and is charged at renewal. Only when the customer asked to keep or resume their plan.',
  resumeSubscriptionAction as ConversationActionSpec<Record<string, never>>,
);

const PlanChangeInputSchema = z
  .object({
    plan: PlanTierSchema,
    billingInterval: BillingIntervalSchema,
    seats: z.number().int().positive().optional(),
  })
  .strict();
type PlanChangeInput = z.infer<typeof PlanChangeInputSchema>;

type DowngradePreview =
  | { status: 'succeeded'; renewal: string; startsOn: string }
  | (SupportToolOutcome & { status: 'refused' | 'failed' });

async function downgradePreview(
  context: SupportToolContext,
  userId: string,
  target: string,
): Promise<DowngradePreview> {
  const stripe = getStripeClientOrNull();
  if (!stripe) {
    return {
      status: 'failed',
      summary: 'Billing is unavailable right now.',
      findings: {},
      errorCode: 'billing_unavailable',
    };
  }
  let state;
  try {
    state = await readPlanChangeState(
      stripe,
      await requireManagedStripeSubscription(stripe, context.db, userId),
    );
  } catch (error) {
    if (isAppError(error)) {
      return {
        status: 'refused',
        summary: error.message,
        findings: { manage_at: '/settings/billing' },
        errorCode: 'not_eligible',
      };
    }
    throw error;
  }
  if (state.downgradeBlock) {
    const reason: Record<string, string> = {
      pending_cancellation:
        'The plan is already set to end, so a downgrade cannot be scheduled; resume it first.',
      organization_plan:
        'This plan belongs to an organization, so only an organization admin can change it.',
      lowest_plan: 'This is already the smallest plan.',
    };
    return {
      status: 'refused',
      summary: reason[state.downgradeBlock] ?? 'A downgrade is not available.',
      findings: {},
      errorCode: state.downgradeBlock,
    };
  }
  const option = state.downgradeTargets.find((candidate) => candidate.plan === target);
  if (!option || !state.periodEnd) {
    return {
      status: 'refused',
      summary: `${getBillingPlanPricing(target).label} is not offered as a downgrade from this plan and billing period.`,
      findings: { manage_at: '/settings/billing' },
      errorCode: 'not_offered',
    };
  }
  return {
    status: 'succeeded',
    renewal: `${formatPaymentAmount(option.price.amountCents, option.price.currency)} per ${option.price.interval === 'yearly' ? 'year' : 'month'}`,
    startsOn: formatChargeDate(state.periodEnd),
  };
}

export const planChangePreviewTool: SupportToolDefinition<PlanChangeInput> = {
  name: 'subscription.plan_change_preview',
  kind: 'read',
  description:
    'What moving to another plan would mean for this customer, and the link where they do it. A downgrade returns the exact renewal price Stripe will charge and the date it starts. A purchase or an upgrade returns only the catalog list_price, which is never the amount due: say the exact amount due is shown at checkout (tax, seats and, for an upgrade, a credit for unused time change it). Nothing changes here; the assistant never changes a plan itself.',
  input: PlanChangeInputSchema,
  needsAccount: true,
  async run(context: SupportToolContext, input: PlanChangeInput): Promise<SupportToolOutcome> {
    const userId = requireAccount(context);
    const bundle = await resolveEntitlementBundle(context.db, userId);
    const subscription = bundle.subscription;
    const targetLabel = getBillingPlanPricing(input.plan).label;
    const priceCents = getPlanPriceCents(input.plan, input.billingInterval);
    if (priceCents === null) {
      return {
        status: 'refused',
        summary: `${targetLabel} is not sold with ${input.billingInterval} billing.`,
        findings: {},
        errorCode: 'interval_not_sold',
      };
    }
    if (bundle.seatSource) {
      return {
        status: 'refused',
        summary:
          'This plan comes from an organization seat, so only an organization admin can change it.',
        findings: { manage_at: '/settings/team' },
        errorCode: 'organization_seat',
      };
    }
    if (subscription?.apple_original_transaction_id || subscription?.google_purchase_token) {
      return {
        status: 'refused',
        summary:
          'This plan is billed by the App Store or Google Play, so it is changed in that store, not on the web.',
        findings: {
          subscription_source: subscription.apple_original_transaction_id ? 'apple' : 'google',
        },
        errorCode: 'store_billed',
      };
    }
    const perSeat = isPerSeatBillingPlan(input.plan);
    if (perSeat !== (input.seats !== undefined)) {
      return {
        status: 'refused',
        summary: perSeat
          ? `${targetLabel} is billed per seat; ask the customer how many seats.`
          : `${targetLabel} is not billed per seat; leave the seat count out.`,
        findings: {},
        errorCode: 'invalid_seats',
      };
    }
    const paid = Boolean(subscription?.stripe_subscription_id) && bundle.entitled;
    const current = paid ? subscription!.plan_tier : 'free';
    if (paid && perSeat && !isPerSeatBillingPlan(current)) {
      return {
        status: 'refused',
        summary: `A personal plan cannot be upgraded to ${targetLabel}: ${targetLabel} starts as a new plan. The customer can contact sales to move, or buy ${targetLabel} on the pricing page after the current plan ends.`,
        findings: { contact_at: '/contact-sales' },
        errorCode: 'personal_to_organization',
      };
    }
    if (paid && !perSeat && isPerSeatBillingPlan(current)) {
      const currentLabel = getBillingPlanPricing(current).label;
      return {
        status: 'refused',
        summary: `A ${currentLabel} plan cannot be changed to ${targetLabel}, which covers one person. The customer can contact sales to move, or cancel ${currentLabel} in billing settings and buy ${targetLabel} on the pricing page after ${currentLabel} ends. Everyone with a seat loses it on that day.`,
        findings: { contact_at: '/contact-sales', manage_at: '/settings/billing' },
        errorCode: 'organization_to_personal',
      };
    }
    const direction =
      current === input.plan
        ? 'same_plan'
        : isUpgrade(current, input.plan)
          ? 'upgrade'
          : 'downgrade';
    const per = input.billingInterval === 'yearly' ? 'year' : 'month';
    const listPrice = `${formatPaymentAmount(priceCents, BILLING_BASE_CURRENCY)} per ${
      isPerSeatBillingPlan(input.plan) ? 'seat per ' : ''
    }${per}, before tax`;
    const base = {
      current_plan: getBillingPlanPricing(current).label,
      target_plan: targetLabel,
      billing_interval: input.billingInterval,
      seats: input.seats ?? null,
      direction,
    };

    if (paid && direction === 'downgrade') {
      // A downgrade has an exact answer: the price Stripe will charge at the next renewal,
      // from the same plan-change state the billing settings show (downgrade-preview).
      const preview = await downgradePreview(context, userId, input.plan);
      if (preview.status !== 'succeeded') return preview;
      return {
        status: 'succeeded',
        summary: `Previewed a downgrade to ${targetLabel}: ${preview.renewal} from ${preview.startsOn}.`,
        findings: {
          ...base,
          renewal_price: preview.renewal,
          starts_on: preview.startsOn,
          how_it_applies:
            'The customer schedules it in billing settings; the current plan continues until the period ends and the smaller plan starts then, at the renewal price above. Nothing is refunded.',
          checkout_url: '/settings/billing',
        },
      };
    }

    return {
      status: 'succeeded',
      summary: `Previewed ${targetLabel} (${input.billingInterval}): ${direction.replace('_', ' ')} from ${getBillingPlanPricing(current).label}.`,
      findings: {
        ...base,
        // The catalog's list price, never an amount due: what is due depends on tax,
        // the seat count and, for an upgrade, the credit for unused time.
        list_price: listPrice,
        amount_due:
          direction === 'same_plan'
            ? null
            : 'Shown exactly at checkout before the customer pays; it is not computed here.',
        how_it_applies: !paid
          ? 'The customer buys it in checkout from the pricing page; it starts when payment succeeds.'
          : direction === 'upgrade'
            ? 'The customer confirms the upgrade in billing settings, which shows the exact amount due today (the new price minus a credit for unused time); the renewal date moves to the upgrade day.'
            : 'The customer already has this plan.',
        checkout_url: !paid ? '/pricing' : '/settings/billing',
      },
    };
  },
};

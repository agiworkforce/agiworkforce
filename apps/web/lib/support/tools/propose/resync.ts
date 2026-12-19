import 'server-only';

import { getBillingPlanPricing } from '@agiworkforce/types';
import { z } from 'zod';

import {
  postResyncEvent,
  resyncSubscriptionFromStripe,
} from '@/lib/support/actions/resync-subscription';
import { requireAccount } from '../read/subject-account';
import type { SupportToolContext, SupportToolDefinition, SupportToolOutcome } from '../types';

const NoInputSchema = z.object({}).strict();
type NoInput = z.infer<typeof NoInputSchema>;

/**
 * Runs without a card because it cannot charge, refund, cancel or lower access:
 * it reads Stripe and applies only a paid subscription that gives the same plan or
 * a higher one (resync-subscription.ts says how each other case is refused).
 */
export const resyncSubscriptionTool: SupportToolDefinition<NoInput> = {
  name: 'billing.resync_subscription',
  kind: 'action',
  description:
    "Fixes 'I paid but my account still shows Free (or the old plan)': looks up the customer's own subscription in Stripe and, only if Stripe shows it paid (active or trialing) and it gives the same or a higher plan, applies it to the account the same way the payment webhook does, then reads the plan back. It never charges, refunds, cancels or lowers a plan, so it runs without a confirmation card. Use it after billing.subscription shows the account on Free or an older plan while the customer says they paid. If it is refused (nothing paid in Stripe, the payment still processing or declined, or Stripe shows less than the account has), explain its summary and offer a person. Safe to repeat: a second run changes nothing.",
  input: NoInputSchema,
  needsAccount: true,
  async run(context: SupportToolContext): Promise<SupportToolOutcome> {
    const userId = requireAccount(context);
    const outcome = await resyncSubscriptionFromStripe(context.db, {
      userId,
      conversationId: context.subject.conversationId,
    });
    if (outcome.kind === 'refused') {
      return {
        status: 'refused',
        summary: outcome.message,
        findings: { ...outcome.detail, offer_a_person: outcome.code !== 'payment_processing' },
        errorCode: outcome.code,
      };
    }
    await postResyncEvent(context.db, context.subject.conversationId, outcome);
    return {
      status: 'succeeded',
      summary: outcome.message,
      findings: {
        result: outcome.kind,
        plan_before: getBillingPlanPricing(outcome.planBefore).label,
        plan_after: getBillingPlanPricing(outcome.planAfter).label,
        verified_after_apply: true,
      },
    };
  },
};

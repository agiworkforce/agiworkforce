import 'server-only';

import { z } from 'zod';
import { getBillingPlanPricing } from '@agiworkforce/types';

import { resolveSupportAccountContext } from '@/lib/support/account/context-resolver';
import { toModelSafeAccountFacts } from '@/lib/support/account/model-safe-facts';
import { storeRefundRouteOf } from '@/lib/support/account/store-refund-routes';
import { getTierMapping } from '@/lib/price-tier-mapping';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import { getManagedUsageSummary } from '@/lib/services/managed-usage-summary-service';
import type {
  SupportToolContext,
  SupportToolDefinition,
  SupportToolOutcome,
  SupportToolRow,
} from '../types';
import { requireAccount } from './subject-account';

const NoInputSchema = z.object({}).strict();
type NoInput = z.infer<typeof NoInputSchema>;

function isoOrNull(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export const accountOverviewTool: SupportToolDefinition<NoInput> = {
  name: 'account.overview',
  kind: 'read',
  description:
    "The customer's plan, effective plan, subscription status and where it is billed (web, App Store, Google Play, organization seat), current period end, usage headroom, connected services, API keys and email verification. Read this first for any account question.",
  input: NoInputSchema,
  needsAccount: true,
  async run(context: SupportToolContext): Promise<SupportToolOutcome> {
    const userId = requireAccount(context);
    const facts = toModelSafeAccountFacts(await resolveSupportAccountContext(context.db, userId));
    const { connector_ids: connectorIds, ...flat } = facts;
    return {
      status: 'succeeded',
      summary: `Read the account: plan ${facts.plan_tier}, subscription ${facts.subscription_status}, billed through ${facts.subscription_source}.`,
      findings: { ...flat, connector_ids: connectorIds.join(', ') || null },
    };
  },
};

export const billingSubscriptionTool: SupportToolDefinition<NoInput> = {
  name: 'billing.subscription',
  kind: 'read',
  description:
    'The subscription in detail: plan and its label, status, whether it is set to cancel at period end, the period start and end, where it is billed, and whether the plan comes from an organization seat (then only an organization admin changes it). Use before any cancel, resume or plan change.',
  input: NoInputSchema,
  needsAccount: true,
  async run(context: SupportToolContext): Promise<SupportToolOutcome> {
    const userId = requireAccount(context);
    const bundle = await resolveEntitlementBundle(context.db, userId);
    const subscription = bundle.subscription;
    const source = bundle.seatSource
      ? 'organization_seat'
      : !subscription
        ? 'none'
        : subscription.stripe_subscription_id
          ? 'stripe'
          : subscription.apple_original_transaction_id
            ? 'apple'
            : subscription.google_purchase_token
              ? 'google'
              : 'manual';
    const tier = subscription?.plan_tier || 'free';
    const storeRoute =
      source === 'apple' || source === 'google' ? storeRefundRouteOf(source) : null;
    return {
      status: 'succeeded',
      summary: subscription
        ? `Read the subscription: ${getBillingPlanPricing(tier).label}, ${subscription.status}${subscription.cancel_at_period_end ? ', set to end at the period end' : ''}.`
        : 'Read the subscription: the account has no paid subscription.',
      findings: {
        plan_tier: tier,
        plan_label: getBillingPlanPricing(tier).label,
        effective_plan_tier: bundle.plan,
        entitled: bundle.entitled,
        status: subscription?.status ?? 'none',
        subscription_source: source,
        cancel_at_period_end: subscription?.cancel_at_period_end === true,
        current_period_start: isoOrNull(subscription?.current_period_start),
        current_period_end: isoOrNull(subscription?.current_period_end),
        billing_interval: subscription?.stripe_price_id
          ? (getTierMapping()[subscription.stripe_price_id]?.interval ?? null)
          : null,
        changeable_here: source === 'stripe',
        store_manage_route: storeRoute?.manage ?? null,
      },
    };
  },
};

export const usageLimitsTool: SupportToolDefinition<NoInput> = {
  name: 'usage.limits',
  kind: 'read',
  description:
    "The customer's usage meters as percentages of their plan's allowance (period, session, weekly, flagship weekly), when each resets, and whether any usage remains. When the Free program has stopped turns for now (a paused feature, the shared daily budget, a closed cohort), it gives the stop's reason, the sentence the product shows for it and when it lifts: that is a program stop, not a limit the customer reached. Use for 'I hit a limit' questions.",
  input: NoInputSchema,
  needsAccount: true,
  async run(context: SupportToolContext): Promise<SupportToolOutcome> {
    const userId = requireAccount(context);
    const summary = await getManagedUsageSummary(context.db, userId);
    const meters: SupportToolRow[] = [
      ['period', summary.usage_percentage, summary.usage_reset_at],
      ['session', summary.session_usage_percentage, summary.session_reset_at],
      ['weekly', summary.weekly_usage_percentage, summary.weekly_reset_at],
      [
        'flagship_weekly',
        summary.flagship_weekly_usage_percentage,
        summary.flagship_weekly_reset_at,
      ],
    ].flatMap(([meter, percentage, resetAt]) =>
      typeof percentage === 'number'
        ? [
            {
              meter: meter as string,
              used_percentage: Math.round(percentage),
              resets_at: isoOrNull(resetAt as string | null),
            },
          ]
        : [],
    );
    // A Free program stop closes the composer while the customer's own meters have room, so it
    // is reported as what it is; calling it a plan limit would tell them they used an allowance.
    const stop = summary.program_stop;
    if (stop) {
      return {
        status: 'succeeded',
        summary:
          'Read the usage meters: the Free program has stopped turns for now; the customer has not reached a limit of their own.',
        findings: {
          has_usage_remaining: false,
          stop_reason: stop.reason,
          stop_message: stop.message,
          stop_lifts_at: isoOrNull(stop.resets_at),
          meters,
        },
      };
    }
    return {
      status: 'succeeded',
      summary: summary.has_usage_remaining
        ? 'Read the usage meters: usage remains, on the plan or in credits.'
        : 'Read the usage meters: a plan limit is reached.',
      findings: { has_usage_remaining: summary.has_usage_remaining, meters },
    };
  },
};

export const integrationsStatusTool: SupportToolDefinition<NoInput> = {
  name: 'integrations.status',
  kind: 'read',
  description:
    'The services the customer has connected (connector name, how it was connected, when, and whether it is active). Use for connector and integration problems.',
  input: NoInputSchema,
  needsAccount: true,
  async run(context: SupportToolContext): Promise<SupportToolOutcome> {
    const userId = requireAccount(context);
    const rows = await context.db.query<{
      connector_id: string;
      auth_type: string | null;
      is_active: boolean;
      connected_at: string | Date | null;
      updated_at: string | Date | null;
    }>(
      `select connector_id, auth_type, is_active, connected_at, updated_at
         from public.user_connectors
        where user_id = $1
        order by is_active desc, updated_at desc nulls last
        limit 10`,
      [userId],
    );
    const connectors: SupportToolRow[] = rows.map((row) => ({
      connector: row.connector_id,
      auth_type: row.auth_type,
      active: row.is_active,
      connected_at: isoOrNull(row.connected_at),
      changed_at: isoOrNull(row.updated_at),
    }));
    const active = rows.filter((row) => row.is_active).length;
    return {
      status: 'succeeded',
      summary: `Read connected services: ${active} active, ${rows.length - active} disconnected.`,
      findings: { active_count: active, connectors },
    };
  },
};

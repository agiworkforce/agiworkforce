'use client';

import type { MeOwnSubscription } from '@agiworkforce/cloud-contracts';
import { Button } from '@agiworkforce/ui';
import { STORE_SUBSCRIPTION_MANAGEMENT_URL } from '@/lib/billing/store-subscription-management';
import { formatBillingDateFromSeconds } from '../lib/billing-format';
import { BillingPlanNotices, type OpenInvoiceLink } from './BillingPlanNotices';

export interface OwnPlanPanelProps {
  plan: MeOwnSubscription;
  statusLabel: string;
  openInvoice: OpenInvoiceLink | null;
  disputed: boolean;
  disputeUnknown: boolean;
  portalPending: boolean;
  onOpenPortal: () => void;
  onCancel: () => void;
}

/**
 * The plan a seat holder pays for themselves. The seat is the plan in effect, so
 * without this the person who is charged could neither fix the card nor stop it.
 */
export function OwnPlanPanel({
  plan,
  statusLabel,
  openInvoice,
  disputed,
  disputeUnknown,
  portalPending,
  onOpenPortal,
  onCancel,
}: OwnPlanPanelProps) {
  const source = plan.subscription_source;
  const endsOn = plan.cancel_at_period_end
    ? formatBillingDateFromSeconds(plan.current_period_end)
    : null;

  return (
    <section
      aria-labelledby="own-plan-heading"
      className="flex flex-col gap-3 border-b border-[var(--settings-border)] py-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="own-plan-heading" className="text-base font-semibold text-[color:var(--text-1)]">
          Your own {plan.display_name} plan
        </h2>
        <span className="text-sm text-[color:var(--text-2)]">
          {disputed ? 'Payment disputed' : statusLabel}
        </span>
      </div>
      <p className="text-sm text-[color:var(--text-3)]">
        You pay for this plan yourself. You are using your organization&rsquo;s plan now, and you
        keep it if you cancel this one.
        {endsOn ? ` This plan ends on ${endsOn}.` : ''}
      </p>
      {disputed ? null : (
        <BillingPlanNotices
          planLabel={plan.display_name}
          status={plan.status}
          billingSource={source}
          isEnterprise={false}
          periodEndSeconds={plan.current_period_end}
          cancelAtPeriodEnd={false}
          planState={null}
          catalogPriceLabel={null}
          paymentMethodLabel={null}
          openInvoice={openInvoice}
          disputeUnknown={disputeUnknown}
          actionPending={false}
          actionError={null}
          portalPending={portalPending}
          onResume={onOpenPortal}
          onOpenPortal={onOpenPortal}
        />
      )}
      <div className="flex flex-wrap gap-2">
        {source === 'stripe' ? (
          <>
            <Button
              variant="outline"
              className="pointer-coarse:h-11"
              onClick={onOpenPortal}
              disabled={portalPending}
            >
              {portalPending ? 'Opening\u2026' : 'Manage billing'}
            </Button>
            {plan.cancel_at_period_end ? null : (
              <Button
                variant="outline"
                className="text-[color:var(--settings-destructive-text)] pointer-coarse:h-11"
                onClick={onCancel}
                disabled={portalPending}
              >
                Cancel plan
              </Button>
            )}
          </>
        ) : (
          <Button asChild variant="outline" className="pointer-coarse:h-11">
            <a
              href={STORE_SUBSCRIPTION_MANAGEMENT_URL[source]}
              target="_blank"
              rel="noopener noreferrer"
            >
              {source === 'apple' ? 'Manage in the App Store' : 'Manage on Google Play'}
            </a>
          </Button>
        )}
      </div>
    </section>
  );
}

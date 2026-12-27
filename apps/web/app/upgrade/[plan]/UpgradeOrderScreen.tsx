'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@shared/stores/query-client';
import { isBillingPolicyReady } from '@shared/stores/billing-policy';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { PlanOwnerNotice } from '@features/billing/components/PlanOwnerNotice';
import { UpgradeOrderPanel } from '@features/billing/components/UpgradeOrderPanel';
import { PageTitle } from '@shared/components/PaneTitle';
import type { SelfServeIndividualPlanTier } from '@agiworkforce/types';
import {
  getBillingPlanDisplay,
  formatCatalogPrice,
  planUsageComparisonLabel,
} from '@features/billing/lib/plan-display';
import { billedTierOf } from '@features/billing/lib/held-plan';
import { isPlanManagedElsewhere } from '@features/billing/lib/subscription-owner-presentation';

const MAX_CAPACITIES: readonly SelfServeIndividualPlanTier[] = ['max', 'ultra'];

export function UpgradeOrderScreen({ plan }: { plan: SelfServeIndividualPlanTier }) {
  const [selected, setSelected] = useState<SelfServeIndividualPlanTier>(plan);
  const [upgraded, setUpgraded] = useState(false);
  const queryClient = useQueryClient();
  const refreshBillingAccount = useBillingStore((s) => s.refreshUser);
  // Who looks after the plan decides whether anything is for sale here, so no price stands before it.
  const accountKnown = useBillingStore(isBillingPolicyReady);
  const managedPlan = useBillingStore((s) =>
    isBillingPolicyReady(s) && isPlanManagedElsewhere(s.subscription) ? s.subscription : null,
  );

  const capacities =
    accountKnown && !managedPlan && MAX_CAPACITIES.includes(plan) ? MAX_CAPACITIES : [];
  const display = getBillingPlanDisplay(selected);
  const selectedUsage = planUsageComparisonLabel(selected);

  async function handleUpgraded() {
    setUpgraded(true);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.billing.all() }),
      refreshBillingAccount(),
    ]);
  }

  if (upgraded) {
    return (
      <div className="mx-auto flex w-full max-w-lg flex-col items-center gap-4 px-6 py-16 text-center">
        <PageTitle>You&rsquo;re on {display.pricing.label}.</PageTitle>
        <p className="text-sm text-muted-foreground">
          Your new capacity is active. It can take a moment to appear everywhere.
        </p>
        <Link href="/chat" className="underline underline-offset-2">
          Back to chat
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-5 px-6 py-12 max-md:px-4">
      <div>
        <Link
          href="/upgrade"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground pointer-coarse:min-h-11"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Upgrade
        </Link>
        <PageTitle className="mt-4">
          {managedPlan
            ? `You’re on ${getBillingPlanDisplay(billedTierOf(managedPlan)).pricing.label}.`
            : display.pricing.label}
        </PageTitle>
        {selectedUsage && accountKnown && !managedPlan && capacities.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{selectedUsage}</p>
        ) : null}
      </div>

      {capacities.length > 0 ? (
        <div role="group" aria-label="Capacity" className="grid grid-cols-2 gap-3">
          {capacities.map((capacity) => {
            const capacityDisplay = getBillingPlanDisplay(capacity);
            const price = capacityDisplay.monthlyPriceUsd;
            const comparison = planUsageComparisonLabel(capacity);
            return (
              <button
                key={capacity}
                type="button"
                aria-pressed={selected === capacity}
                onClick={() => setSelected(capacity)}
                className={`rounded-xl border p-4 text-start text-sm transition-colors ${
                  selected === capacity
                    ? 'border-border bg-[var(--chat-surface-selected)] text-foreground'
                    : 'border-border bg-card hover:border-input'
                }`}
              >
                <span className="block font-medium">{capacityDisplay.pricing.label}</span>
                <span className="mt-1 block text-muted-foreground">
                  {price === null ? 'Contact sales' : `${formatCatalogPrice(price)}/month + tax`}
                </span>
                {comparison ? (
                  <span className="mt-1 block text-xs text-muted-foreground">{comparison}</span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}

      {managedPlan ? (
        <PlanOwnerNotice plan={managedPlan} />
      ) : (
        <UpgradeOrderPanel
          plan={selected}
          returnPath={`/upgrade/${selected}`}
          onUpgraded={() => void handleUpgraded()}
        />
      )}
    </div>
  );
}

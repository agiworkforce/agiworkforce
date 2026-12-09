'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@shared/stores/query-client';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { UpgradeOrderPanel } from '@features/billing/components/UpgradeOrderPanel';
import type { SelfServeIndividualPlanTier } from '@agiworkforce/types';
import {
  getBillingPlanDisplay,
  formatCatalogPrice,
  planUsageComparisonLabel,
} from '@features/billing/lib/plan-display';

const MAX_CAPACITIES: readonly SelfServeIndividualPlanTier[] = ['max', 'max_15x'];

export function UpgradeOrderScreen({ plan }: { plan: SelfServeIndividualPlanTier }) {
  const [selected, setSelected] = useState<SelfServeIndividualPlanTier>(plan);
  const [upgraded, setUpgraded] = useState(false);
  const queryClient = useQueryClient();
  const refreshBillingAccount = useBillingStore((s) => s.refreshUser);

  const capacities = MAX_CAPACITIES.includes(plan) ? MAX_CAPACITIES : [];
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
        <h1 className="text-h1">You&rsquo;re on {display.pricing.label}.</h1>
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
          className="text-sm text-muted-foreground transition-colors hover:text-foreground pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Upgrade
        </Link>
        <h1 className="mt-4 text-display">{display.pricing.label}</h1>
        {selectedUsage && capacities.length === 0 ? (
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
                className={`rounded-2xl border p-4 text-start text-sm transition-colors ${
                  selected === capacity
                    ? 'border-primary bg-primary/10'
                    : 'border-border bg-card hover:border-foreground/20'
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

      <UpgradeOrderPanel
        plan={selected}
        returnPath={`/upgrade/${selected}`}
        onUpgraded={() => void handleUpgraded()}
      />
    </div>
  );
}

'use client';

import type { ReactNode } from 'react';

import type { FounderKpis, Kpi } from '../services/founder-kpis';
import {
  formatCount,
  formatCreditAmount,
  formatDateTime,
  formatPlanLabel,
  formatRate,
} from '../lib/operator-format';

export const NOTHING_TO_MEASURE = 'Nothing to measure';
/**
 * Revenue is plan price times active subscriptions plus charged top-ups, not
 * what billing charged, until a charge record exists (STAFF-CONSOLE-MONEY-MISMATCH-01).
 */
export const REVENUE_BASIS_NOTE = 'subscriptions counted at plan price';
export const KPI_UNAVAILABLE = 'Could not be read';

const USD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function KpiCard<T>({
  label,
  kpi,
  main,
  sub,
}: {
  label: string;
  kpi: Kpi<T>;
  main: (value: T) => string;
  sub?: (value: T) => ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className="rounded-2xl border border-border bg-card p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      {kpi.state === 'value' ? (
        <>
          <p className="mt-1 text-3xl font-semibold tabular-nums">{main(kpi.value)}</p>
          {sub ? <p className="mt-1 text-sm text-muted-foreground">{sub(kpi.value)}</p> : null}
        </>
      ) : (
        <p
          className={`mt-2 text-base ${kpi.state === 'unavailable' ? 'text-danger' : 'text-muted-foreground'}`}
        >
          {kpi.state === 'empty' ? NOTHING_TO_MEASURE : KPI_UNAVAILABLE}
        </p>
      )}
    </div>
  );
}

/** The numbers the founder checks every day; each says when it has no population or failed. */
export default function FounderKpiRow({ kpis }: { kpis: FounderKpis }) {
  const money = kpis.money;
  return (
    <section aria-label="Key numbers" className="flex flex-col gap-3">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Accounts"
          kpi={kpis.signups}
          main={(v) => formatCount(v.total)}
          sub={(v) => `+${formatCount(v.last7)} in 7 days · +${formatCount(v.last30)} in 30 days`}
        />
        <KpiCard
          label="Active accounts"
          kpi={kpis.activeAccounts}
          main={(v) => formatCount(v.daily)}
          sub={(v) =>
            `today · ${formatCount(v.weekly)} in 7 days · ${formatCount(v.monthly)} in 30 days`
          }
        />
        <KpiCard
          label="On a paid plan"
          kpi={kpis.paying}
          main={(v) => formatCount(v.total)}
          sub={(v) =>
            v.byPlan
              .map((row) => `${formatPlanLabel(row.plan)} ${formatCount(row.count)}`)
              .join(' · ') || 'none'
          }
        />
        <KpiCard
          label="Upgrade waitlist"
          kpi={kpis.waitlist}
          main={(v) => formatCount(v.entries)}
          sub={(v) => `${formatCount(v.people)} ${v.people === 1 ? 'person' : 'people'}`}
        />
        <KpiCard
          label="Estimated revenue, 30 days"
          kpi={money}
          main={(v) => (v.revenueUsd === null ? NOTHING_TO_MEASURE : USD.format(v.revenueUsd))}
          sub={(v) =>
            `${REVENUE_BASIS_NOTE} · ${
              v.grossMargin === null
                ? 'no margin without revenue'
                : `margin ${formatRate(v.grossMargin)}`
            }`
          }
        />
        <KpiCard
          label="Provider cost, 30 days"
          kpi={money}
          main={(v) => USD.format(v.providerCostUsd)}
          sub={(v) => `${formatCreditAmount(v.creditsUsed)} used`}
        />
        <KpiCard
          label="Tool error rate"
          kpi={kpis.toolErrors}
          main={(v) => formatRate(v.rate)}
          sub={(v) => `${formatCount(v.failures)} of ${formatCount(v.calls)} calls`}
        />
        <KpiCard
          label="Queued jobs"
          kpi={kpis.queues}
          main={(v) => formatCount(v.queued)}
          sub={(v) =>
            v.oldestQueuedAt ? `oldest since ${formatDateTime(v.oldestQueuedAt)}` : 'none waiting'
          }
        />
      </div>
      <p className="text-sm text-muted-foreground">
        Read {formatDateTime(kpis.generatedAt)}. Money and health cover the last {kpis.windowDays}{' '}
        days.
      </p>
    </section>
  );
}

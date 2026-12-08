'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Spinner } from '@agiworkforce/ui';
import { getBillingPlanPricing, isBillingPlanTier } from '@agiworkforce/types';

import { toUserMessage } from '@/lib/user-error-message';
import { requestJson } from '@/shared/utils/request-json';

import type { Kpi } from '../services/founder-kpis';
import type { OverviewStats } from '../services/overview-stats';
import type { OverviewSection } from '../services/overview-stats-plan';
import type {
  ClientBreakdown,
  ClientDimension,
  UsageBreakdown,
  UsageDimension,
} from '../services/usage-breakdown';
import {
  formatCount,
  formatCreditAmount,
  formatDateTime,
  formatRate,
} from '../lib/operator-format';
import { KPI_UNAVAILABLE, NOTHING_TO_MEASURE } from './FounderKpiRow';

const OVERVIEW_ENDPOINT = '/api/admin/overview';

const CARD_CLASS = 'rounded-2xl border border-border bg-card p-5';
const TABLE_WRAP_CLASS = 'max-w-full min-w-0 overflow-x-auto rounded-2xl border border-border';

const USD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const USAGE_COLUMN: Record<UsageDimension, string> = {
  plan: 'Plan',
  model: 'Model',
  provider: 'Provider',
  surface: 'Surface',
};

const USAGE_TITLE: Record<UsageDimension, string> = {
  plan: 'By plan',
  model: 'By model',
  provider: 'By provider',
  surface: 'By surface',
};

const CLIENT_TITLE: Record<ClientDimension, string> = {
  deviceClass: 'By device class',
  os: 'By operating system',
};

const CLIENT_COLUMN: Record<ClientDimension, string> = {
  deviceClass: 'Device class',
  os: 'Operating system',
};

const CLIENT_KEY_LABEL: Readonly<Record<string, string>> = {
  desktop: 'Desktop',
  mobile: 'Mobile',
  tablet: 'Tablet',
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
  ios: 'iOS',
  android: 'Android',
  chromeos: 'ChromeOS',
  unknown: 'Unknown',
};

function planLabel(plan: string): string {
  return isBillingPlanTier(plan) ? getBillingPlanPricing(plan).label : plan;
}

function rowLabel(dimension: UsageDimension, key: string): string {
  return dimension === 'plan' ? planLabel(key) : key;
}

/** A statistic's three answers: a measured value, nothing to measure, or a read that failed. */
function Stat<T>({
  label,
  kpi,
  main,
  sub,
}: {
  label: string;
  kpi: Kpi<T> | undefined;
  main: (value: T) => string;
  sub?: (value: T) => ReactNode;
}) {
  if (kpi === undefined) return null;
  return (
    <div role="group" aria-label={label} className={CARD_CLASS}>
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

function SectionHeading({ id, title, note }: { id: string; title: string; note: string }) {
  return (
    <div>
      <h2 id={id} className="text-h5">
        {title}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{note}</p>
    </div>
  );
}

function UsageTable({
  dimension,
  kpi,
}: {
  dimension: UsageDimension;
  kpi: Kpi<UsageBreakdown> | undefined;
}) {
  if (kpi === undefined) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{USAGE_TITLE[dimension]}</h3>
      {kpi.state !== 'value' ? (
        <p
          className={`text-sm ${kpi.state === 'unavailable' ? 'text-danger' : 'text-muted-foreground'}`}
        >
          {kpi.state === 'empty' ? NOTHING_TO_MEASURE : KPI_UNAVAILABLE}
        </p>
      ) : (
        <div className={TABLE_WRAP_CLASS}>
          <table className="w-full text-sm">
            <caption className="sr-only">Requests and people {USAGE_TITLE[dimension]}</caption>
            <thead className="bg-card text-start">
              <tr>
                <th scope="col" className="p-3 font-medium">
                  {USAGE_COLUMN[dimension]}
                </th>
                <th scope="col" className="p-3 text-end font-medium">
                  People
                </th>
                <th scope="col" className="p-3 text-end font-medium">
                  Requests
                </th>
              </tr>
            </thead>
            <tbody>
              {kpi.value.rows.map((row) => (
                <tr key={row.key} className="border-t border-border">
                  <td className="p-3">{rowLabel(dimension, row.key)}</td>
                  <td className="p-3 text-end tabular-nums">{formatCount(row.users)}</td>
                  <td className="p-3 text-end tabular-nums">{formatCount(row.requests)}</td>
                </tr>
              ))}
              <tr className="border-t border-border bg-card font-medium">
                <td className="p-3">All</td>
                <td className="p-3 text-end tabular-nums">{formatCount(kpi.value.totalUsers)}</td>
                <td className="p-3 text-end tabular-nums">
                  {formatCount(kpi.value.totalRequests)}
                </td>
              </tr>
            </tbody>
          </table>
          {kpi.value.truncated ? (
            <p className="border-t border-border p-3 text-sm text-muted-foreground">
              Largest groups only. The total row covers all of them.
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}

function ClientUsageTable({
  dimension,
  kpi,
}: {
  dimension: ClientDimension;
  kpi: Kpi<ClientBreakdown> | undefined;
}) {
  if (kpi === undefined) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{CLIENT_TITLE[dimension]}</h3>
      {kpi.state !== 'value' ? (
        <p
          className={`text-sm ${kpi.state === 'unavailable' ? 'text-danger' : 'text-muted-foreground'}`}
        >
          {kpi.state === 'empty' ? NOTHING_TO_MEASURE : KPI_UNAVAILABLE}
        </p>
      ) : (
        <div className={TABLE_WRAP_CLASS}>
          <table className="w-full text-sm">
            <caption className="sr-only">Events and people {CLIENT_TITLE[dimension]}</caption>
            <thead className="bg-card text-start">
              <tr>
                <th scope="col" className="p-3 font-medium">
                  {CLIENT_COLUMN[dimension]}
                </th>
                <th scope="col" className="p-3 text-end font-medium">
                  People
                </th>
                <th scope="col" className="p-3 text-end font-medium">
                  Events
                </th>
              </tr>
            </thead>
            <tbody>
              {kpi.value.rows.map((row) => (
                <tr key={row.key} className="border-t border-border">
                  <td className="p-3">{CLIENT_KEY_LABEL[row.key] ?? row.key}</td>
                  <td className="p-3 text-end tabular-nums">{formatCount(row.users)}</td>
                  <td className="p-3 text-end tabular-nums">{formatCount(row.events)}</td>
                </tr>
              ))}
              <tr className="border-t border-border bg-card font-medium">
                <td className="p-3">All</td>
                <td className="p-3 text-end tabular-nums">{formatCount(kpi.value.totalUsers)}</td>
                <td className="p-3 text-end tabular-nums">{formatCount(kpi.value.totalEvents)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function retentionCell(cell: { cohort: number; returned: number; rate: number | null }): string {
  return cell.rate === null
    ? NOTHING_TO_MEASURE
    : `${formatRate(cell.rate)} (${formatCount(cell.returned)} of ${formatCount(cell.cohort)})`;
}

function PeopleSection({ stats }: { stats: NonNullable<OverviewStats['people']> }) {
  const retention = stats.retention;
  return (
    <section aria-labelledby="overview-people-title" className="flex flex-col gap-4">
      <SectionHeading
        id="overview-people-title"
        title="Who uses it"
        note="Free and paid accounts, and who was active in the window."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Stat
          label="Accounts, free and paid"
          kpi={stats.accounts}
          main={(v) => `${formatCount(v.free)} free · ${formatCount(v.paid)} paid`}
          sub={(v) => `${formatCount(v.free + v.paid)} accounts`}
        />
        <Stat
          label="Active accounts, free and paid"
          kpi={stats.active}
          main={(v) => `${formatCount(v.free)} free · ${formatCount(v.paid)} paid`}
          sub={(v) => `${formatCount(v.free + v.paid)} active in the window`}
        />
      </div>
      {retention ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">Retention by plan</h3>
          {retention.state !== 'value' ? (
            <p
              className={`text-sm ${retention.state === 'unavailable' ? 'text-danger' : 'text-muted-foreground'}`}
            >
              {retention.state === 'empty' ? NOTHING_TO_MEASURE : KPI_UNAVAILABLE}
            </p>
          ) : (
            <div className={TABLE_WRAP_CLASS}>
              <table className="w-full min-w-[560px] text-sm">
                <caption className="sr-only">Accounts that came back, by plan</caption>
                <thead className="bg-card text-start">
                  <tr>
                    <th scope="col" className="p-3 font-medium">
                      Plan
                    </th>
                    <th scope="col" className="p-3 font-medium">
                      Day 1
                    </th>
                    <th scope="col" className="p-3 font-medium">
                      Day 7
                    </th>
                    <th scope="col" className="p-3 font-medium">
                      Day 30
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {retention.value.map((row) => (
                    <tr key={row.plan} className="border-t border-border">
                      <td className="p-3">{planLabel(row.plan)}</td>
                      <td className="p-3 tabular-nums">{retentionCell(row.d1)}</td>
                      <td className="p-3 tabular-nums">{retentionCell(row.d7)}</td>
                      <td className="p-3 tabular-nums">{retentionCell(row.d30)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="border-t border-border p-3 text-sm text-muted-foreground">
                One signup day per column, by the plan an account holds now.
              </p>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

function UsageSection({
  usage,
  clientUsage,
}: {
  usage: NonNullable<OverviewStats['usage']>;
  clientUsage: OverviewStats['clientUsage'];
}) {
  const dimensions = (Object.keys(USAGE_TITLE) as UsageDimension[]).filter(
    (dimension) => usage[dimension] !== undefined,
  );
  const clientDimensions = (Object.keys(CLIENT_TITLE) as ClientDimension[]).filter(
    (dimension) => clientUsage?.[dimension] !== undefined,
  );
  return (
    <section aria-labelledby="overview-usage-title" className="flex flex-col gap-4">
      <SectionHeading
        id="overview-usage-title"
        title="What they use"
        note="People and requests over the window. Infrastructure shares are not requests."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        {dimensions.map((dimension) => (
          <UsageTable key={dimension} dimension={dimension} kpi={usage[dimension]} />
        ))}
      </div>
      {clientDimensions.length > 0 ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            Device and operating system come from the request and can be set by the caller. They
            count events from accounts that allowed product analytics, and events recorded before
            they were stored or without a request read as Unknown.
          </p>
          <div className="grid gap-6 lg:grid-cols-2">
            {clientDimensions.map((dimension) => (
              <ClientUsageTable
                key={dimension}
                dimension={dimension}
                kpi={clientUsage?.[dimension]}
              />
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}

function MoneySection({
  money,
  view,
}: {
  money: NonNullable<OverviewStats['money']>;
  view: NonNullable<OverviewStats['moneyView']>;
}) {
  return (
    <section aria-labelledby="overview-money-title" className="flex flex-col gap-4">
      <SectionHeading
        id="overview-money-title"
        title="What it earns and costs"
        note="Revenue, provider cost and margin over the window."
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {view.revenue ? (
          <Stat
            label="Revenue"
            kpi={money}
            main={(v) => (v.revenueUsd == null ? NOTHING_TO_MEASURE : USD.format(v.revenueUsd))}
            sub={(v) =>
              v.grossMargin == null
                ? 'no margin without revenue'
                : `margin ${formatRate(v.grossMargin)}`
            }
          />
        ) : null}
        {view.providerCost ? (
          <Stat
            label="Provider cost"
            kpi={money}
            main={(v) =>
              v.providerCostUsd === undefined ? NOTHING_TO_MEASURE : USD.format(v.providerCostUsd)
            }
            sub={(v) =>
              v.creditsUsed === undefined ? '' : `${formatCreditAmount(v.creditsUsed)} used`
            }
          />
        ) : null}
      </div>
    </section>
  );
}

function BrokenSection({ broken }: { broken: NonNullable<OverviewStats['broken']> }) {
  return (
    <section aria-labelledby="overview-broken-title" className="flex flex-col gap-4">
      <SectionHeading
        id="overview-broken-title"
        title="What is broken"
        note={`Read ${formatDateTime(broken.generatedAt)}. Counts and provider names only.`}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Stat
          label="Tool failures, 24 hours"
          kpi={broken.tools}
          main={(v) => formatRate(v.rate)}
          sub={(v) => `${formatCount(v.failures)} of ${formatCount(v.calls)} calls`}
        />
        <Stat
          label="Routing breakers"
          kpi={broken.routing}
          main={(v) => {
            const attention = new Set([...v.open, ...v.halfOpen, ...v.degraded, ...v.unfunded]);
            return attention.size === 0
              ? 'All closed'
              : `${formatCount(attention.size)} not closed`;
          }}
          sub={(v) =>
            [
              v.open.length ? `open: ${v.open.join(', ')}` : '',
              v.halfOpen.length ? `half open: ${v.halfOpen.join(', ')}` : '',
              v.degraded.length ? `degraded: ${v.degraded.join(', ')}` : '',
              v.unfunded.length ? `out of funds: ${v.unfunded.join(', ')}` : '',
            ]
              .filter(Boolean)
              .join(' · ') || `${formatCount(v.providers)} providers`
          }
        />
        <Stat
          label="Failed background jobs"
          kpi={broken.jobs}
          main={(v) => formatCount(v.dead)}
          sub={(v) =>
            `${formatCount(v.stuck)} stuck · ${formatCount(v.queued)} queued · ${formatCount(v.running)} running`
          }
        />
        <Stat
          label="Queues and files"
          kpi={broken.services}
          main={(v) => `${formatCount(v.queues.queued)} queued`}
          sub={(v) =>
            [
              v.queues.oldestQueuedAt
                ? `oldest since ${formatDateTime(v.queues.oldestQueuedAt)}`
                : '',
              `browser failures ${formatRate(v.browser.failureRate)}`,
              `remote failures ${formatRate(v.remote.failureRate)}`,
              `files without text ${formatCount(v.files.withoutText)}`,
            ]
              .filter(Boolean)
              .join(' · ')
          }
        />
        <Stat
          label="Support queue"
          kpi={broken.support}
          main={(v) => `${formatCount(v.unresolvedTickets)} tickets`}
          sub={(v) => `${formatCount(v.newFeedback)} new feedback`}
        />
        <Stat
          label="Security, 24 hours"
          kpi={broken.security}
          main={(v) => `${formatCount(v.triggeredAlerts)} alerts`}
          sub={(v) =>
            `${formatCount(v.criticalEvents24h)} critical · ${formatCount(v.highSeverityEvents24h)} high`
          }
        />
      </div>
    </section>
  );
}

/**
 * The statistics the server opened to this role, one section each. A section the
 * server did not send is not drawn, so the panel never promises a number the role
 * cannot read. `hide` leaves out a section another panel on the same page already
 * covers.
 */
export default function OverviewStatsPanel({ hide = [] }: { hide?: readonly OverviewSection[] }) {
  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setStats(await requestJson<OverviewStats>(OVERVIEW_ENDPOINT));
    } catch (loadError) {
      setError(toUserMessage(loadError, 'Could not read the overview.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <p role="alert" className="text-sm text-danger">
        {error}
      </p>
    );
  }
  if (stats === null) {
    return (
      <div className={`${CARD_CLASS} flex items-center gap-3`}>
        <Spinner size="sm" />
        <span className="text-sm text-muted-foreground">Reading the overview…</span>
      </div>
    );
  }

  const shown = (section: OverviewSection) => !hide.includes(section);
  return (
    <div className="flex flex-col gap-8" aria-label="Overview statistics" role="region">
      {stats.people && shown('people') ? <PeopleSection stats={stats.people} /> : null}
      {stats.usage && shown('usage') ? (
        <UsageSection usage={stats.usage} clientUsage={stats.clientUsage} />
      ) : null}
      {stats.money && stats.moneyView && shown('money') ? (
        <MoneySection money={stats.money} view={stats.moneyView} />
      ) : null}
      {stats.broken && shown('broken') ? <BrokenSection broken={stats.broken} /> : null}
      <p className="text-sm text-muted-foreground">
        Read {formatDateTime(stats.generatedAt)}, over the last {stats.windowDays} days.
      </p>
    </div>
  );
}

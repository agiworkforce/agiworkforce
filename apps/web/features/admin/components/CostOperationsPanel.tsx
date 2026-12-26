'use client';

import { useCallback, useEffect, useState } from 'react';
import { MICROUSD_PER_CENT } from '@agiworkforce/types';
import { Spinner } from '@agiworkforce/ui';
import { toUserMessage } from '@/lib/user-error-message';
import { requestJson } from '@/shared/utils/request-json';
import type {
  CostLoopSuspect,
  CostRollupDimension,
  CostRollupRow,
} from '@/lib/services/cost-rollups';
import {
  formatCents,
  formatCount,
  formatDateTime,
  formatPercentPoints,
} from '../lib/operator-format';

const ENDPOINT = '/api/admin/cost-operations';

const DIMENSIONS = [
  'capability',
  'workload',
  'workspace',
  'day',
] as const satisfies readonly CostRollupDimension[];

const DAY_OPTIONS = [7, 30, 90] as const;
const DEFAULT_DAYS = 30;
const MS_PER_DAY = 86_400_000;

const CARD_CLASS = 'rounded-xl border border-border bg-card p-5';
const TABLE_WRAP_CLASS =
  'relative max-w-full min-w-0 overflow-x-auto rounded-xl border border-border';
const FIELD_CLASS =
  'rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-border';

/** A row as the route sends it: revenue is absent for a role that may not read it. */
type CostRow = Omit<CostRollupRow, 'customerValueMicrousd'> & {
  customerValueMicrousd?: number;
};

interface CostOperations {
  rollup: {
    from: string;
    to: string;
    dimension: CostRollupDimension;
    rows: CostRow[];
    totals: CostRow;
  };
  loopSuspects: CostLoopSuspect[];
}

function readReport(body: unknown): CostOperations | null {
  if (typeof body !== 'object' || body === null) return null;
  const { rollup, loopSuspects } = body as Partial<CostOperations>;
  if (!rollup || !Array.isArray(rollup.rows) || !Array.isArray(loopSuspects)) return null;
  return { rollup, loopSuspects };
}

const cents = (microusd: number | undefined) =>
  microusd === undefined ? undefined : formatCents(microusd / MICROUSD_PER_CENT);

/**
 * What the managed inference cost, grouped by capability, workload, workspace or
 * day, and the operations that look like a loop. Read only: nothing here changes
 * a setting. A role that may not read revenue gets the cost columns alone.
 */
export default function CostOperationsPanel() {
  const [report, setReport] = useState<CostOperations | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dimension, setDimension] = useState<CostRollupDimension>('capability');
  const [days, setDays] = useState<number>(DEFAULT_DAYS);

  const load = useCallback(async () => {
    setError(null);
    try {
      const to = new Date();
      const from = new Date(to.getTime() - days * MS_PER_DAY);
      const query = new URLSearchParams({
        group_by: dimension,
        from: from.toISOString(),
        to: to.toISOString(),
      });
      const read = readReport(await requestJson<unknown>(`${ENDPOINT}?${query.toString()}`));
      if (!read) {
        setError('Could not read the cost report.');
        return;
      }
      setReport(read);
    } catch (loadError) {
      setError(toUserMessage(loadError, 'Could not read the cost report.'));
    }
  }, [dimension, days]);

  useEffect(() => {
    void load();
  }, [load]);

  const showsRevenue = report?.rollup.totals.customerValueMicrousd !== undefined;

  return (
    <section aria-labelledby="cost-operations-title" className="flex flex-col gap-4">
      <div>
        <h2 id="cost-operations-title" className="text-h5">
          Cost operations
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Provider cost from the ledger, with what the response cache avoided, and the operations
          that repeat often enough to look like a loop.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1 text-sm text-muted-foreground">
          Group by
          <select
            value={dimension}
            onChange={(event) => setDimension(event.target.value as CostRollupDimension)}
            className={FIELD_CLASS}
          >
            {DIMENSIONS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted-foreground">
          Window
          <select
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
            className={FIELD_CLASS}
          >
            {DAY_OPTIONS.map((value) => (
              <option key={value} value={value}>
                Last {value} days
              </option>
            ))}
          </select>
        </label>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      {report === null && !error ? <Spinner /> : null}

      {report ? (
        <>
          <div className={TABLE_WRAP_CLASS}>
            <table className="w-full min-w-[720px] text-sm">
              <caption className="sr-only">
                Cost by {report.rollup.dimension}, {formatDateTime(report.rollup.from)} to{' '}
                {formatDateTime(report.rollup.to)}
              </caption>
              <thead className="bg-card text-start">
                <tr>
                  <th scope="col" className="p-3 font-medium capitalize">
                    {report.rollup.dimension}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    Events
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    Provider cost
                  </th>
                  {showsRevenue ? (
                    <th scope="col" className="p-3 font-medium">
                      Billed value
                    </th>
                  ) : null}
                  <th scope="col" className="p-3 font-medium">
                    Cache avoided
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    Cache savings
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.rollup.rows.length === 0 ? (
                  <tr>
                    <td className="p-3 text-muted-foreground" colSpan={showsRevenue ? 6 : 5}>
                      The ledger recorded no cost in this window.
                    </td>
                  </tr>
                ) : null}
                {[...report.rollup.rows, report.rollup.totals].map((row, index, rows) => (
                  <tr
                    key={`${row.key}:${index}`}
                    className={`border-t border-border ${index === rows.length - 1 ? 'font-medium' : ''}`}
                  >
                    <td className="p-3">{index === rows.length - 1 ? 'Total' : row.key}</td>
                    <td className="p-3 tabular-nums">{formatCount(row.events)}</td>
                    <td className="p-3 tabular-nums">{cents(row.providerCostMicrousd)}</td>
                    {showsRevenue ? (
                      <td className="p-3 tabular-nums">{cents(row.customerValueMicrousd)}</td>
                    ) : null}
                    <td className="p-3 tabular-nums">{cents(row.cacheAvoidedMicrousd)}</td>
                    <td className="p-3 tabular-nums">
                      {cents(row.cacheSavingsMicrousd)}
                      {row.cacheSavingsShare !== null
                        ? ` (${formatPercentPoints(row.cacheSavingsShare * 100)})`
                        : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className={CARD_CLASS}>
            <h3 className="text-h5">Possible loops</h3>
            {report.loopSuspects.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">
                No operation repeated often enough in the recent window to look like a loop.
              </p>
            ) : (
              <ul className="mt-2 flex flex-col divide-y divide-border">
                {report.loopSuspects.map((suspect) => (
                  <li key={`${suspect.scope}:${suspect.operationId}`} className="py-3 text-sm">
                    <p className="font-medium">
                      {suspect.scope} {suspect.operationId}
                    </p>
                    <p className="text-muted-foreground">
                      {formatCount(suspect.events)} events over{' '}
                      {formatCount(suspect.distinctMinutes)} minute(s),{' '}
                      {cents(suspect.spentMicrousd)} spent, {formatCount(suspect.deliveredEvents)}{' '}
                      delivered. First seen {formatDateTime(suspect.firstSeen)}, last seen{' '}
                      {formatDateTime(suspect.lastSeen)}.
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}

'use client';

import { useState } from 'react';
import type { AdArmDay, AdMetricsReport } from '@/lib/ads/operator';
import { formatCount, formatLatencyMs, formatRate } from '../lib/operator-format';
import { ACTION_CLASS } from '../lib/operator-styles';
import { ARM_LABEL, cohortLabel } from './ads-panel-model';

const CARD_CLASS = 'rounded-xl border border-border bg-card p-5';
const FIELD_CLASS =
  'rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-border';
const HEAD_CLASS = 'px-3 py-2 text-left text-sm font-medium text-muted-foreground';
const CELL_CLASS = 'px-3 py-2 text-sm tabular-nums';
const ARMS = ['control', 'ads'] as const;

const dash = (value: number | null, format: (input: number) => string): string =>
  value === null ? 'none' : format(value);

function DayRow({ day, arm, cell }: { day: string; arm: (typeof ARMS)[number]; cell: AdArmDay }) {
  return (
    <tr className="border-t border-border">
      <td className={CELL_CLASS}>{day}</td>
      <td className={CELL_CLASS}>{ARM_LABEL[arm]}</td>
      <td className={CELL_CLASS}>{dash(cell.exposedTurns, formatCount)}</td>
      <td className={CELL_CLASS}>{dash(cell.classifierCalls, formatCount)}</td>
      <td className={CELL_CLASS}>{dash(cell.adsShown, formatCount)}</td>
      <td className={CELL_CLASS}>{dash(cell.fillRate, formatRate)}</td>
      <td className={CELL_CLASS}>{dash(cell.impressions, formatCount)}</td>
      <td className={CELL_CLASS}>{dash(cell.clicks, formatCount)}</td>
      <td className={CELL_CLASS}>{dash(cell.hides, formatCount)}</td>
      <td className={CELL_CLASS}>{dash(cell.reports, formatCount)}</td>
      <td className={CELL_CLASS}>
        {dash(cell.latencyP50Ms, formatLatencyMs)} / {dash(cell.latencyP95Ms, formatLatencyMs)}
      </td>
      <td className={CELL_CLASS}>
        {dash(cell.errors, formatCount)} / {dash(cell.timeouts, formatCount)}
      </td>
    </tr>
  );
}

function Columns() {
  return (
    <tr>
      <th scope="col" className={HEAD_CLASS}>
        Day
      </th>
      <th scope="col" className={HEAD_CLASS}>
        Arm
      </th>
      <th scope="col" className={HEAD_CLASS}>
        Eligible turns
      </th>
      <th scope="col" className={HEAD_CLASS}>
        Classifier calls
      </th>
      <th scope="col" className={HEAD_CLASS}>
        Ads shown
      </th>
      <th scope="col" className={HEAD_CLASS}>
        Fill rate
      </th>
      <th scope="col" className={HEAD_CLASS}>
        Impressions
      </th>
      <th scope="col" className={HEAD_CLASS}>
        Clicks
      </th>
      <th scope="col" className={HEAD_CLASS}>
        Hides
      </th>
      <th scope="col" className={HEAD_CLASS}>
        Reports
      </th>
      <th scope="col" className={HEAD_CLASS}>
        Latency p50 / p95
      </th>
      <th scope="col" className={HEAD_CLASS}>
        Errors / timeouts
      </th>
    </tr>
  );
}

/**
 * Daily totals per arm for a chosen range. The totals carry no user: they are
 * counts, rates and latency percentiles the nightly rollup wrote, and the rates
 * of the range are worked out here from the summed counts.
 */
export default function AdsStatistics({
  range,
  totals,
  busy,
  onRange,
}: {
  range: { from: string; to: string };
  totals: AdMetricsReport | null;
  busy: boolean;
  onRange: (range: { from: string; to: string }) => void;
}) {
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const valid = from !== '' && to !== '' && from <= to;

  return (
    <section aria-label="Ads statistics" className={`${CARD_CLASS} flex flex-col gap-3`}>
      <div>
        <h3 className="text-base font-medium">Daily totals</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Totals per group, never a person. A day appears two days after it ends.
        </p>
      </div>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) onRange({ from, to });
        }}
      >
        <label className="flex flex-col gap-1 text-sm text-muted-foreground">
          From
          <input
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className={FIELD_CLASS}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted-foreground">
          To
          <input
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            className={FIELD_CLASS}
          />
        </label>
        <button type="submit" disabled={busy || !valid} className={ACTION_CLASS}>
          Show range
        </button>
      </form>

      {totals === null ? (
        <p role="alert" className="text-sm text-danger">
          The daily totals could not be read. The switches above are unaffected.
        </p>
      ) : totals.days.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No totals are recorded from {totals.from} to {totals.to}.
        </p>
      ) : (
        <>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[40rem] border-collapse">
              <caption className="sr-only">
                Totals per arm from {totals.from} to {totals.to}
              </caption>
              <thead>
                <tr>
                  <th scope="col" className={HEAD_CLASS}>
                    Arm
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    Eligible turns
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    Classifier calls
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    Ads shown
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    Fill rate
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    Calls per ad
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    Impressions
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    Clicks
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    Hides
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    Reports
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    Errors
                  </th>
                </tr>
              </thead>
              <tbody>
                {ARMS.map((arm) => {
                  const total = totals.totals[arm];
                  return (
                    <tr key={arm} className="border-t border-border">
                      <th scope="row" className={`${CELL_CLASS} text-left font-medium`}>
                        {ARM_LABEL[arm]}
                      </th>
                      <td className={CELL_CLASS}>{formatCount(total.exposedTurns)}</td>
                      <td className={CELL_CLASS}>{formatCount(total.classifierCalls)}</td>
                      <td className={CELL_CLASS}>{formatCount(total.adsShown)}</td>
                      <td className={CELL_CLASS}>{dash(total.fillRate, formatRate)}</td>
                      <td className={CELL_CLASS}>
                        {dash(total.classifierCallsPerAd, (value) => value.toFixed(2))}
                      </td>
                      <td className={CELL_CLASS}>{formatCount(total.impressions)}</td>
                      <td className={CELL_CLASS}>{formatCount(total.clicks)}</td>
                      <td className={CELL_CLASS}>{formatCount(total.hides)}</td>
                      <td className={CELL_CLASS}>{formatCount(total.reports)}</td>
                      <td className={CELL_CLASS}>{formatCount(total.errors)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[56rem] border-collapse">
              <caption className="sr-only">Each day, per arm</caption>
              <thead>
                <Columns />
              </thead>
              <tbody>
                {totals.days.flatMap((entry) =>
                  ARMS.map((arm) => (
                    <DayRow
                      key={`${entry.day}-${arm}`}
                      day={entry.day}
                      arm={arm}
                      cell={entry.arms[arm]}
                    />
                  )),
                )}
              </tbody>
            </table>
          </div>

          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[32rem] border-collapse">
              <caption className="sr-only">Return and upgrade comparison per arm</caption>
              <thead>
                <tr>
                  <th scope="col" className={HEAD_CLASS}>
                    Arm
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    Window
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    People measured
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    Came back
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    Upgraded
                  </th>
                </tr>
              </thead>
              <tbody>
                {ARMS.flatMap((arm) =>
                  totals.totals[arm].cohorts.map((cohort) => (
                    <tr key={`${arm}-${cohort.windowDays}`} className="border-t border-border">
                      <th scope="row" className={`${CELL_CLASS} text-left font-medium`}>
                        {ARM_LABEL[arm]}
                      </th>
                      <td className={CELL_CLASS}>{cohortLabel(cohort)}</td>
                      <td className={CELL_CLASS}>{formatCount(cohort.cohortSize)}</td>
                      <td className={CELL_CLASS}>
                        {formatCount(cohort.retained)} ({dash(cohort.retentionRate, formatRate)})
                      </td>
                      <td className={CELL_CLASS}>
                        {formatCount(cohort.upgraded)} ({dash(cohort.upgradeRate, formatRate)})
                      </td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
            {ARMS.every((arm) => totals.totals[arm].cohorts.length === 0) ? (
              <p className="mt-2 text-sm text-muted-foreground">
                No return or upgrade comparison is recorded for this range yet.
              </p>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}

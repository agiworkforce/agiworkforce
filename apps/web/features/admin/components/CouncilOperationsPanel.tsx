'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { MICROUSD_PER_CENT } from '@agiworkforce/types';
import type { CouncilFunction, CouncilHoldReason } from '@agiworkforce/cloud-contracts';
import {
  ADMIN_COUNCIL_PATH,
  AdminCouncilReplySchema,
  type AdminCouncilReply,
  type AdminCouncilReport,
  type COUNCIL_WRAP_UP_REASONS,
  type CouncilCallFailure,
} from '@agiworkforce/cloud-contracts/staff-console';
import { Spinner } from '@agiworkforce/ui';
import { toUserMessage } from '@/lib/user-error-message';
import { requestJson } from '@/shared/utils/request-json';
import {
  formatCents,
  formatCount,
  formatDateTime,
  formatDurationMs,
  formatRate,
  formatTokenCount,
  NOT_RECORDED,
} from '../lib/operator-format';

const DAY_OPTIONS = [7, 30, 90] as const;
const DEFAULT_DAYS = 30;
const MS_PER_DAY = 86_400_000;
const LOAD_FAILED = 'Could not read the council report.';

const CARD_CLASS = 'rounded-2xl border border-border bg-card p-5';
const TABLE_WRAP_CLASS = 'max-w-full min-w-0 overflow-x-auto rounded-2xl border border-border';
const FIELD_CLASS =
  'rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-foreground/40';
const LINK_CLASS = 'underline underline-offset-4 hover:text-foreground';

const FUNCTION_LABEL: Record<CouncilFunction, string> = {
  architect: 'Architect',
  challenger: 'Plan reviewer',
  specialist: 'Specialist',
  responder: 'Independent responder',
  reviewer: 'Reviewer',
  adjudicator: 'Final decision',
  verifier: 'Fact checker',
};

const WRAP_UP_LABEL: Record<(typeof COUNCIL_WRAP_UP_REASONS)[number], string> = {
  person: 'The person asked it to finish',
  spend_limit: "The council's own limit",
  usage_limit: "The account's usage",
  time_limit: 'The time limit',
  token_limit: 'The token limit',
};

const HOLD_LABEL: Record<CouncilHoldReason, string> = {
  person: 'Paused by the person',
  plan_approval: 'The plan waits for approval',
  spend_limit: "The council's own limit",
  usage_limit: "The account's usage",
  agent_paused: 'An agent is paused',
};

const FAILURE_LABEL: Record<CouncilCallFailure, string> = {
  busy: 'The provider was busy',
  timed_out: 'Took too long to answer',
  declined: 'The model declined',
  empty: 'Returned no answer',
  too_long: 'The input was too long for the model',
  unavailable: 'The model was not available',
  over_limit: "Not enough left of the council's limit",
  interrupted: 'Interrupted too many times',
  other: 'Another error',
};

/** Where each control lives for this viewer; one that is absent is named without a link. */
export interface CouncilControlLinks {
  killSwitches?: string;
  featureFlags?: string;
  settings?: string;
}

const CONSOLE_LINKS: CouncilControlLinks = {
  killSwitches: '#models',
  featureFlags: '#features',
  settings: '#operations',
};

const money = (microusd: number | null | undefined) =>
  formatCents(microusd == null ? null : microusd / MICROUSD_PER_CENT);

const tokens = (value: number | null) =>
  value === null ? NOT_RECORDED : formatTokenCount(Math.round(value));

function ControlLink({ href, children }: { href: string | undefined; children: ReactNode }) {
  return href ? (
    <a href={href} className={LINK_CLASS}>
      {children}
    </a>
  ) : (
    <>{children}</>
  );
}

function Metric({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      {sub ? <p className="mt-0.5 text-sm text-muted-foreground">{sub}</p> : null}
    </div>
  );
}

function Table({
  caption,
  columns,
  rows,
  empty,
}: {
  caption: string;
  columns: readonly string[];
  rows: readonly { key: string; cells: readonly string[] }[];
  empty?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <h3 className="text-h5">{caption}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className={TABLE_WRAP_CLASS}>
          <table className="w-full text-sm">
            <caption className="sr-only">{caption}</caption>
            <thead className="bg-card text-start">
              <tr>
                {columns.map((column) => (
                  <th key={column} scope="col" className="p-3 text-start font-medium">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className="border-t border-border">
                  {row.cells.map((cell, index) => (
                    <td key={columns[index]} className={index === 0 ? 'p-3' : 'p-3 tabular-nums'}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function functionRows({ cost, charges }: AdminCouncilReport) {
  return (cost?.byFunction ?? []).map((row) => ({
    key: row.function,
    cells: [
      FUNCTION_LABEL[row.function],
      formatCount(row.calls),
      formatRate(row.share),
      ...(charges
        ? [
            money(
              charges.byFunction.find((entry) => entry.function === row.function)?.chargeMicrousd ??
                0,
            ),
          ]
        : []),
    ],
  }));
}

function makerRows({ cost, charges }: AdminCouncilReport) {
  const makers = new Set([
    ...(cost?.byMaker ?? []).map((row) => row.maker),
    ...(charges?.byMaker ?? []).map((row) => row.maker),
  ]);
  return [...makers].map((maker) => ({
    key: maker,
    cells: [
      maker,
      money(cost?.byMaker.find((row) => row.maker === maker)?.providerCostMicrousd ?? 0),
      ...(charges
        ? [money(charges.byMaker.find((row) => row.maker === maker)?.chargeMicrousd ?? 0)]
        : []),
    ],
  }));
}

function Money({ report }: { report: AdminCouncilReport }) {
  const { cost, charges } = report;
  if (!cost) return null;
  return (
    <>
      <div className={CARD_CLASS}>
        <h3 className="text-h5">Cost</h3>
        <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Metric
            label="Provider cost"
            value={money(cost.providerCostMicrousd)}
            sub={`${money(cost.providerCostPerCouncilMicrousd)} per council started`}
          />
          {charges ? (
            <Metric
              label="Charged per council"
              value={money(charges.averageMicrousd)}
              sub={`Median ${money(charges.medianMicrousd)}, 95th percentile ${money(charges.p95Microusd)}`}
            />
          ) : null}
          <Metric
            label="Charged against the estimate"
            value={formatRate(cost.chargedOfEstimate)}
            sub={
              charges && cost.estimatedCouncils > 0
                ? `${money(charges.averageChargedWhereEstimatedMicrousd)} charged, ${money(charges.averageEstimatedMicrousd)} estimated`
                : `${formatCount(cost.estimatedCouncils)} councils with an estimate`
            }
          />
          <Metric
            label="Charged against the council's limit"
            value={formatRate(cost.chargedOfLimit)}
          />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Table
          caption="Cost by function"
          columns={['Function', 'Calls', 'Share charged', ...(charges ? ['Charged'] : [])]}
          rows={functionRows(report)}
          empty="No agent has finished a call in this window."
        />
        <Table
          caption="Cost by maker"
          columns={['Maker', 'Provider cost', ...(charges ? ['Charged'] : [])]}
          rows={makerRows(report)}
          empty="The ledger recorded no council cost in this window."
        />
      </div>
    </>
  );
}

function Report({ report }: { report: AdminCouncilReport }) {
  const { councils, workingTime, tokens: used, calls, stuck } = report;
  return (
    <>
      {stuck.councils > 0 ? (
        <p role="status" className="text-sm text-danger">
          Stuck now: {formatCount(stuck.councils)}. A worker should be driving each of these, and
          none has moved for {formatCount(stuck.afterMinutes)} minutes.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          No council is stuck: each running one has moved in the last{' '}
          {formatCount(stuck.afterMinutes)} minutes.
        </p>
      )}
      {councils.started === 0 ? (
        <p className="text-sm text-muted-foreground">No council was started in this window.</p>
      ) : (
        <>
          <div className={CARD_CLASS}>
            <p className="text-sm text-muted-foreground">
              Councils started {formatDateTime(report.from)} to {formatDateTime(report.to)}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Metric label="Started" value={formatCount(councils.started)} />
              <Metric
                label="Success rate"
                value={formatRate(councils.successRate)}
                sub="Completed, of those not stopped by the person"
              />
              <Metric label="Completed" value={formatCount(councils.completed)} />
              <Metric label="Partial" value={formatCount(councils.partial)} />
              <Metric label="Failed" value={formatCount(councils.failed)} />
              <Metric label="Cancelled" value={formatCount(councils.cancelled)} />
              <Metric label="Still running" value={formatCount(councils.running)} />
              <Metric label="Held" value={formatCount(councils.held)} />
            </div>
          </div>
          <div className={CARD_CLASS}>
            <h3 className="text-h5">Per finished council</h3>
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Metric
                label="Median working time"
                value={formatDurationMs(workingTime.medianMs)}
                sub={`95th percentile ${formatDurationMs(workingTime.p95Ms)}`}
              />
              <Metric
                label="Average input tokens"
                value={tokens(used.averageInput)}
                sub={`${tokens(used.averageCachedInput)} cached, ${formatRate(used.cachedInputShare)} of input`}
              />
              <Metric label="Average output tokens" value={tokens(used.averageOutput)} />
              <Metric
                label="Failed calls"
                value={formatCount(calls.failed)}
                sub={`${formatRate(calls.failureRate)} of ${formatCount(calls.finished)}, ${formatCount(calls.retries)} retries`}
              />
              <Metric
                label="Reused results"
                value={formatCount(calls.reused)}
                sub={`${formatRate(calls.reusedShare)} of results, with no model called`}
              />
            </div>
          </div>
          <Money report={report} />
          <div className="grid gap-4 lg:grid-cols-2">
            <Table
              caption="Finished early because of"
              columns={['Reason', 'Councils', 'Share of started']}
              rows={report.endedEarly.map((row) => ({
                key: row.reason,
                cells: [
                  WRAP_UP_LABEL[row.reason],
                  formatCount(row.councils),
                  formatRate(row.share),
                ],
              }))}
            />
            <Table
              caption="Held now because of"
              columns={['Reason', 'Councils', 'Share of started']}
              rows={report.waiting.map((row) => ({
                key: row.reason,
                cells: [HOLD_LABEL[row.reason], formatCount(row.councils), formatRate(row.share)],
              }))}
            />
          </div>
          <Table
            caption="Failed calls by provider"
            columns={['Provider', 'Reason', 'Calls']}
            rows={calls.failures.map((row) => ({
              key: `${row.provider}:${row.reason}`,
              cells: [row.provider, FAILURE_LABEL[row.reason], formatCount(row.calls)],
            }))}
            empty="No call failed in this window."
          />
        </>
      )}
    </>
  );
}

/**
 * How Council is doing across customer accounts. Read only: Council is turned off,
 * narrowed and tuned in the panels it links to. A role that may not read money is
 * sent, and shown, everything else.
 */
export default function CouncilOperationsPanel({
  links = CONSOLE_LINKS,
}: {
  links?: CouncilControlLinks;
}) {
  const [reply, setReply] = useState<AdminCouncilReply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState<number>(DEFAULT_DAYS);

  const load = useCallback(async () => {
    setError(null);
    try {
      const to = new Date();
      const from = new Date(to.getTime() - days * MS_PER_DAY);
      const query = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
      const read = AdminCouncilReplySchema.safeParse(
        await requestJson<unknown>(`${ADMIN_COUNCIL_PATH}?${query.toString()}`),
      );
      if (!read.success) {
        setError(LOAD_FAILED);
        return;
      }
      setReply(read.data);
    } catch (loadError) {
      setError(toUserMessage(loadError, LOAD_FAILED));
    }
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section aria-labelledby="council-operations-title" className="flex flex-col gap-4">
      <div>
        <h2 id="council-operations-title" className="text-h5">
          Council
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Turn it off in{' '}
          <ControlLink href={links.killSwitches}>Kill switches (can_use_council)</ControlLink>,
          narrow who has it with the{' '}
          <ControlLink href={links.featureFlags}>feature flag council.release</ControlLink>, and
          change its defaults in <ControlLink href={links.settings}>Settings, Council</ControlLink>.
        </p>
      </div>

      <label className="flex flex-col gap-1 self-start text-sm text-muted-foreground">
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

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      {reply === null && !error ? <Spinner /> : null}
      {reply?.available === false ? (
        <p className="text-sm text-muted-foreground">
          Not available yet: this database does not hold the council tables. The figures appear once
          the database is up to date.
        </p>
      ) : null}
      {reply?.available ? <Report report={reply} /> : null}
    </section>
  );
}

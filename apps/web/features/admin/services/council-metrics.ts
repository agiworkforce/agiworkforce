import 'server-only';

import {
  COUNCIL_CALL_FAILURES,
  COUNCIL_FUNCTIONS,
  COUNCIL_HOLD_REASONS,
  COUNCIL_WRAP_UP_REASONS,
  type AdminCouncilCharges,
  type AdminCouncilCost,
  type AdminCouncilReply,
  type AdminCouncilReport,
  type CouncilCallFailure,
  type CouncilFunction,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  getDeveloperLabel,
  getModelMetadataById,
  getModelRegistryFacts,
  getProviderDisplayLabel,
  TERMINAL_AGENT_TASK_STATES,
} from '@agiworkforce/types';

import { isMissingRelation } from '@/lib/ads/missing-relation';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  EXECUTOR_HELD_TASK_STATES,
  HUMAN_HELD_TASK_STATES,
} from '@/lib/services/cloud-agent-run-service';

import { countedAccount, platformAdminIds } from './stats-population';

const COUNCIL_TABLES = ['councils', 'council_agents', 'council_tasks'] as const;
const COUNCIL_WORKLOAD = 'council';
const STUCK_AFTER_MINUTES = 20;
const MS_PER_MINUTE = 60_000;
const UNKNOWN_MAKER = 'Unknown';

type SqlNumber = string | number | null | undefined;

/** Null for "nothing to measure", which a rate or a percentile must not read as zero. */
function toNumber(value: SqlNumber): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

const toCount = (value: SqlNumber): number => toNumber(value) ?? 0;

function share(part: number, whole: number): number | null {
  return whole > 0 ? Math.min(1, part / whole) : null;
}

const ratio = (part: number | null, whole: number | null): number | null =>
  part !== null && whole !== null && whole > 0 ? part / whole : null;

/** Tasks that reached an end of their own; a reused result called no model. */
const FINISHED_CALL = `t.reused_from is null and t.status in ('completed', 'failed', 'under_review')`;

/**
 * How each failure ends the sentence the engine stores for the person (`lib/council/run-task.ts`,
 * `model-call.ts`), which is the only record of why a call failed. A test holds the two together.
 */
export const COUNCIL_FAILURE_ENDINGS: ReadonlyArray<readonly [string, CouncilCallFailure]> = [
  ['is busy right now.', 'busy'],
  ['took too long to answer.', 'timed_out'],
  ['declined to answer this.', 'declined'],
  ['ran out of room before it answered.', 'empty'],
  ['returned an empty answer.', 'empty'],
  ['could not hold everything it was given.', 'too_long'],
  ['is not available right now.', 'unavailable'],
  ['There was not enough left of the limit for this.', 'over_limit'],
  ['This was interrupted too many times.', 'interrupted'],
];

const FAILURE_REASON = `case
            when t.status <> 'failed' or t.reused_from is not null then null
            ${COUNCIL_FAILURE_ENDINGS.map(([ending, reason]) => `when t.note like '%${ending}' then '${reason}'`).join('\n            ')}
            else 'other' end`;

// A run the stall sweep ended leaves its council without an outcome, so the run
// decides then. Without this it would count as still running for ever.
const COUNCIL_STATUS = `case
      when c.outcome is not null then c.outcome
      when r.state in ('completed', 'partial', 'cancelled') then r.state
      when r.state = any($4::text[]) then 'failed'
      when c.hold_reason is not null or r.state = any($5::text[]) then 'held'
      else 'running' end`;

const STARTED_IN_WINDOW = `c.created_at >= $1 and c.created_at < $2
        and ${countedAccount('c.user_id', '$3')}`;

const COUNTED_COUNCILS = `counted as (
     select c.run_id, c.active_ms, c.wrap_up, c.hold_reason, c.spend_limit_microusd,
            case when jsonb_typeof(c.estimate -> 'typicalMicrousd') = 'number'
                 then (c.estimate ->> 'typicalMicrousd')::numeric end as estimated,
            ${COUNCIL_STATUS} as status
       from public.councils c
       join public.cloud_agent_runs r on r.id = c.run_id
      where ${STARTED_IN_WINDOW}
   )`;

const SUMMARY_QUERY = `with ${COUNTED_COUNCILS},
   used as (
     select t.run_id, sum(t.input_tokens) as input, sum(t.output_tokens) as output,
            sum(t.cached_input_tokens) as cached, sum(t.charge_microusd) as charged
       from public.council_tasks t
       join counted on counted.run_id = t.run_id
      where t.reused_from is null
      group by t.run_id
   ),
   measured as (
     select counted.*, counted.status not in ('running', 'held') as ended,
            coalesce(used.input, 0) as input, coalesce(used.output, 0) as output,
            coalesce(used.cached, 0) as cached, coalesce(used.charged, 0) as charged
       from counted left join used on used.run_id = counted.run_id
   )
   select count(*) as started,
          count(*) filter (where status = 'completed') as completed,
          count(*) filter (where status = 'partial') as partial,
          count(*) filter (where status = 'failed') as failed,
          count(*) filter (where status = 'cancelled') as cancelled,
          count(*) filter (where status = 'running') as running,
          count(*) filter (where status = 'held') as held,
          percentile_cont(0.5) within group (order by active_ms) filter (where ended) as median_ms,
          percentile_cont(0.95) within group (order by active_ms) filter (where ended) as p95_ms,
          avg(input) filter (where ended) as average_input,
          avg(output) filter (where ended) as average_output,
          avg(cached) filter (where ended) as average_cached,
          avg(charged) filter (where ended) as average_charged,
          percentile_cont(0.5) within group (order by charged) filter (where ended) as median_charged,
          percentile_cont(0.95) within group (order by charged) filter (where ended) as p95_charged,
          avg(spend_limit_microusd) filter (where ended) as average_limit,
          count(estimated) filter (where ended) as estimated_councils,
          avg(estimated) filter (where ended) as average_estimated,
          avg(charged) filter (where ended and estimated is not null) as average_charged_estimated
     from measured`;

const LIMITS_QUERY = `with ${COUNTED_COUNCILS}
   select 'ended_early' as kind, wrap_up as reason, count(*) as councils
     from counted where wrap_up is not null group by wrap_up
   union all
   select 'waiting' as kind, hold_reason as reason, count(*) as councils
     from counted where status = 'held' and hold_reason is not null group by hold_reason`;

const CALLS_QUERY = `select a.function, a.model, t.served_provider as provider,
          ${FAILURE_REASON} as failure,
          count(*) filter (where ${FINISHED_CALL}) as finished,
          count(*) filter (where t.reused_from is not null) as reused,
          coalesce(sum(t.attempt - 1) filter (where t.reused_from is null), 0) as retries,
          coalesce(sum(t.charge_microusd) filter (where t.reused_from is null), 0) as charged
     from public.council_tasks t
     join public.council_agents a on a.id = t.agent_id
     join public.councils c on c.run_id = t.run_id
    where ${STARTED_IN_WINDOW}
    group by 1, 2, 3, 4`;

const PROVIDER_COST_QUERY = `select e.model, e.provider,
          coalesce(sum(e.provider_estimated_cost_microusd), 0) as cost
     from public.provider_cost_events e
    where e.occurred_at >= $1 and e.occurred_at < $2
      and ${countedAccount('e.user_id', '$3')}
      and e.workload = $4
    group by 1, 2`;

const STUCK_QUERY = `select count(*) as councils
     from public.councils c
     join public.cloud_agent_runs r on r.id = c.run_id
    where r.state = any($2::text[]) and r.updated_at < $3 and c.updated_at < $3
      and not exists (
        select 1 from public.council_tasks t where t.run_id = c.run_id and t.updated_at >= $3)
      and ${countedAccount('c.user_id', '$1')}`;

type SummaryRow = Record<
  | 'started'
  | 'completed'
  | 'partial'
  | 'failed'
  | 'cancelled'
  | 'running'
  | 'held'
  | 'median_ms'
  | 'p95_ms'
  | 'average_input'
  | 'average_output'
  | 'average_cached'
  | 'average_charged'
  | 'median_charged'
  | 'p95_charged'
  | 'average_limit'
  | 'estimated_councils'
  | 'average_estimated'
  | 'average_charged_estimated',
  SqlNumber
>;

interface LimitRow extends Record<string, unknown> {
  kind: string;
  reason: string;
  councils: SqlNumber;
}

interface CallRow extends Record<string, unknown> {
  function: string;
  model: string;
  provider: string | null;
  failure: string | null;
  finished: SqlNumber;
  reused: SqlNumber;
  retries: SqlNumber;
  charged: SqlNumber;
}

interface CostRow extends Record<string, unknown> {
  model: string | null;
  provider: string | null;
  cost: SqlNumber;
}

function makerOf(model: string | null, provider: string | null): string {
  const developer = model ? getModelRegistryFacts(model)?.developer : undefined;
  if (developer) return getDeveloperLabel(developer);
  return provider ? getProviderDisplayLabel(provider) : UNKNOWN_MAKER;
}

/** A call that failed before a route served it is filed under the provider its model names. */
function providerOf(row: CallRow): string {
  const provider = row.provider ?? getModelMetadataById(row.model)?.provider;
  return provider ? getProviderDisplayLabel(provider) : UNKNOWN_MAKER;
}

function add<K>(totals: Map<K, number>, key: K, amount: number): void {
  totals.set(key, (totals.get(key) ?? 0) + amount);
}

const largestFirst = <K>(totals: Map<K, number>): [K, number][] =>
  [...totals].filter(([, amount]) => amount > 0).sort(([, a], [, b]) => b - a);

function limitRows<Reason extends string>(
  reasons: readonly Reason[],
  kind: string,
  rows: readonly LimitRow[],
  started: number,
) {
  return reasons.map((reason) => {
    const councils = toCount(
      rows.find((row) => row.kind === kind && row.reason === reason)?.councils,
    );
    return { reason, councils, share: share(councils, started) };
  });
}

function summarizeCalls(rows: readonly CallRow[]): AdminCouncilReport['calls'] {
  const sum = (field: 'finished' | 'reused' | 'retries') =>
    rows.reduce((total, row) => total + toCount(row[field]), 0);
  const finished = sum('finished');
  const reused = sum('reused');
  const failures = new Map<string, Map<CouncilCallFailure, number>>();
  let failed = 0;
  for (const row of rows) {
    const reason = COUNCIL_CALL_FAILURES.find((known) => known === row.failure);
    if (!reason) continue;
    const provider = providerOf(row);
    const reasons = failures.get(provider) ?? new Map<CouncilCallFailure, number>();
    add(reasons, reason, toCount(row.finished));
    failures.set(provider, reasons);
    failed += toCount(row.finished);
  }
  return {
    finished,
    failed,
    failureRate: share(failed, finished),
    retries: sum('retries'),
    failures: [...failures]
      .flatMap(([provider, reasons]) =>
        [...reasons].map(([reason, calls]) => ({ provider, reason, calls })),
      )
      .sort((a, b) => b.calls - a.calls || a.provider.localeCompare(b.provider)),
    reused,
    reusedShare: share(reused, finished + reused),
  };
}

function summarizeMoney(
  summary: SummaryRow | undefined,
  calls: readonly CallRow[],
  costs: readonly CostRow[],
): { cost: AdminCouncilCost; charges: AdminCouncilCharges } {
  const chargedByFunction = new Map<CouncilFunction, number>();
  const callsByFunction = new Map<CouncilFunction, number>();
  const chargedByMaker = new Map<string, number>();
  for (const row of calls) {
    const fn = COUNCIL_FUNCTIONS.find((known) => known === row.function);
    if (!fn) continue;
    add(callsByFunction, fn, toCount(row.finished));
    add(chargedByFunction, fn, toCount(row.charged));
    add(chargedByMaker, makerOf(row.model, row.provider), toCount(row.charged));
  }
  const costByMaker = new Map<string, number>();
  for (const row of costs) add(costByMaker, makerOf(row.model, row.provider), toCount(row.cost));

  const charged = [...chargedByFunction.values()].reduce((total, amount) => total + amount, 0);
  const providerCost = [...costByMaker.values()].reduce((total, amount) => total + amount, 0);
  const averageCharged = toNumber(summary?.average_charged);
  const averageEstimated = toNumber(summary?.average_estimated);
  const chargedWhereEstimated = toNumber(summary?.average_charged_estimated);

  return {
    cost: {
      providerCostMicrousd: providerCost,
      providerCostPerCouncilMicrousd: ratio(providerCost, toCount(summary?.started)),
      chargedOfEstimate: ratio(chargedWhereEstimated, averageEstimated),
      estimatedCouncils: toCount(summary?.estimated_councils),
      chargedOfLimit: ratio(averageCharged, toNumber(summary?.average_limit)),
      byFunction: COUNCIL_FUNCTIONS.filter((fn) => (callsByFunction.get(fn) ?? 0) > 0)
        .map((fn) => ({
          function: fn,
          calls: callsByFunction.get(fn) ?? 0,
          share: share(chargedByFunction.get(fn) ?? 0, charged),
        }))
        .sort((a, b) => (b.share ?? 0) - (a.share ?? 0)),
      byMaker: largestFirst(costByMaker).map(([maker, providerCostMicrousd]) => ({
        maker,
        providerCostMicrousd,
      })),
    },
    charges: {
      averageMicrousd: averageCharged,
      medianMicrousd: toNumber(summary?.median_charged),
      p95Microusd: toNumber(summary?.p95_charged),
      averageEstimatedMicrousd: averageEstimated,
      averageChargedWhereEstimatedMicrousd: chargedWhereEstimated,
      byFunction: largestFirst(chargedByFunction).map(([fn, chargeMicrousd]) => ({
        function: fn,
        chargeMicrousd,
      })),
      byMaker: largestFirst(chargedByMaker).map(([maker, chargeMicrousd]) => ({
        maker,
        chargeMicrousd,
      })),
    },
  };
}

/**
 * How Council is doing for customer accounts, from the rows a council already writes.
 * Every figure is a count, a rate, an average or a percentile over many councils. The
 * statements never return a question, an answer, a message, a task's note or an account id.
 *
 * A council belongs to the window it started in. The stuck count is the state now. A
 * database without the council tables answers `available: false`, so the console can say
 * so instead of failing.
 */
export async function readCouncilReport(input: {
  from: Date;
  to: Date;
  now?: Date;
  db?: DatabaseAdapter;
}): Promise<AdminCouncilReply> {
  const db = input.db ?? getNeonDb();
  const adminIds = platformAdminIds();
  const window = [input.from, input.to, adminIds];
  const states = [[...TERMINAL_AGENT_TASK_STATES], [...HUMAN_HELD_TASK_STATES]];
  const stuckBefore = new Date(
    (input.now ?? new Date()).getTime() - STUCK_AFTER_MINUTES * MS_PER_MINUTE,
  );

  try {
    const [summaries, limits, calls, costs, stuck] = await Promise.all([
      db.query<SummaryRow>(SUMMARY_QUERY, [...window, ...states]),
      db.query<LimitRow>(LIMITS_QUERY, [...window, ...states]),
      db.query<CallRow>(CALLS_QUERY, window),
      db.query<CostRow>(PROVIDER_COST_QUERY, [...window, COUNCIL_WORKLOAD]),
      db.query<{ councils: SqlNumber }>(STUCK_QUERY, [
        adminIds,
        [...EXECUTOR_HELD_TASK_STATES],
        stuckBefore,
      ]),
    ]);
    const summary = summaries[0];
    const started = toCount(summary?.started);
    const completed = toCount(summary?.completed);
    const partial = toCount(summary?.partial);
    const failed = toCount(summary?.failed);
    const averageInput = toNumber(summary?.average_input);
    const averageCachedInput = toNumber(summary?.average_cached);
    return {
      available: true,
      from: input.from.toISOString(),
      to: input.to.toISOString(),
      councils: {
        started,
        completed,
        partial,
        failed,
        cancelled: toCount(summary?.cancelled),
        running: toCount(summary?.running),
        held: toCount(summary?.held),
        successRate: share(completed, completed + partial + failed),
      },
      workingTime: { medianMs: toNumber(summary?.median_ms), p95Ms: toNumber(summary?.p95_ms) },
      tokens: {
        averageInput,
        averageOutput: toNumber(summary?.average_output),
        averageCachedInput,
        cachedInputShare: share(averageCachedInput ?? 0, averageInput ?? 0),
      },
      endedEarly: limitRows(COUNCIL_WRAP_UP_REASONS, 'ended_early', limits, started),
      waiting: limitRows(COUNCIL_HOLD_REASONS, 'waiting', limits, started),
      calls: summarizeCalls(calls),
      stuck: { councils: toCount(stuck[0]?.councils), afterMinutes: STUCK_AFTER_MINUTES },
      ...summarizeMoney(summary, calls, costs),
    };
  } catch (error) {
    if (COUNCIL_TABLES.some((table) => isMissingRelation(error, table))) {
      return { available: false };
    }
    throw error;
  }
}

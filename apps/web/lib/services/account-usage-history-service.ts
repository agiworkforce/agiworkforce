import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  ACCOUNT_USAGE_HISTORY_GRANULARITIES,
  creditsFromMicrousd,
  rateCardUsageLabel,
  type AccountUsageBreakdownRow,
  type AccountUsageHistoryGranularity,
  type AccountUsageHistoryResponse,
  type AccountUsageTotals,
  type ManagedUsageTurnCost,
  type MonthlyImageUsage,
} from '@agiworkforce/types';

import { mergeRowsByLabel, usageSubjectLabel } from '@/lib/billing/usage-labels';
import {
  BREAKDOWN_LIMIT,
  OUT_TOKENS,
  SETTLED,
  TOKENS,
  UNSETTLED,
  num,
  toFreshness,
  toIsoOrNull,
  type FreshnessRow,
} from '@/lib/services/usage-aggregation';
import type { UsageWorkload } from '@/lib/billing/usage-attribution';
import {
  creditFundedCostSql,
  planSharePercent,
  readPlanWeeklyBudgetMicrousd,
} from '@/lib/services/usage-funding';

export type UsageHistoryGranularity = AccountUsageHistoryGranularity;

const USAGE_HISTORY_PERIOD_COUNT: Readonly<Record<UsageHistoryGranularity, number>> = {
  day: 30,
  week: 12,
  month: 12,
};

export const USAGE_EXPORT_ROW_LIMIT = 10_000;

export function resolveUsageHistoryGranularity(value: string | null): UsageHistoryGranularity {
  return ACCOUNT_USAGE_HISTORY_GRANULARITIES.includes(value as UsageHistoryGranularity)
    ? (value as UsageHistoryGranularity)
    : 'day';
}

export function usageHistoryWindowStart(
  granularity: UsageHistoryGranularity,
  now: Date = new Date(),
): Date {
  const periods = USAGE_HISTORY_PERIOD_COUNT[granularity] - 1;
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const day = now.getUTCDate();
  if (granularity === 'month') return new Date(Date.UTC(year, month - periods, 1));
  if (granularity === 'week') {
    const sinceMonday = (now.getUTCDay() + 6) % 7;
    return new Date(Date.UTC(year, month, day - sinceMonday - periods * 7));
  }
  return new Date(Date.UTC(year, month, day - periods));
}

export interface AccountUsageRecord {
  requestId: string;
  createdAt: string;
  finalizedAt: string | null;
  workload: string | null;
  operation: string | null;
  model: string;
  projectId: string | null;
  projectName: string | null;
  inputTokens: number;
  outputTokens: number;
  /** Credits that bought or given credits paid for; 0 for a request the plan paid for. */
  credits: number;
  funding: 'plan' | 'credits';
}

interface CreditAggregateRow {
  key: string | null;
  label?: string | null;
  requests: string | number | null;
  input_tokens: string | number | null;
  output_tokens: string | number | null;
  cost_microusd: string | number | null;
}

interface PeriodRow {
  period: string | Date;
  requests: string | number | null;
  cost_microusd: string | number | null;
}

interface RecordRow {
  id: string;
  created_at: string | Date;
  finalized_at: string | Date | null;
  workload: string | null;
  operation: string | null;
  model: string;
  project_id: string | null;
  project_name: string | null;
  input_tokens: string | number | null;
  output_tokens: string | number | null;
  cost_microusd: string | number | null;
  is_overage: boolean | null;
}

const OWN_SETTLED_ROWS = `
   from public.managed_usage_requests
  where user_id = $1
    and ${SETTLED}
    and created_at >= $2
    and created_at < $3`;

/**
 * The `usage.type` of calls a chat makes on its own beside a message the person
 * sent. Their cost and tokens are in every sum; they are no request the person made.
 */
export const OWN_WORK_TYPES = [
  'conversation_title',
  'follow_up_suggestions',
  'memory_extraction',
  'context_compaction',
] as const;

const OWN_WORK_LIST = `array[${OWN_WORK_TYPES.map((type) => `'${type}'`).join(', ')}]`;
const IS_REQUEST = `coalesce(usage->>'type', '') <> all (${OWN_WORK_LIST})`;
const REQUESTS = `count(*) filter (where ${IS_REQUEST})::int as requests`;

/**
 * Credits are summed only where credits paid (see `creditFundedCostSql`): a
 * plan's spending in credits would state the plan's allowance.
 */
const SUMS = `${REQUESTS},
            sum(${TOKENS})::bigint as input_tokens,
            sum(${OUT_TOKENS})::bigint as output_tokens,
            sum(${creditFundedCostSql()})::bigint as cost_microusd`;

function toTotals(row: CreditAggregateRow | undefined): AccountUsageTotals {
  return {
    requests: num(row?.requests),
    inputTokens: num(row?.input_tokens),
    outputTokens: num(row?.output_tokens),
    credits: creditsFromMicrousd(num(row?.cost_microusd)),
  };
}

function toBreakdownRow(row: CreditAggregateRow): AccountUsageBreakdownRow {
  return {
    key: row.key ?? 'unknown',
    label: row.label ?? rateCardUsageLabel(row.key),
    ...toTotals(row),
  };
}

function holdsUsage(row: { requests: number; credits: number }): boolean {
  return row.requests > 0 || row.credits > 0;
}

interface WorkloadScope {
  workload: UsageWorkload | null;
}

function workloadClause(scope: WorkloadScope, index: number): string {
  return scope.workload ? `\n    and usage->>'workload' = $${index}::text` : '';
}

function workloadParams(scope: WorkloadScope): string[] {
  return scope.workload ? [scope.workload] : [];
}

async function aggregateBy(
  db: DatabaseAdapter,
  userId: string,
  window: { from: string; to: string },
  keyExpression: string,
  scope: WorkloadScope,
): Promise<AccountUsageBreakdownRow[]> {
  const rows = await db.query<CreditAggregateRow>(
    `select ${keyExpression} as key,
            ${SUMS}
     ${OWN_SETTLED_ROWS}${workloadClause(scope, 4)}
    group by 1
    order by cost_microusd desc, requests desc
    limit ${BREAKDOWN_LIMIT}`,
    [userId, window.from, window.to, ...workloadParams(scope)],
  );
  return rows.map(toBreakdownRow).filter(holdsUsage);
}

function labelAndMergeModelRows(rows: AccountUsageBreakdownRow[]): AccountUsageBreakdownRow[] {
  return mergeRowsByLabel(
    rows.map((row) => ({ ...row, label: usageSubjectLabel(row.key) })),
    (into, row) => ({
      ...into,
      requests: into.requests + row.requests,
      inputTokens: into.inputTokens + row.inputTokens,
      outputTokens: into.outputTokens + row.outputTokens,
      credits: into.credits + row.credits,
    }),
  );
}

async function aggregateByProject(
  db: DatabaseAdapter,
  userId: string,
  window: { from: string; to: string },
  scope: WorkloadScope,
): Promise<AccountUsageBreakdownRow[]> {
  const rows = await db.query<CreditAggregateRow>(
    `select own.project_id as key,
            max(project.name) as label,
            count(*) filter (where own.is_request)::int as requests,
            sum(own.input_tokens)::bigint as input_tokens,
            sum(own.output_tokens)::bigint as output_tokens,
            sum(own.cost_microusd)::bigint as cost_microusd
       from (
         select usage->>'projectId' as project_id,
                organization_id,
                ${IS_REQUEST} as is_request,
                ${TOKENS} as input_tokens,
                ${OUT_TOKENS} as output_tokens,
                ${creditFundedCostSql()} as cost_microusd
         ${OWN_SETTLED_ROWS}${workloadClause(scope, 4)}
            and usage->>'projectId' is not null
       ) own
       left join public.user_projects project
         on project.id::text = own.project_id
        and project.organization_id is not distinct from own.organization_id
      group by own.project_id
      order by cost_microusd desc, requests desc
      limit ${BREAKDOWN_LIMIT}`,
    [userId, window.from, window.to, ...workloadParams(scope)],
  );
  return rows.map(toBreakdownRow).filter(holdsUsage);
}

export async function readAccountUsageHistory(
  db: DatabaseAdapter,
  userId: string,
  window: { from: string; to: string },
  granularity: UsageHistoryGranularity = 'day',
  scope: WorkloadScope = { workload: null },
): Promise<AccountUsageHistoryResponse> {
  const params = [userId, window.from, window.to, ...workloadParams(scope)];
  const ownRows = `${OWN_SETTLED_ROWS}${workloadClause(scope, 4)}`;

  const [totalsRows, periodRows, byWorkload, byModel, byProject, freshnessRows] = await Promise.all(
    [
      db.query<CreditAggregateRow>(`select null as key, ${SUMS} ${ownRows}`, params),
      db.query<PeriodRow>(
        `select date_trunc($4::text, created_at, 'UTC') as period,
                ${REQUESTS},
                sum(${creditFundedCostSql()})::bigint as cost_microusd
         ${OWN_SETTLED_ROWS}${workloadClause(scope, 5)}
        group by 1
        order by 1 asc`,
        [userId, window.from, window.to, granularity, ...workloadParams(scope)],
      ),
      aggregateBy(db, userId, window, `usage->>'workload'`, scope),
      aggregateBy(db, userId, window, 'model', scope).then(labelAndMergeModelRows),
      aggregateByProject(db, userId, window, scope),
      db.query<FreshnessRow>(
        `select max(created_at) filter (where ${SETTLED}) as latest_activity_at,
                count(*) filter (where ${UNSETTLED})::int as unsettled_requests
           from public.managed_usage_requests
          where user_id = $1
            and created_at >= $2
            and created_at < $3${workloadClause(scope, 4)}`,
        params,
      ),
    ],
  );

  return {
    userId,
    from: window.from,
    to: window.to,
    granularity,
    totals: toTotals(totalsRows[0]),
    periods: periodRows
      .map((row) => ({
        start: toIsoOrNull(row.period) ?? String(row.period),
        requests: num(row.requests),
        credits: creditsFromMicrousd(num(row.cost_microusd)),
      }))
      .filter(holdsUsage),
    byWorkload,
    byModel,
    byProject,
    freshness: toFreshness(freshnessRows[0]),
  };
}

export async function readAccountUsageRecords(
  db: DatabaseAdapter,
  userId: string,
  window: { from: string; to: string },
  options: { requestId?: string; limit?: number } = {},
): Promise<AccountUsageRecord[]> {
  const limit = Math.min(options.limit ?? USAGE_EXPORT_ROW_LIMIT, USAGE_EXPORT_ROW_LIMIT);
  const rows = await db.query<RecordRow>(
    `select own.*, project.name as project_name
       from (
         select id::text as id,
                organization_id,
                created_at,
                finalized_at,
                usage->>'workload' as workload,
                coalesce(usage->>'operation', case when usage->>'type' = any (${OWN_WORK_LIST}) then usage->>'type' end) as operation,
                model,
                usage->>'projectId' as project_id,
                ${TOKENS} as input_tokens,
                ${OUT_TOKENS} as output_tokens,
                ${creditFundedCostSql()} as cost_microusd,
                is_overage
         ${OWN_SETTLED_ROWS}
            and ($4::text is null or id::text = $4::text)
          order by created_at desc
          limit ${limit}
       ) own
       left join public.user_projects project
         on project.id::text = own.project_id
        and project.organization_id is not distinct from own.organization_id
      order by own.created_at desc`,
    [userId, window.from, window.to, options.requestId ?? null],
  );
  return rows.map((row) => ({
    requestId: row.id,
    createdAt: toIsoOrNull(row.created_at) ?? String(row.created_at),
    finalizedAt: toIsoOrNull(row.finalized_at),
    workload: row.workload,
    operation: row.operation,
    model: row.model,
    projectId: row.project_id,
    projectName: row.project_name,
    inputTokens: num(row.input_tokens),
    outputTokens: num(row.output_tokens),
    credits: creditsFromMicrousd(num(row.cost_microusd)),
    funding: row.is_overage === true ? 'credits' : 'plan',
  }));
}

export async function readMonthlyImageUsage(
  db: DatabaseAdapter,
  userId: string,
): Promise<MonthlyImageUsage> {
  const rows = await db.query<{
    images: string | number | null;
    requests: string | number | null;
    cost_microusd: string | number | null;
  }>(
    `select coalesce(sum(
              case when usage->>'outputCount' ~ '^[0-9]+$'
                   then (usage->>'outputCount')::int else 0 end
            ), 0)::int as images,
            count(*)::int as requests,
            coalesce(sum(${creditFundedCostSql()}), 0)::bigint as cost_microusd
       from public.managed_usage_requests
      where user_id = $1
        and ${SETTLED}
        and usage->>'operation' = 'image'
        and created_at >= date_trunc('month', now())`,
    [userId],
  );
  const row = rows[0];
  return {
    images: num(row?.images),
    requests: num(row?.requests),
    credits: creditsFromMicrousd(num(row?.cost_microusd)),
  };
}

const SETTLED_TURN_STATUSES: ReadonlySet<string> = new Set(['completed', 'released', 'declined']);

export async function readManagedUsageTurnCost(
  db: DatabaseAdapter,
  userId: string,
  requestId: string,
): Promise<ManagedUsageTurnCost | null> {
  const [row] = await db.query<{
    status: string;
    cost_microusd: string | number | null;
    is_overage: boolean | null;
  }>(
    `select status, actual_cost_microusd as cost_microusd, is_overage
       from public.managed_usage_requests
      where user_id = $1
        and idempotency_key = $2
      limit 1`,
    [userId, requestId],
  );
  if (!row) return null;
  if (!SETTLED_TURN_STATUSES.has(row.status)) {
    return { requestId, status: 'pending', credits: null };
  }
  const costMicrousd = num(row.cost_microusd);
  if (row.is_overage === true) {
    return {
      requestId,
      status: 'settled',
      credits: creditsFromMicrousd(costMicrousd),
      funding: 'credits',
    };
  }
  // The plan paid: a share of its week, never its cost in credits.
  const share =
    costMicrousd > 0
      ? planSharePercent(costMicrousd, await readPlanWeeklyBudgetMicrousd(db, userId))
      : null;
  return {
    requestId,
    status: 'settled',
    credits: 0,
    funding: 'plan',
    ...(share === null ? {} : { planSharePercent: share }),
  };
}

import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { creditsFromMicrousd } from '@agiworkforce/types';

import type { UsageWorkload } from '@/lib/billing/usage-attribution';
import {
  BREAKDOWN_LIMIT,
  COST_MICROUSD,
  OUT_TOKENS,
  REQUESTS,
  SETTLED,
  TOKENS,
  UNSETTLED,
  holdsUsage,
  num,
  toDays,
  toFreshness,
  toOmitted,
  toRow,
  toTotals,
  type AggregateRow,
  type DayRow,
  type FreshnessRow,
  type UsageBreakdownOmitted,
  type UsageBreakdownRow,
  type UsageDayRow,
  type UsageFreshness,
  type UsageTotals,
} from '@/lib/services/usage-aggregation';

/**
 * Workspace usage, read from `managed_usage_requests`.
 *
 * NOT from `organization_usage_ledger`, which is the table this looks like it
 * should use. Nothing writes to that table, only account erasure and financial
 * retention reference it, so a dashboard built on it would report zero forever
 * while looking authoritative. `managed_usage_requests` is where a managed turn
 * actually lands.
 *
 * WHAT IS DELIBERATELY NOT HERE: prompts, completions, conversation titles, or
 * anything a member typed. An administrator gets spend and volume, which is
 * operational insight they need to run a budget. Reading what their staff asked
 * the model is a different power and this surface must not become a way to
 * acquire it.
 *
 * `gross_margin_usd` on the ledger is OUR margin, not the customer's cost. If
 * this ever does read that table, those columns stay out of the response.
 */

export interface WorkloadSessionUsage {
  workload: UsageWorkload;
  sessions: number;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  credits: number;
}

export interface OrganizationMemberActivity {
  active: number;
  seatsInUse: number | null;
}

export interface OrganizationUsageOmitted {
  byMember: UsageBreakdownOmitted;
  byModel: UsageBreakdownOmitted;
  byProvider: UsageBreakdownOmitted;
  byWorkload: UsageBreakdownOmitted;
  byProject: UsageBreakdownOmitted;
}

export interface OrganizationUsage {
  organizationId: string;
  from: string;
  to: string;
  totals: UsageTotals;
  members: OrganizationMemberActivity;
  byMember: UsageBreakdownRow[];
  byModel: UsageBreakdownRow[];
  byProvider: UsageBreakdownRow[];
  byWorkload: UsageBreakdownRow[];
  byProject: UsageBreakdownRow[];
  omitted: OrganizationUsageOmitted;
  workSessions: WorkloadSessionUsage;
  codeSessions: WorkloadSessionUsage;
  daily: UsageDayRow[];
  freshness: UsageFreshness;
}

interface TotalsRow extends AggregateRow {
  active_members: string | number | null;
  seats_in_use: string | number | null;
}

function toMemberActivity(row: TotalsRow | undefined): OrganizationMemberActivity {
  return {
    active: num(row?.active_members),
    seatsInUse:
      row?.seats_in_use === null || row?.seats_in_use === undefined ? null : num(row.seats_in_use),
  };
}

interface WorkloadRow extends AggregateRow {
  sessions: string | number | null;
}

async function aggregateWorkloadSessions(
  db: DatabaseAdapter,
  organizationId: string,
  from: string,
  to: string,
): Promise<Map<string, WorkloadSessionUsage>> {
  const rows = await db.query<WorkloadRow>(
    `select usage->>'workload' as key,
            count(distinct usage->>'sessionId')::int as sessions,
            ${REQUESTS},
            sum(${TOKENS})::bigint as input_tokens,
            sum(${OUT_TOKENS})::bigint as output_tokens,
            ${COST_MICROUSD} as cost_microusd
       from public.managed_usage_requests
      where organization_id = $1
        and ${SETTLED}
        and created_at >= $2
        and created_at < $3
        and usage->>'workload' is not null
      group by 1
      limit ${BREAKDOWN_LIMIT}`,
    [organizationId, from, to],
  );

  return new Map(
    rows.map((row) => [
      row.key ?? '',
      {
        workload: (row.key ?? '') as UsageWorkload,
        sessions: num(row.sessions),
        requests: num(row.requests),
        inputTokens: num(row.input_tokens),
        outputTokens: num(row.output_tokens),
        credits: creditsFromMicrousd(num(row.cost_microusd)),
      },
    ]),
  );
}

function workloadUsage(
  sessions: Map<string, WorkloadSessionUsage>,
  workload: UsageWorkload,
): WorkloadSessionUsage {
  return (
    sessions.get(workload) ?? {
      workload,
      sessions: 0,
      requests: 0,
      inputTokens: 0,
      outputTokens: 0,
      credits: 0,
    }
  );
}

async function aggregateBy(
  db: DatabaseAdapter,
  organizationId: string,
  from: string,
  to: string,
  keyExpression: string,
): Promise<UsageBreakdownRow[]> {
  const rows = await db.query<AggregateRow>(
    `select ${keyExpression} as key,
            ${REQUESTS},
            sum(${TOKENS})::bigint as input_tokens,
            sum(${OUT_TOKENS})::bigint as output_tokens,
            ${COST_MICROUSD} as cost_microusd
       from public.managed_usage_requests
      where organization_id = $1
        and ${SETTLED}
        and created_at >= $2
        and created_at < $3
      group by 1
      order by cost_microusd desc, requests desc, 1 asc
      limit ${BREAKDOWN_LIMIT}`,
    [organizationId, from, to],
  );
  return rows.map(toRow);
}

export async function readOrganizationUsage(
  db: DatabaseAdapter,
  organizationId: string,
  window: { from: string; to: string },
): Promise<OrganizationUsage> {
  const { from, to } = window;

  const [
    totalsRows,
    byMember,
    byModel,
    byProvider,
    byWorkload,
    byProject,
    workloadSessions,
    dailyRows,
    freshnessRows,
  ] = await Promise.all([
    db.query<TotalsRow>(
      `select null as key,
              ${REQUESTS},
              sum(${TOKENS})::bigint as input_tokens,
              sum(${OUT_TOKENS})::bigint as output_tokens,
              ${COST_MICROUSD} as cost_microusd,
              count(distinct user_id)::int as active_members,
              (select o.seats_consumed from public.organizations o where o.id = $1) as seats_in_use
         from public.managed_usage_requests
        where organization_id = $1
          and ${SETTLED}
          and created_at >= $2
          and created_at < $3`,
      [organizationId, from, to],
    ),
    aggregateBy(db, organizationId, from, to, 'user_id'),
    aggregateBy(db, organizationId, from, to, 'model'),
    aggregateBy(db, organizationId, from, to, 'provider'),
    aggregateBy(db, organizationId, from, to, `usage->>'workload'`),
    aggregateBy(db, organizationId, from, to, `usage->>'projectId'`),
    aggregateWorkloadSessions(db, organizationId, from, to),
    db.query<DayRow>(
      `select to_char(date_trunc('day', created_at at time zone 'UTC'), 'YYYY-MM-DD') as day,
              ${REQUESTS},
              ${COST_MICROUSD} as cost_microusd
         from public.managed_usage_requests
        where organization_id = $1
          and ${SETTLED}
          and created_at >= $2
          and created_at < $3
        group by 1
        order by 1 asc`,
      [organizationId, from, to],
    ),
    db.query<FreshnessRow>(
      `select max(created_at) filter (where ${SETTLED}) as latest_activity_at,
              count(*) filter (where ${UNSETTLED})::int as unsettled_requests
         from public.managed_usage_requests
        where organization_id = $1
          and created_at >= $2
          and created_at < $3`,
      [organizationId, from, to],
    ),
  ]);

  const totals = toTotals(totalsRows[0]);

  return {
    organizationId,
    from,
    to,
    totals,
    members: toMemberActivity(totalsRows[0]),
    byMember: byMember.filter(holdsUsage),
    byModel: byModel.filter(holdsUsage),
    byProvider: byProvider.filter(holdsUsage),
    byWorkload: byWorkload.filter(holdsUsage),
    byProject: byProject.filter(holdsUsage),
    omitted: {
      byMember: toOmitted(totals, byMember),
      byModel: toOmitted(totals, byModel),
      byProvider: toOmitted(totals, byProvider),
      byWorkload: toOmitted(totals, byWorkload),
      byProject: toOmitted(totals, byProject),
    },
    workSessions: workloadUsage(workloadSessions, 'work'),
    codeSessions: workloadUsage(workloadSessions, 'code'),
    daily: toDays(dailyRows),
    freshness: toFreshness(freshnessRows[0]),
  };
}

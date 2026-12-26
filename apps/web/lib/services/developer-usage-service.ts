import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { creditsFromMicrousd } from '@agiworkforce/types';

import type { DeveloperUsage, DeveloperUsageFigures } from '@/features/developers/types';
import { SENT_BY_CALLER, SETTLED, UNSETTLED, num } from '@/lib/services/usage-aggregation';
import { creditFundedCostSql } from '@/lib/services/usage-funding';

export interface DeveloperUsageWindow {
  from: string;
  to: string;
}

interface KeyUsageRow {
  api_key_id: string;
  project_id: string | null;
  requests: string | number | null;
  cost_microusd: string | number | null;
  unsettled: string | number | null;
}

export function developerUsageMonth(now: Date = new Date()): DeveloperUsageWindow {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  return {
    from: new Date(Date.UTC(year, month, 1)).toISOString(),
    to: new Date(Date.UTC(year, month + 1, 1)).toISOString(),
  };
}

/**
 * A request whose server died ends as outcome_unknown, and lease recovery books
 * what it had spent as its final cost: it no longer holds its estimate.
 */
const FINAL_COST = `status = any (array['completed', 'outcome_unknown'])`;
const RUNNING = `status = any (array['reserving', 'reserved', 'provider_started'])`;

function addUsage(target: DeveloperUsageFigures, row: DeveloperUsageFigures): void {
  target.requests += row.requests;
  target.credits += row.credits;
  target.unsettledRequests += row.unsettledRequests;
}

/**
 * A key keeps its project whichever workspace is open when it is used, so both
 * readers here take the service connection: under a workspace's row security a
 * project's spend elsewhere is invisible, and its limit would not hold. Every
 * row they read is named by the account.
 */
export async function readDeveloperUsage(
  db: DatabaseAdapter,
  userId: string,
  window: DeveloperUsageWindow,
): Promise<DeveloperUsage> {
  const rows = await db.query<KeyUsageRow>(
    `select r.api_key_id,
            k.project_id,
            count(*) filter (where ${SETTLED} and ${SENT_BY_CALLER})::int as requests,
            coalesce(sum(${creditFundedCostSql('r')}) filter (where ${FINAL_COST}), 0)::bigint as cost_microusd,
            count(*) filter (where ${UNSETTLED} and ${SENT_BY_CALLER})::int as unsettled
       from public.managed_usage_requests r
       join public.api_keys k
         on k.id = r.api_key_id
        and k.user_id = r.user_id
      where r.user_id = $1
        and r.api_key_id is not null
        and r.created_at >= $2
        and r.created_at < $3
      group by r.api_key_id, k.project_id`,
    [userId, window.from, window.to],
  );

  const keys: DeveloperUsage['keys'] = [];
  const projects = new Map<string | null, DeveloperUsage['projects'][number]>();
  for (const row of rows) {
    const usage: DeveloperUsageFigures = {
      requests: num(row.requests),
      credits: creditsFromMicrousd(num(row.cost_microusd)),
      unsettledRequests: num(row.unsettled),
    };
    keys.push({ apiKeyId: row.api_key_id, ...usage });
    const project = projects.get(row.project_id) ?? {
      projectId: row.project_id,
      requests: 0,
      credits: 0,
      unsettledRequests: 0,
    };
    addUsage(project, usage);
    projects.set(row.project_id, project);
  }

  return { ...window, keys, projects: [...projects.values()] };
}

/** What the project's keys spent, and what their running requests still hold. */
export async function readDeveloperProjectSpend(
  db: DatabaseAdapter,
  userId: string,
  projectId: string,
  window: DeveloperUsageWindow,
): Promise<{ spentMicrousd: number; heldMicrousd: number }> {
  const [row] = await db.query<{ spent: string | number | null; held: string | number | null }>(
    `select coalesce(sum(${creditFundedCostSql('r')}) filter (where ${FINAL_COST}), 0)::bigint as spent,
            coalesce(sum(r.estimated_cost_microusd)
              filter (where ${RUNNING} and r.is_overage), 0)::bigint as held
       from public.managed_usage_requests r
       join public.api_keys k
         on k.id = r.api_key_id
        and k.user_id = r.user_id
      where r.user_id = $1
        and k.project_id = $2
        and r.created_at >= $3
        and r.created_at < $4`,
    [userId, projectId, window.from, window.to],
  );
  return { spentMicrousd: num(row?.spent), heldMicrousd: num(row?.held) };
}

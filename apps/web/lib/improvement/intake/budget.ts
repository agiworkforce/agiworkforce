import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

/**
 * The analyst's daily budget. What a report may cost is set aside under one lock before the
 * model is called, so reports read at the same moment cannot spend the same money, and is
 * replaced by what it did cost afterwards. The day is the UTC day.
 */

const BUDGET_LOCK = 'improvement:analyst-budget';
/** The job's lease: within it a report with money set aside is still being read by somebody. */
const READING_SECONDS = 90;

/** A finished report counts on the day it was read, whatever touched its row since. */
const SPENT_TODAY_SQL = `select coalesce(sum(reserved_microusd + cost_microusd), 0)::bigint as spent
     from public.improvement_reports
    where coalesce(analyzed_at, updated_at) >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'`;

async function spentToday(db: DatabaseAdapter, exceptReportId: string | null): Promise<number> {
  const [row] = await db.query<{ spent: string | number }>(
    `${SPENT_TODAY_SQL} and id is distinct from $1::uuid`,
    [exceptReportId],
  );
  return Number(row?.spent ?? 0);
}

/** What the analyst spent and has set aside today. */
export function analystSpentTodayMicrousd(db: DatabaseAdapter): Promise<number> {
  return spentToday(db, null);
}

export type Reservation =
  | { readonly status: 'reserved'; readonly attempt: number }
  | { readonly status: 'over_budget' }
  /** Another run is reading this report now. */
  | { readonly status: 'busy' }
  | { readonly status: 'settled' };

export async function reserveForReport(
  db: DatabaseAdapter,
  input: { reportId: string; amountMicrousd: number; dailyBudgetMicrousd: number },
): Promise<Reservation> {
  return db.transaction(async (tx) => {
    await tx.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [BUDGET_LOCK]);
    const [report] = await tx.query<{ state: string; cost: string | number; busy: boolean }>(
      `select state, cost_microusd as cost,
              (reserved_microusd > 0
                and updated_at > clock_timestamp() - make_interval(secs => ${READING_SECONDS})) as busy
         from public.improvement_reports where id = $1::uuid for update`,
      [input.reportId],
    );
    if (!report || report.state !== 'pending') return { status: 'settled' };
    if (report.busy) return { status: 'busy' };
    const committed = (await spentToday(tx, input.reportId)) + Number(report.cost);
    if (committed + input.amountMicrousd > input.dailyBudgetMicrousd) {
      return { status: 'over_budget' };
    }
    const [row] = await tx.query<{ attempts: number }>(
      `update public.improvement_reports
          set reserved_microusd = $2, attempts = attempts + 1
        where id = $1::uuid
        returning attempts`,
      [input.reportId, Math.ceil(input.amountMicrousd)],
    );
    return { status: 'reserved', attempt: row!.attempts };
  });
}

/** Replaces what was set aside by what the provider charged. The report may be gone by now. */
export async function settleReport(
  db: DatabaseAdapter,
  input: { reportId: string; costMicrousd: number },
): Promise<void> {
  await db.execute(
    `update public.improvement_reports
        set reserved_microusd = 0, cost_microusd = cost_microusd + $2
      where id = $1::uuid`,
    [input.reportId, Math.ceil(input.costMicrousd)],
  );
}

/**
 * A reading that died never said what it was charged, so all it had set aside counts as
 * spent: a report that kills its worker again and again still meets the daily limit.
 */
export async function chargeAbandonedReadings(db: DatabaseAdapter): Promise<number> {
  return db.execute(
    `update public.improvement_reports
        set cost_microusd = cost_microusd + reserved_microusd, reserved_microusd = 0
      where reserved_microusd > 0
        and updated_at < now() - make_interval(secs => ${2 * READING_SECONDS})`,
  );
}

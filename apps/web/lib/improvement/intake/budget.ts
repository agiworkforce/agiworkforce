import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { recordProviderCostEvent } from '@/lib/services/cogs-ledger-service';

import { committedTodayMicrousd } from '../agents/spend';
import { ANALYST_PROVIDER } from './analyst';

/**
 * The analyst's daily budget. What a report may cost is set aside under one lock before the
 * model is called, so reports read at the same moment cannot spend the same money. What it
 * did cost is in the company's ledger, which nobody empties by deleting their feedback; the
 * report keeps its own share for the console. The day is the UTC day.
 */

const BUDGET_LOCK = 'improvement:analyst-budget';
/** The job's lease: within it a report with money set aside is still being read by somebody. */
const READING_SECONDS = 90;
const MICROUSD_PER_CENT = 10_000;

/** What the analyst spent and has set aside today. */
export function analystSpentTodayMicrousd(db: DatabaseAdapter): Promise<number> {
  return committedTodayMicrousd(db, 'feedback_analyst');
}

export type Reservation =
  | {
      readonly status: 'reserved';
      readonly attempt: number;
      /** Names this reading in the ledger, apart from every earlier one of the same report. */
      readonly reading: string;
    }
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
    const [report] = await tx.query<{ state: string; reserved: string | number; busy: boolean }>(
      `select state, reserved_microusd as reserved,
              (reserved_microusd > 0
                and updated_at > clock_timestamp() - make_interval(secs => ${READING_SECONDS})) as busy
         from public.improvement_reports where id = $1::uuid for update`,
      [input.reportId],
    );
    if (!report || report.state !== 'pending') return { status: 'settled' };
    if (report.busy) return { status: 'busy' };
    if (Number(report.reserved) > 0) await chargeAbandoned(tx, input.reportId);
    const committed = await analystSpentTodayMicrousd(tx);
    if (committed + input.amountMicrousd > input.dailyBudgetMicrousd) {
      return { status: 'over_budget' };
    }
    const [row] = await tx.query<{ attempts: number; at: string }>(
      `update public.improvement_reports
          set reserved_microusd = $2, attempts = attempts + 1
        where id = $1::uuid
        returning attempts, floor(extract(epoch from clock_timestamp()) * 1000)::bigint::text as at`,
      [input.reportId, Math.ceil(input.amountMicrousd)],
    );
    return { status: 'reserved', attempt: row!.attempts, reading: `${row!.attempts}-${row!.at}` };
  });
}

/** Gives back what was set aside for a reading that did not start. It used no attempt. */
export async function releaseReservation(db: DatabaseAdapter, reportId: string): Promise<void> {
  await db.execute(
    `update public.improvement_reports set reserved_microusd = 0, attempts = attempts - 1
      where id = $1::uuid and reserved_microusd > 0`,
    [reportId],
  );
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
async function chargeAbandoned(tx: DatabaseAdapter, reportId: string): Promise<boolean> {
  const [abandoned] = await tx.query<{ amount: string | number; attempts: number }>(
    `update public.improvement_reports r
        set cost_microusd = r.cost_microusd + r.reserved_microusd, reserved_microusd = 0
       from (select id, reserved_microusd from public.improvement_reports
              where id = $1::uuid and reserved_microusd > 0 for update) before
      where r.id = before.id
      returning before.reserved_microusd as amount, r.attempts`,
    [reportId],
  );
  if (!abandoned) return false;
  const amount = Number(abandoned.amount);
  await recordProviderCostEvent(
    {
      userId: null,
      capability: 'chat',
      provider: ANALYST_PROVIDER,
      unitBasis: 'request',
      units: 1,
      providerCostCents: Math.ceil(amount / MICROUSD_PER_CENT),
      billedCents: 0,
      sourceRef: `improvement-abandoned:${reportId}:${abandoned.attempts}-${Date.now()}`,
      taskRef: `improvement-report:${reportId}`,
      taskOutcome: 'undelivered',
      metadata: { operation: 'improvement_report_analysis', estimate: 'abandoned_reading' },
      customerCanonicalMicrousd: 0,
      providerEstimatedCostMicrousd: amount,
    },
    tx,
  );
  return true;
}

export async function chargeAbandonedReadings(db: DatabaseAdapter): Promise<number> {
  const rows = await db.query<{ id: string }>(
    `select id from public.improvement_reports
      where reserved_microusd > 0
        and updated_at < now() - make_interval(secs => ${2 * READING_SECONDS})
      limit 100`,
  );
  let charged = 0;
  for (const { id } of rows) {
    const done = await db.transaction(async (tx) => {
      const [still] = await tx.query(
        `select 1 from public.improvement_reports
          where id = $1::uuid and reserved_microusd > 0
            and updated_at < now() - make_interval(secs => ${2 * READING_SECONDS}) for update`,
        [id],
      );
      return still ? chargeAbandoned(tx, id) : false;
    });
    if (done) charged += 1;
  }
  return charged;
}

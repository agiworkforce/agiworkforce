import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { PersistedResearchReport } from '@/lib/services/research-report-service';
import { planSharePercent, readUsageFunding } from '@/lib/services/usage-funding';

/**
 * A run's settled cost is sent in credits only where bought or given credits
 * paid for it. A run the plan paid for carries the share of the plan's week it
 * used instead, because a plan's cost in credits would state its allowance
 * (owner decision 2026-12-02). A run whose payer cannot be read counts as the
 * plan's and states no figure.
 */
export async function withFundedResearchCost(
  db: DatabaseAdapter,
  userId: string,
  reports: readonly PersistedResearchReport[],
): Promise<PersistedResearchReport[]> {
  const costed = reports.filter((report) => typeof report.settledCostMicrousd === 'number');
  if (costed.length === 0) return [...reports];
  const funding = await readUsageFunding(db, userId);
  if (funding.allCredits) return [...reports];

  const paidByCredits = new Set<string>();
  try {
    const rows = await db.query<{ idempotency_key: string }>(
      `select idempotency_key from public.managed_usage_requests
        where user_id = $1 and is_overage and idempotency_key = any($2::text[])`,
      [userId, costed.map((report) => report.requestId)],
    );
    for (const row of rows) paidByCredits.add(row.idempotency_key);
  } catch {
    // Nothing is known to be credit-funded, so every cost is withheld below.
  }

  return reports.map((report) => {
    const cost = report.settledCostMicrousd;
    if (typeof cost !== 'number' || paidByCredits.has(report.requestId)) return report;
    const { settledCostMicrousd: _plan, ...rest } = report;
    const share = planSharePercent(cost, funding);
    return share === null ? rest : { ...rest, planSharePercent: share };
  });
}

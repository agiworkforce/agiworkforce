import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { logger } from '@/lib/logger';
import { MICROUSD_PER_LEDGER_CENT } from '@/lib/server/managed-usage-policy';

export interface RollingUsage {
  /**
   * Authoritative spend in the window. Migration 0182 makes `amount_microusd`
   * the ledger unit and says so on the column itself: "Rolling windows sum this
   * column; amount_cents is a per-row mirror and does not sum to it."
   */
  usedMicrousd: number;
  /**
   * Round-half-up mirror of `usedMicrousd`, for readers that still speak cents.
   * Derived from the summed total, never summed from per-row mirrors, which is
   * the distinction the migration draws: mirroring a total is off by at most
   * half a cent, summing rounded deltas drifts by half a cent per request.
   */
  usedCents: number;
  /**
   * The spend whose leaving frees half of the window. A window counts a sliding
   * sum, so when its first small spend leaves, almost nothing is free again. This
   * moment plus the window's length is when it is said to reset. Null with no usage.
   */
  halfUsedAt: string | null;
}

/** Round-half-up, matching the SQL `microusd_to_cents_mirror`. */
export function centsMirrorOfMicrousd(microusd: number): number {
  return Math.floor((microusd + MICROUSD_PER_LEDGER_CENT / 2) / MICROUSD_PER_LEDGER_CENT);
}

/**
 * Plan-allowance spend in a rolling window, summed as admission sums it (0347).
 *
 * Only `deduction` rows are summed, and they are summed SIGNED. A reservation
 * writes a positive deduction, its reconciliation writes the delta to actual
 * cost, and a release writes a negative one, so the signed sum is the amount
 * the user actually consumed. `refund` rows are a different concept: they
 * revoke granted credit after a payment refund and raise `credits_used`, so
 * they are deliberately not part of consumption in a window. Rows tagged
 * `is_overage` were paid from usage credits and never enter a plan window.
 * Deductions at or before the account's latest `reset` row (an operator's
 * "Reset usage") are cleared from every window, as admission clears them (0396).
 *
 * `capMicrousd` is what the window is held to. Spend above it (the turn that
 * crossed it, or a plan since lowered) has to leave as well before half is free.
 */
export async function getRollingUsage(
  db: DatabaseAdapter,
  userId: string,
  windowHours: number,
  flagshipOnly: boolean,
  capMicrousd: number | null = null,
): Promise<RollingUsage> {
  try {
    const windowStart = new Date(Date.now() - windowHours * 60 * 60 * 1000).toISOString();
    const flagshipFilter = flagshipOnly ? `and metadata->>'is_flagship' = 'true'` : '';
    const [row] = await db.query<{
      used_microusd: string | number | null;
      half_used_at: string | null;
    }>(
      // One request is a hold, its adjustment and any release, so it is netted first
      // and leaves the window with its last row.
      `with request_spend as (
         select coalesce(metadata->>'managed_usage_request_id', id::text) as request_key,
                sum(amount_microusd) as microusd,
                max(created_at) as spent_at
         from credit_transactions
         where user_id = $1 and transaction_type = 'deduction' and created_at >= $2
           and metadata->>'is_overage' is distinct from 'true' ${flagshipFilter}
           and created_at > coalesce(
             (select max(reset_row.created_at) from credit_transactions reset_row
               where reset_row.user_id = $1 and reset_row.transaction_type = 'reset'),
             '-infinity'::timestamptz
           )
         group by 1
       ), running as (
         select spent_at,
                sum(microusd) over () as total,
                coalesce(sum(microusd) over (
                  order by spent_at desc, request_key desc
                  rows between unbounded preceding and 1 preceding
                ), 0) as spent_later
         from request_spend
       )
       select coalesce(max(total), 0)::bigint as used_microusd,
              (min(spent_at) filter (
                where total > 0 and spent_later * 2 <= least(total, $3::bigint)
              ))::text as half_used_at
       from running`,
      [userId, windowStart, capMicrousd],
    );
    // bigint arrives as a string on the wire; Number is exact well past any
    // realistic window total (2^53 microUSD is ~$9 billion).
    const usedMicrousd = Math.max(0, Math.trunc(Number(row?.used_microusd ?? 0)) || 0);
    return {
      usedMicrousd,
      usedCents: centsMirrorOfMicrousd(usedMicrousd),
      halfUsedAt: row?.half_used_at ?? null,
    };
  } catch (error) {
    logger.warn(
      {
        userId,
        windowHours,
        flagshipOnly,
        error: error instanceof Error ? error.message : String(error),
      },
      '[getRollingUsage] Failed to fetch rolling usage · treating as 0 used',
    );
    return { usedMicrousd: 0, usedCents: 0, halfUsedAt: null };
  }
}

/**
 * What a credit period's usage credits paid for: the signed `is_overage`
 * deductions booked to that account. `credits_used` counts them too, so the
 * plan's own share of the period is `credits_used` less this.
 */
export async function getAccountOverageMicrousd(
  db: DatabaseAdapter,
  userId: string,
  accountId: string,
): Promise<number> {
  try {
    const [row] = await db.query<{ overage_microusd: string | number | null }>(
      `select coalesce(sum(amount_microusd), 0)::bigint as overage_microusd
       from credit_transactions
       where user_id = $1 and credit_account_id = $2::uuid and transaction_type = 'deduction'
         and metadata->>'is_overage' = 'true'`,
      [userId, accountId],
    );
    return Math.max(0, Math.trunc(Number(row?.overage_microusd ?? 0)) || 0);
  } catch (error) {
    logger.warn(
      { userId, accountId, error: error instanceof Error ? error.message : String(error) },
      '[getAccountOverageMicrousd] Failed to read usage-credit spend · counting the period as plan usage',
    );
    return 0;
  }
}

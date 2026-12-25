import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { logger } from '@/lib/logger';

/**
 * A lost dispute takes what is left of the purchase it was about. The buyer's
 * other purchases were paid for: they stay, on hold until staff clear the account.
 */
export async function retireDisputedPurchase(
  db: DatabaseAdapter,
  input: { userId: string; chargeId: string; disputeId: string },
): Promise<void> {
  const [row] = await db.query<{ retired: string | number | null }>(
    'select public.retire_credit_purchase_microusd($1::text, $2::text, $3::text) as retired',
    [input.userId, input.chargeId, input.disputeId],
  );
  if (row?.retired === null || row?.retired === undefined) {
    // A plan payment, or a purchase the ledger cannot match. The account stays on
    // hold either way, and whoever clears it needs to know nothing was withdrawn.
    logger.warn(input, 'A lost dispute named no credit purchase; nothing was withdrawn');
    return;
  }
  logger.warn(
    { ...input, retiredMicrousd: Number(row.retired) },
    'Credits left from a purchase were withdrawn after its dispute was lost',
  );
}

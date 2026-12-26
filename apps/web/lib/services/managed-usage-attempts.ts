import 'server-only';

import { getNeonDb } from '@/lib/server/neon-db';
import { managedUsageAttemptKeys } from '@/lib/services/managed-usage-key-format';

export interface ManagedUsageAttempt {
  idempotency_key: string;
  status: string;
  request_hash: string;
  cost_microusd: string | number | null;
  is_overage: boolean | null;
}

/**
 * The attempts booked under one Idempotency-Key, first to last. The key belongs
 * to the account, while each row lies in the workspace that was open when it
 * ran, so they are read on the service connection, named by the account: under
 * a workspace's row security an attempt made in another one is missed.
 */
export async function readManagedUsageAttempts(
  userId: string,
  idempotencyKey: string,
): Promise<ManagedUsageAttempt[]> {
  return getNeonDb().query<ManagedUsageAttempt>(
    `select idempotency_key, status, request_hash,
            actual_cost_microusd as cost_microusd, is_overage
       from public.managed_usage_requests
      where user_id = $1
        and idempotency_key = any($2::text[])
      order by array_position($2::text[], idempotency_key)`,
    [userId, managedUsageAttemptKeys(idempotencyKey)],
  );
}

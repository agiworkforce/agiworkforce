import 'server-only';

import { getIdentityProvider } from '@/lib/server/identity';
import { getNeonDb } from '@/lib/server/neon-db';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';

/**
 * The plan a signed-in rate-limit bucket is entitled to; null is "unknown", which scales to the
 * base ceiling. A bucket holds either a provider subject or an account id. A mapped subject names
 * its account here, read-only (resolving the account would link identities as a side effect);
 * anything else is already an account id.
 */
export async function readEntitledPlanTier(subject: string): Promise<string | null> {
  const db = getNeonDb();
  const [mapped] = await db.query<{ user_id: string }>(
    'select user_id from public.identities where provider = $1 and subject = $2 limit 1',
    [getIdentityProvider().name, subject],
  );
  return resolveEntitledPlanTier(db, mapped?.user_id ?? subject);
}

import 'server-only';

import { readMappedAccountId } from '@/lib/server/identity-account';
import { getNeonDb } from '@/lib/server/neon-db';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';

/**
 * The plan a signed-in rate-limit bucket is entitled to; null is "unknown", which scales to the
 * base ceiling. A bucket holds either a provider subject or an account id. A mapped subject names
 * its account here, read-only (resolving the account would link identities as a side effect);
 * anything else is already an account id.
 */
export async function readEntitledPlanTier(subject: string): Promise<string | null> {
  const accountId = (await readMappedAccountId(subject)) ?? subject;
  return resolveEntitledPlanTier(getNeonDb(), accountId);
}

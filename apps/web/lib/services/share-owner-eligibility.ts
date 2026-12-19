import 'server-only';

import {
  UNATTENDED_RUN_DENIED_STATUSES,
  ownerMayRunUnattendedSql,
} from '@/lib/auth/account-lifecycle';
import { getNeonDb } from '@/lib/server/neon-db';

// The public link reads embed this predicate in their own service-role statement. Invited,
// workspace and runtime reads run on the viewer's RLS adapter, which cannot see another
// user's profile or any erasure tombstone, so the same predicate is asked here on the
// service-role adapter instead. A failed lookup throws: nothing is served on a guess.
const ELIGIBLE_SHARE_OWNERS = `
  select owner.id
    from unnest($1::text[]) as owner(id)
   where ${ownerMayRunUnattendedSql('owner.id', 2)}`;

/** The owners, out of `ownerUserIds`, whose shared content may still be served to anyone. */
export async function eligibleShareOwners(ownerUserIds: readonly string[]): Promise<Set<string>> {
  const ids = [...new Set(ownerUserIds.filter((id) => typeof id === 'string' && id.length > 0))];
  if (ids.length === 0) return new Set();
  const rows = await getNeonDb().query<{ id: string }>(ELIGIBLE_SHARE_OWNERS, [
    ids,
    UNATTENDED_RUN_DENIED_STATUSES,
  ]);
  if (!Array.isArray(rows)) throw new Error('Share owner eligibility lookup returned no rows');
  return new Set(rows.map((row) => row.id));
}

export async function shareOwnerMayServe(ownerUserId: string): Promise<boolean> {
  return (await eligibleShareOwners([ownerUserId])).has(ownerUserId);
}

import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { logger } from '@/lib/logger';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';

/** The plan an account is served as now, whoever pays for it. */
export interface AccountPlan {
  tier: string;
  /** Set when the plan comes from a seat. The name is null for a role that reads no memberships. */
  seat: { workspaceName: string | null } | null;
}

/**
 * The plan of each account from the entitlement owner, as the support desk reads it. An account
 * whose plan cannot be read maps to null, never to the free row a seat member owns.
 */
export async function readAccountPlans(
  db: DatabaseAdapter,
  userIds: readonly string[],
): Promise<ReadonlyMap<string, AccountPlan | null>> {
  const bundles = await Promise.all(
    [...new Set(userIds)].map(async (userId) => {
      try {
        return {
          userId,
          bundle: await resolveEntitlementBundle(db, userId, { throwOnSeatLookupError: true }),
        };
      } catch (error) {
        logger.warn({ error, userId }, 'Entitled plan of an account could not be read');
        return { userId, bundle: null };
      }
    }),
  );
  const organizationIds = [
    ...new Set(
      bundles.flatMap(({ bundle }) =>
        bundle?.seatSource ? [bundle.seatSource.organizationId] : [],
      ),
    ),
  ];
  const organizations =
    organizationIds.length === 0
      ? []
      : await db.query<{ id: string; name: string | null }>(
          `select distinct workspace.id, workspace.name
             from public.organizations as workspace
             join public.organization_members as membership
               on membership.organization_id = workspace.id
            where workspace.id = any ($1::uuid[])
              and membership.user_id = any ($2::text[])`,
          [organizationIds, bundles.map(({ userId }) => userId)],
        );
  const names = new Map(organizations.map((row) => [row.id, row.name]));
  return new Map(
    bundles.map(({ userId, bundle }) => [
      userId,
      bundle && {
        tier: bundle.plan,
        seat: bundle.seatSource
          ? { workspaceName: names.get(bundle.seatSource.organizationId) ?? null }
          : null,
      },
    ]),
  );
}

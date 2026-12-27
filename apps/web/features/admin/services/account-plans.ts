import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { logger } from '@/lib/logger';
import {
  resolveEntitlementBundle,
  type EntitlementBundle,
} from '@/lib/services/entitlement-resolution';

/** The plan an account is served as now, whoever pays for it. */
export interface AccountPlan {
  tier: string;
  /** Set when the plan comes from a seat. The name is null for a role that reads no memberships. */
  seat: { workspaceName: string | null } | null;
  /** How the account's own subscription stands by the rule that gave this plan. Null for a seat. */
  status: string | null;
}

/** Half of the service pool, which webhooks, crons and the account gate share. */
const PLANS_READ_AT_ONCE = 5;

async function readBundle(
  db: DatabaseAdapter,
  userId: string,
): Promise<{ userId: string; bundle: EntitlementBundle | null }> {
  try {
    const bundle = await resolveEntitlementBundle(db, userId, {
      throwOnSeatLookupError: true,
      readOnly: true,
    });
    return { userId, bundle };
  } catch (error) {
    logger.warn({ error, userId }, 'Entitled plan of an account could not be read');
    return { userId, bundle: null };
  }
}

/**
 * The plan of each account from the entitlement owner, as the support desk reads it. An account
 * whose plan cannot be read maps to null, never to the free row a seat member owns.
 */
export async function readAccountPlans(
  db: DatabaseAdapter,
  userIds: readonly string[],
): Promise<ReadonlyMap<string, AccountPlan | null>> {
  const accounts = [...new Set(userIds)];
  const bundles: Awaited<ReturnType<typeof readBundle>>[] = [];
  for (let start = 0; start < accounts.length; start += PLANS_READ_AT_ONCE) {
    const batch = accounts.slice(start, start + PLANS_READ_AT_ONCE);
    bundles.push(...(await Promise.all(batch.map((userId) => readBundle(db, userId)))));
  }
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
        status: bundle.seatSource ? null : bundle.status,
      },
    ]),
  );
}

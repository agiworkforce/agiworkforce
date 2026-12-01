import 'server-only';

import { canUseCloudComputer } from '@agiworkforce/types';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { agentHomeAvailable } from '@/lib/e2b/agent-home';
import { readCloudComputerAllowed } from '@/lib/feature-flags/cloud-computer-gate';
import { logger } from '@/lib/logger';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';

export interface CloudComputerAvailabilityDeps {
  available?: () => boolean;
  planTier?: (db: DatabaseAdapter, userId: string) => Promise<string | null>;
  readAllowed?: (userId: string, planTier: string | null) => Promise<boolean>;
}

/**
 * Whether this person may give an agent its own cloud computer: the same
 * checks the cloud host makes for a turn (the host is configured, the plan
 * includes it and the flag admits the account). Every failure reads no, so the
 * editor never offers a computer the account cannot use.
 */
export async function readCloudComputerAvailability(
  db: DatabaseAdapter,
  userId: string,
  deps: CloudComputerAvailabilityDeps = {},
): Promise<boolean> {
  if (!(deps.available ?? agentHomeAvailable)()) return false;
  try {
    const planTier = await (
      deps.planTier ??
      ((handle, id) => resolveEntitledPlanTier(handle, id, { throwOnSeatLookupError: true }))
    )(db, userId);
    if (!canUseCloudComputer(planTier)) return false;
    return await (deps.readAllowed ?? readCloudComputerAllowed)(userId, planTier);
  } catch (error) {
    logger.warn({ error }, '[agents] cloud computer availability unreadable; not offered');
    return false;
  }
}

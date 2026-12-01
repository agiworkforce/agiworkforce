import 'server-only';

import { logger } from '@/lib/logger';
import { managedCloudDataRegion } from '@/lib/server/data-region';

import { cloudComputerAllowed, CLOUD_COMPUTER_FLAG_KEY } from './cloud-computer';
import { evaluateFlagsForSubject } from './flag-evaluation-service';

/**
 * Whether this account may run an agent on its own cloud computer. Every
 * failure reads refused: an absent flag, an unreadable store and anything
 * thrown on the way leave the computer off.
 */
export async function readCloudComputerAllowed(
  userId: string,
  planTier: string | null | undefined,
  nowMs: number = Date.now(),
): Promise<boolean> {
  try {
    const evaluations = await evaluateFlagsForSubject(
      {
        userId,
        workspaceId: null,
        role: null,
        plan: planTier ?? null,
        region: managedCloudDataRegion(),
        country: null,
        surface: null,
        clientVersion: null,
      },
      { keyPrefix: CLOUD_COMPUTER_FLAG_KEY, failClosed: true },
      nowMs,
    );
    return cloudComputerAllowed({ evaluations, planTier });
  } catch (error) {
    logger.error({ error }, '[agents] cloud computer allowance unreadable; refused');
    return false;
  }
}

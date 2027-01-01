import 'server-only';

import { managedTurnId } from '@/lib/services/managed-usage-request-service';
import { staysUncharged, unchargedDayMicrousd } from '@/lib/services/uncharged-day';
import type { ProcessedRequest } from './request-processor';

/** Whether one provider step that gave the person nothing stays uncharged (`uncharged-day.ts`). */
export async function ungivenStepStaysUncharged(
  processed: Pick<ProcessedRequest, 'managedUsage' | 'freeTrial'>,
  step: { attemptRef: string; costMicrousd: number; neverCharged?: boolean },
): Promise<boolean> {
  const { managedUsage, freeTrial } = processed;
  const { attemptRef, costMicrousd, neverCharged } = step;
  if (managedUsage) {
    return staysUncharged({
      userId: managedUsage.userId,
      turnId: `${managedTurnId(managedUsage)}:${attemptRef}`,
      costMicrousd,
      allowanceMicrousd: managedUsage.unchargedDayMicrousd ?? unchargedDayMicrousd('free'),
      neverCharged,
    });
  }
  if (!freeTrial || freeTrial.unmetered) return true;
  return staysUncharged({
    userId: freeTrial.userId,
    turnId: `${freeTrial.requestId}:${attemptRef}`,
    costMicrousd,
    allowanceMicrousd: unchargedDayMicrousd('free'),
    neverCharged,
  });
}

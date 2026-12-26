import 'server-only';

import { logger } from '@/lib/logger';
import { getKeyValueStore } from './key-value';

/**
 * Counts writes to `security_audit_logs` since the last anomaly check, so the
 * page-security-anomalies cron can skip Postgres entirely when nothing new was
 * written. Best-effort: a marker failure never blocks the audit write it rides
 * along with.
 */
export const SECURITY_EVENT_ACTIVITY_REDIS_KEY = 'agi-security-audit:pending-anomaly-check';
const SECURITY_EVENT_ACTIVITY_TTL_SECONDS = 3_600;

export async function markSecurityEventActivity(): Promise<void> {
  try {
    const store = getKeyValueStore();
    if (!store) return;
    await store.increment(SECURITY_EVENT_ACTIVITY_REDIS_KEY);
    await store.expire(SECURITY_EVENT_ACTIVITY_REDIS_KEY, SECURITY_EVENT_ACTIVITY_TTL_SECONDS);
  } catch (error) {
    logger.error({ error }, 'Security event activity marker update failed');
  }
}

/**
 * `true`: events landed since the last check, consumed by resetting the
 * counter, so the anomaly cron should evaluate the alerts, and mark the
 * activity again if that run could not finish. `false`: nothing new, safe to
 * skip Postgres. `null`: redis could not answer, so the caller should fall
 * through to evaluating the alerts as it always has.
 */
export async function consumePendingSecurityAnomalyCheck(): Promise<boolean | null> {
  try {
    const store = getKeyValueStore();
    if (!store) return null;
    const pending = await store.get<number>(SECURITY_EVENT_ACTIVITY_REDIS_KEY);
    if (!pending) return false;
    await store.delete(SECURITY_EVENT_ACTIVITY_REDIS_KEY);
    return true;
  } catch (error) {
    logger.error({ error }, 'Security event activity marker check failed');
    return null;
  }
}

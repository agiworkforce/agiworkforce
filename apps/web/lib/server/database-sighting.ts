import 'server-only';

import { logger } from '@/lib/logger';
import { dbLowPowerEnabled } from '@/lib/server/cron-low-power';
import type { HealthCheckResult } from '@/lib/server/health-check';
import { getKeyValueStore } from '@/lib/server/key-value';

const DATABASE_SIGHTING_KEY = 'agi-health:database-last-seen';
/** The hourly probe renews it; a probe that stopped must not vouch for the database for long. */
const DATABASE_SIGHTING_TTL_SECONDS = 2 * 60 * 60;

/** The checks that query Postgres. */
export type DatabaseSighting = Pick<
  HealthCheckResult['checks'],
  'database' | 'search' | 'vector' | 'work'
> & { seenAt: string };

export async function recordDatabaseSighting(sighting: DatabaseSighting): Promise<void> {
  if (!dbLowPowerEnabled()) return;
  try {
    await getKeyValueStore()?.set(DATABASE_SIGHTING_KEY, sighting, {
      ttlSeconds: DATABASE_SIGHTING_TTL_SECONDS,
    });
  } catch (error) {
    logger.warn({ error }, 'Database sighting could not be recorded');
  }
}

/** A request met the database down, so the last good check no longer speaks for it. */
export async function forgetDatabaseSighting(): Promise<void> {
  if (!dbLowPowerEnabled()) return;
  try {
    await getKeyValueStore()?.delete(DATABASE_SIGHTING_KEY);
  } catch (error) {
    logger.warn({ error }, 'Database sighting could not be cleared');
  }
}

/**
 * What the last check of the database found, for a reader that would otherwise
 * wake it from a visit. Null outside low power, when none is recent, and when it
 * was failing, so that a recovery is looked for and not waited for.
 */
export async function readDatabaseSighting(): Promise<DatabaseSighting | null> {
  if (!dbLowPowerEnabled()) return null;
  try {
    const sighting = await getKeyValueStore()?.get<DatabaseSighting>(DATABASE_SIGHTING_KEY);
    return sighting?.database?.status === 'healthy' ? sighting : null;
  } catch (error) {
    logger.warn({ error }, 'Database sighting could not be read');
    return null;
  }
}

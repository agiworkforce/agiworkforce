import 'server-only';

import { lowPowerCronIntervalMs } from '@/lib/server/cron-low-power';
import { SWEEP_INTERVAL_MS } from '@/lib/schedules/schedule-time';

/**
 * How often this deployment really sweeps scheduled tasks. vercel.json fires
 * /api/cron/run-schedules every SWEEP_INTERVAL_MS (cron-schedule-coverage.test.ts
 * holds them equal), and the database low-power mode lets only the runs inside
 * its window through. Everything that tells a person the cadence, or refuses a
 * schedule faster than it, reads this (WEB-SCHEDULE-SWEEP-CADENCE-COPY-01).
 */
export function scheduleSweepIntervalMs(env?: Record<string, string | undefined>): number {
  return lowPowerCronIntervalMs(SWEEP_INTERVAL_MS, env);
}

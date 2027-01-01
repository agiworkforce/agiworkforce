import 'server-only';

import { NextResponse } from 'next/server';

/**
 * The minutes at the top of each hour in which gated crons do their work. The
 * database then sleeps about five minutes after the last of them.
 */
export const LOW_POWER_CRON_WINDOW_MINUTES = 5;

type EnvSource = Record<string, string | undefined>;

function lowPowerSetting(env?: EnvSource): string | undefined {
  return env ? env['AGI_DB_LOW_POWER'] : process.env['AGI_DB_LOW_POWER'];
}

export function dbLowPowerEnabled(env?: EnvSource): boolean {
  return lowPowerSetting(env)?.trim() === '1';
}

export function lowPowerCronSkip(nowMs: number = Date.now(), env?: EnvSource): NextResponse | null {
  if (!dbLowPowerEnabled(env)) return null;
  if (new Date(nowMs).getUTCMinutes() < LOW_POWER_CRON_WINDOW_MINUTES) return null;
  return NextResponse.json({ skipped: 'db_low_power' });
}

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;

/**
 * How far apart the runs of an every-N-minutes cron that calls
 * lowPowerCronSkip() really are: its interval while the mode is off, and the widest gap between
 * the ticks that land inside the window while it is on. A cron of an hour or
 * more fires inside the window already, so the mode leaves it alone.
 */
export function lowPowerCronIntervalMs(cronIntervalMs: number, env?: EnvSource): number {
  if (!dbLowPowerEnabled(env)) return cronIntervalMs;
  const everyMinutes = cronIntervalMs / MS_PER_MINUTE;
  if (!Number.isInteger(everyMinutes) || everyMinutes <= 0 || everyMinutes >= MINUTES_PER_HOUR) {
    return cronIntervalMs;
  }
  const ticks: number[] = [];
  for (let minute = 0; minute < MINUTES_PER_HOUR; minute += everyMinutes) {
    if (minute < LOW_POWER_CRON_WINDOW_MINUTES) ticks.push(minute);
  }
  let widest = MINUTES_PER_HOUR - ticks.at(-1)! + ticks[0]!;
  for (let index = 1; index < ticks.length; index += 1) {
    widest = Math.max(widest, ticks[index]! - ticks[index - 1]!);
  }
  return widest * MS_PER_MINUTE;
}

import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  LOW_POWER_CRON_WINDOW_MINUTES,
  dbLowPowerEnabled,
  lowPowerCronIntervalMs,
  lowPowerCronSkip,
} from '@/lib/server/cron-low-power';

const at = (minute: number) => Date.UTC(2026, 9, 2, 13, minute, 30);

describe('database low-power cron gate', () => {
  it('is on only for the value the env registry accepts as on', () => {
    expect(dbLowPowerEnabled({})).toBe(false);
    for (const value of ['0', '', 'false', 'off', 'yes', 'true', 'on']) {
      expect(dbLowPowerEnabled({ AGI_DB_LOW_POWER: value })).toBe(false);
    }
    expect(dbLowPowerEnabled({ AGI_DB_LOW_POWER: '1' })).toBe(true);
    expect(dbLowPowerEnabled({ AGI_DB_LOW_POWER: ' 1 ' })).toBe(true);
  });

  it('never skips a run while the mode is off', () => {
    expect(lowPowerCronSkip(at(40), {})).toBeNull();
  });

  it('lets runs through inside the window at the top of each hour', () => {
    const env = { AGI_DB_LOW_POWER: '1' };
    expect(lowPowerCronSkip(at(0), env)).toBeNull();
    expect(lowPowerCronSkip(at(LOW_POWER_CRON_WINDOW_MINUTES - 1), env)).toBeNull();
  });

  it('answers a run outside the window without doing its work', async () => {
    const skipped = lowPowerCronSkip(at(LOW_POWER_CRON_WINDOW_MINUTES), { AGI_DB_LOW_POWER: '1' });

    expect(skipped?.status).toBe(200);
    await expect(skipped?.json()).resolves.toEqual({ skipped: 'db_low_power' });
  });
});

describe('how far apart a gated cron really runs', () => {
  const MINUTE = 60_000;
  const on = { AGI_DB_LOW_POWER: '1' };

  it('keeps the cron interval while the mode is off', () => {
    expect(lowPowerCronIntervalMs(15 * MINUTE, {})).toBe(15 * MINUTE);
  });

  it('is the widest gap between the runs the window lets through', () => {
    expect(LOW_POWER_CRON_WINDOW_MINUTES).toBe(5);
    expect(lowPowerCronIntervalMs(15 * MINUTE, on)).toBe(60 * MINUTE);
    expect(lowPowerCronIntervalMs(2 * MINUTE, on)).toBe(56 * MINUTE);
    expect(lowPowerCronIntervalMs(5 * MINUTE, on)).toBe(60 * MINUTE);
  });

  it('leaves an hourly or slower cron alone', () => {
    expect(lowPowerCronIntervalMs(60 * MINUTE, on)).toBe(60 * MINUTE);
    expect(lowPowerCronIntervalMs(24 * 60 * MINUTE, on)).toBe(24 * 60 * MINUTE);
  });
});

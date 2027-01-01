import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { SWEEP_INTERVAL_MS } from '@/lib/schedules/schedule-time';
import { LOW_POWER_CRON_WINDOW_MINUTES } from '@/lib/server/cron-low-power';

function cronEntries(path: string): Array<{ path: string; schedule: string }> {
  const config = JSON.parse(readFileSync(resolve(process.cwd(), path), 'utf8')) as {
    crons?: Array<{ path: string; schedule: string }>;
  };
  return config.crons ?? [];
}

describe('credit settlement recovery schedule', () => {
  it.each(['reconcile-credits', 'expire-bonus-credits'])(
    'runs %s every day once the midnight reset can no longer be running',
    (name) => {
      const startsAt = (job: string): number => {
        const entry = cronEntries('../../vercel.json').find(
          (cron) => cron.path === `/api/cron/${job}`,
        );
        const daily = /^(\d+) (\d+) \* \* \*$/u.exec(entry?.schedule ?? '');
        expect(daily, `${job} must run once a day`).not.toBeNull();
        return Number(daily![2]) * 60 + Number(daily![1]);
      };
      const reset = readFileSync(
        resolve(process.cwd(), 'app', 'api', 'cron', 'reset-credits', 'route.ts'),
        'utf8',
      );
      const longestReset = Number(/maxDuration = (\d+)/u.exec(reset)?.[1]) / 60;

      expect(startsAt('reset-credits')).toBe(0);
      expect(longestReset).toBeGreaterThan(0);
      // The reset itself can be called a minute late.
      expect(startsAt(name)).toBeGreaterThan(longestReset + 1);
      expect(startsAt(name) % 60).toBeLessThan(LOW_POWER_CRON_WINDOW_MINUTES);
    },
  );

  it('root vercel.json schedules the user-schedules runner at the offered cadence', () => {
    const entry = cronEntries('../../vercel.json').find(
      (cron) => cron.path === '/api/cron/run-schedules',
    );
    expect(entry).toBeDefined();
    expect(entry?.schedule).toBe(`*/${SWEEP_INTERVAL_MS / 60_000} * * * *`);
  });
});

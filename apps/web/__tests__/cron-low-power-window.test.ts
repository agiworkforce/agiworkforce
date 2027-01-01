import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { LOW_POWER_CRON_WINDOW_MINUTES } from '@/lib/server/cron-low-power';

const REPO_ROOT = resolve(process.cwd(), '..', '..');

const UNGATED_FREQUENT_CRONS: Readonly<Record<string, string>> = {
  '/api/cron/page-security-anomalies':
    'each run counts only the window since the previous run, so skipping one loses alerts; its Redis marker already skips Postgres while idle',
};

/** Jobs on a minute a public page prints, each with why that costs the database little. */
const PUBLISHED_MINUTE_CRONS: Readonly<Record<string, string>> = {
  '/api/cron/purge-security-audit-logs':
    '/privacy, /privacy/india and /security print its time; it runs once a day',
  '/api/cron/purge-deleted-accounts': '/security prints its time; it runs once a day',
  '/api/cron/reclaim-sandboxes':
    '/security prints its minute; it asks the database nothing while no sandbox or agent needs it (its route.test.ts)',
};

function scheduledCrons(): Array<{ path: string; schedule: string }> {
  const config = JSON.parse(readFileSync(join(REPO_ROOT, 'vercel.json'), 'utf8')) as {
    crons?: Array<{ path: string; schedule: string }>;
  };
  return config.crons ?? [];
}

function minutesOf(field: string): number[] {
  if (field === '*') return Array.from({ length: 60 }, (_, minute) => minute);
  const step = /^\*\/(\d+)$/.exec(field);
  if (step) {
    const every = Number(step[1]);
    return Array.from({ length: Math.ceil(60 / every) }, (_, index) => index * every);
  }
  return field.split(',').map(Number);
}

function routeSource(path: string): string {
  return readFileSync(join(process.cwd(), 'app', path, 'route.ts'), 'utf8');
}

/**
 * A gated job in the window's last minute can be called a minute late and answer
 * that it is skipped: an hour lost for an hourly job, a day for a daily one.
 */
const LATEST_GATED_MINUTE = LOW_POWER_CRON_WINDOW_MINUTES - 2;

function launchDaySchedules(): Array<{ path: string; schedule: string }> {
  return [
    ...readFileSync(
      join(REPO_ROOT, 'docs', 'runbooks', 'pre-launch-cost-posture.md'),
      'utf8',
    ).matchAll(/^\| `(\/api\/cron\/[a-z-]+)`\s*\| `[^`]+`\s*\| `([^`]+)`/gmu),
  ].map(([, path, schedule]) => ({ path: path!, schedule: schedule! }));
}

describe('crons fit the database low-power window', () => {
  it('starts every gated cron by minute 3, now and on launch day, so a late call still works', () => {
    expect(LATEST_GATED_MINUTE).toBe(3);
    expect(launchDaySchedules().length).toBeGreaterThan(0);
    const late = [...scheduledCrons(), ...launchDaySchedules()]
      .filter(({ path }) => routeSource(path).includes('lowPowerCronSkip()'))
      .filter(
        ({ schedule }) =>
          !minutesOf(schedule.split(' ')[0]!).some((minute) => minute <= LATEST_GATED_MINUTE),
      )
      .map(({ path, schedule }) => `${path} ${schedule}`);

    expect(late).toEqual([]);
  });

  it('gives every cron a run inside the window, so low-power mode starves none of them', () => {
    const outside = scheduledCrons().filter(
      ({ schedule }) =>
        !minutesOf(schedule.split(' ')[0]!).some(
          (minute) => minute < LOW_POWER_CRON_WINDOW_MINUTES,
        ),
    );

    expect(outside.map(({ path }) => path).sort()).toEqual(
      Object.keys(PUBLISHED_MINUTE_CRONS).sort(),
    );
  });

  it('never gates a job whose published minute is outside the window, which would end it', () => {
    for (const path of Object.keys(PUBLISHED_MINUTE_CRONS)) {
      expect(routeSource(path).includes('lowPowerCronSkip()'), path).toBe(false);
    }
  });

  it('keeps the launch-day schedules inside the window too, so low power can stay on', () => {
    const outside = launchDaySchedules()
      .filter(({ path }) => !(path in PUBLISHED_MINUTE_CRONS))
      .filter(
        ({ schedule }) =>
          !minutesOf(schedule.split(' ')[0]!).some(
            (minute) => minute < LOW_POWER_CRON_WINDOW_MINUTES,
          ),
      )
      .map(({ path, schedule }) => `${path} ${schedule}`);

    expect(outside).toEqual([]);
  });

  it('names every ungated frequent cron with the reason it may wake the database', () => {
    const frequent = new Set(
      scheduledCrons()
        .filter(({ schedule }) => {
          const [minute, hour] = schedule.split(' ');
          return hour === '*' && minutesOf(minute!).length > 1;
        })
        .map(({ path }) => path),
    );
    for (const path of Object.keys(UNGATED_FREQUENT_CRONS)) {
      expect(frequent.has(path), path).toBe(true);
      expect(routeSource(path).includes('lowPowerCronSkip()'), path).toBe(false);
    }
  });

  it('gates every cron that runs more than once an hour, so none keeps the database awake', () => {
    const ungated = scheduledCrons()
      .filter(({ schedule }) => {
        const [minute, hour] = schedule.split(' ');
        return hour === '*' && minutesOf(minute!).length > 1;
      })
      .filter(({ path }) => !(path in UNGATED_FREQUENT_CRONS))
      .filter(({ path }) => !routeSource(path).includes('lowPowerCronSkip()'))
      .map(({ path }) => path);

    expect(ungated).toEqual([]);
  });

  it('runs every cron that is not gated only inside the window, so it shares the hourly wake', () => {
    const late = scheduledCrons()
      .filter(({ path }) => !(path in PUBLISHED_MINUTE_CRONS))
      .filter(({ schedule }) => {
        const [minute, hour] = schedule.split(' ');
        return hour !== '*' || minutesOf(minute!).length === 1;
      })
      .filter(({ schedule }) =>
        minutesOf(schedule.split(' ')[0]!).some(
          (minute) => minute >= LOW_POWER_CRON_WINDOW_MINUTES,
        ),
      )
      .map(({ path, schedule }) => `${path} ${schedule}`);

    expect(late).toEqual([]);
  });
});

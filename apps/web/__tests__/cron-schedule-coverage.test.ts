import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';
import { SWEEP_INTERVAL_MS } from '@/lib/schedules/schedule-time';

/**
 * A cron route that nothing schedules never runs, and nothing says so.
 * expire-organization-invitations shipped and sat idle. This asserts the set
 * of routes and the set of schedules are the same set, so the next one cannot
 * ship unscheduled either.
 */

const REPO_ROOT = resolve(process.cwd(), '..', '..');

function cronRouteNames(): string[] {
  const dir = join(process.cwd(), 'app', 'api', 'cron');
  return readdirSync(dir)
    .filter((entry) => statSync(join(dir, entry)).isDirectory())
    .sort();
}

function scheduledCrons(): Array<{ path: string; schedule: string }> {
  const config = JSON.parse(readFileSync(join(REPO_ROOT, 'vercel.json'), 'utf8')) as {
    crons?: Array<{ path: string; schedule: string }>;
  };
  return config.crons ?? [];
}

describe('cron routes and vercel.json schedules agree', () => {
  it('schedules every cron route that exists', () => {
    const scheduled = new Set(scheduledCrons().map((cron) => cron.path.replace('/api/cron/', '')));
    const unscheduled = cronRouteNames().filter((name) => !scheduled.has(name));

    expect(
      unscheduled,
      `these cron routes exist but nothing runs them: ${unscheduled.join(', ')}`,
    ).toEqual([]);
  });

  it('points every schedule at a route that exists', () => {
    const routes = new Set(cronRouteNames());
    const dangling = scheduledCrons()
      .map((cron) => cron.path.replace('/api/cron/', ''))
      .filter((name) => !routes.has(name));

    expect(dangling, `these schedules point at no route: ${dangling.join(', ')}`).toEqual([]);
  });

  // A sub-daily cron is rejected on the Hobby plan, and the rejection kills the
  // whole deployment rather than just the cron: pushes succeed and no build ever
  // queues. The account moved to Pro on 2026-08-16, so sub-daily is permitted.
  // but only for jobs whose cadence is a deliberate promise, not a housekeeping
  // choice made for our own convenience. Two such promises exist:
  //
  //   product cadence, a customer-facing commitment to how fast something
  //     happens. run-schedules is the cadence users are offered for scheduled
  //     tasks; drain-audit-streams is the near-real-time delivery a SIEM
  //     integration expects, described as streaming on the /workspace posture
  //     page; reclaim-sandboxes frees a paused sandbox's slot against the
  //     per-user cap inside the two hour window PAUSED_SANDBOX_MAX_AGE_MS
  //     promises, which a daily sweep cannot keep; reap-code-turns and
  //     reap-agent-runs end a turn whose invocation died so it reads as ended
  //     and its reservation is released within the lease window plus one
  //     sweep, which is what "still running" means on the page.
  //     recover-reservations returns the quota a dead turn's reservation
  //     still holds, and the promise is the rolling limit itself: a user
  //     told they have reached it must get their allowance back in minutes,
  //     not on the next daily accounting sweep. index-retrieval-documents
  //     makes a new upload or chat searchable and citable in project
  //     answers within minutes of the change, which a daily index cannot.
  //     replicate-object-backups sets the recovery point we publish: whatever
  //     gap this cron leaves is the window of uploads a restore would lose, so
  //     a daily copy would publish a recovery point of a day.
  //     drain-background-jobs is the cadence every queued promise inherits:
  //     the notification and email a finished scheduled run owes its user, the
  //     SIEM delivery, and the agent run an event trigger promises to start
  //     "when it happens" rather than tomorrow. live-artifacts-refresh claims
  //     each live artifact whose readiness check is due and retries a failed
  //     check after a fifteen minute backoff, which a daily sweep would stretch
  //     to a day. sweep-chat-file-intakes re-dispatches a large file's check
  //     whose run died once its lease has passed and frees an abandoned
  //     upload's slot, so the person's file is checked and their slot returned
  //     within minutes rather than the next day.
  //
  //   monitoring, a check that exists to catch a problem before a customer
  //     does. health-probe and page-security-anomalies exist to page someone,
  //     and a daily page is not a page. evaluate-model-rollout is the same
  //     kind of check: it compares each canary and shadow cohort with the
  //     promoted model it may replace and pages on a quality, latency or cost
  //     regression, so a daily page would leave a worse model answering real
  //     traffic for up to a day before anyone was told.
  //     remind-free-quota-renewal tells platform admins when a free quota
  //     gate lapses, the moment every free model stops serving free users,
  //     so a daily check would leave free chat off for up to a day before
  //     anyone was told. These are capped at
  //     MONITORING_MIN_INTERVAL_MINUTES rather than left unbounded, so a
  //     future "every minute" change still fails this test.
  //
  // Adding an entry to either set needs the same test: is the cadence a
  // promise to a customer, or a choice we made for our own convenience?
  //
  // Until launch, several of these run less often than the promise they back,
  // because nobody is using the product; docs/runbooks/pre-launch-cost-posture.md
  // lists each one and the schedule to restore on launch day.
  const PRODUCT_CADENCE_CRONS = new Set([
    '/api/cron/run-schedules',
    '/api/cron/drain-audit-streams',
    '/api/cron/reclaim-sandboxes',
    '/api/cron/reap-code-turns',
    '/api/cron/reap-agent-runs',
    '/api/cron/recover-reservations',
    '/api/cron/index-retrieval-documents',
    '/api/cron/drain-background-jobs',
    '/api/cron/replicate-object-backups',
    '/api/cron/run-auto-reloads',
    '/api/cron/remind-trials',
    '/api/cron/expire-code-trials',
    '/api/cron/notify-upgrade-waitlist',
    '/api/cron/live-artifacts-refresh',
    '/api/cron/sweep-chat-file-intakes',
  ]);
  const MONITORING_CRONS = new Set([
    '/api/cron/health-probe',
    '/api/cron/page-security-anomalies',
    '/api/cron/evaluate-model-rollout',
    '/api/cron/evaluate-slo-burn',
    '/api/cron/remind-free-quota-renewal',
  ]);
  const MONITORING_MIN_INTERVAL_MINUTES = 10;

  function isSubDaily(schedule: string): boolean {
    const [minute, hour] = schedule.split(/\s+/);
    return (
      minute === '*' || hour === '*' || Boolean(hour?.includes('/')) || Boolean(hour?.includes(','))
    );
  }

  function subDailyIntervalMinutes(schedule: string): number {
    const [minute, hour] = schedule.split(/\s+/);
    if (!minute) return 0;
    const minuteStep = minute.match(/^\*\/(\d+)$/);
    if (minuteStep) return Number(minuteStep[1]);
    if (minute === '*') return 1;
    const hourStep = hour?.match(/^\*\/(\d+)$/);
    if (hourStep) return Number(hourStep[1]) * 60;
    // A fixed minute of every hour runs once an hour. Reading it as 0 would
    // have measured an hourly schedule as more frequent than every minute.
    if (hour === '*' && /^\d+$/.test(minute)) return 60;
    // A fixed minute of a fixed hour runs once a day. Reading it as 0 measured
    // a daily check as more frequent than every minute.
    if (/^\d+$/.test(minute) && hour && /^\d+$/.test(hour)) return 24 * 60;
    // A list of minutes within every hour runs on the smallest gap between two
    // of them, wrapping across the hour boundary: `5,35 * * * *` is every 30
    // minutes, not every minute and not never.
    if (hour === '*' && /^\d+(?:,\d+)+$/.test(minute)) {
      const minutes = minute
        .split(',')
        .map(Number)
        .sort((left, right) => left - right);
      const gaps = minutes.map((value, index) =>
        index === 0 ? value + 60 - minutes[minutes.length - 1]! : value - minutes[index - 1]!,
      );
      return Math.min(...gaps);
    }
    return 0;
  }

  it('keeps every housekeeping schedule daily or less frequent', () => {
    const unexpected = scheduledCrons().filter(
      (cron) =>
        isSubDaily(cron.schedule) &&
        !PRODUCT_CADENCE_CRONS.has(cron.path) &&
        !MONITORING_CRONS.has(cron.path),
    );

    expect(unexpected.map((cron) => `${cron.path} @ ${cron.schedule}`)).toEqual([]);
  });

  it('keeps monitoring crons at or above their stated minimum interval', () => {
    const tooFrequent = scheduledCrons().filter(
      (cron) =>
        MONITORING_CRONS.has(cron.path) &&
        subDailyIntervalMinutes(cron.schedule) < MONITORING_MIN_INTERVAL_MINUTES,
    );

    expect(tooFrequent.map((cron) => `${cron.path} @ ${cron.schedule}`)).toEqual([]);
  });

  it('keeps every frequent job on the schedule its pre-launch runbook row names', () => {
    const rows = readFileSync(
      join(REPO_ROOT, 'docs', 'runbooks', 'pre-launch-cost-posture.md'),
      'utf8',
    )
      .split('\n')
      .map((line) => /^\| `(\/api\/cron\/[a-z-]+)`\s*\| `([^`]+)`\s*\| `([^`]+)`/u.exec(line))
      .filter((match): match is RegExpExecArray => match !== null);
    const scheduled = new Map(scheduledCrons().map((cron) => [cron.path, cron.schedule]));

    // Twenty jobs ran more often than daily; the runbook must name all of them.
    expect(rows.length).toBe(20);
    const off = rows
      .filter(([, path, now, launch]) => ![now, launch].includes(scheduled.get(path!)))
      .map(([, path]) => `${path} @ ${scheduled.get(path!)}`);
    expect(off, 'these jobs are on a schedule the runbook does not list').toEqual([]);
  });

  it('runs the schedule sweep at the cadence the product offers users', () => {
    const sweep = scheduledCrons().find((cron) => cron.path === '/api/cron/run-schedules');
    expect(sweep, 'the user-schedule sweep must be scheduled').toBeDefined();

    const sweepMinutes = SWEEP_INTERVAL_MS / 60_000;
    expect(
      sweep?.schedule,
      `vercel.json must fire the sweep every ${sweepMinutes} minutes to match SWEEP_INTERVAL_MS, ` +
        'or users are offered schedules the platform never runs',
    ).toBe(`*/${sweepMinutes} * * * *`);
  });
});

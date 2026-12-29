# Pre-launch cost posture

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

Until launch nobody uses the product and nobody can pay, so the scheduled jobs that only matter
with real users run less often. This page lists every job that ran more often than daily, the
schedule it has now, and the schedule to restore on launch day. `vercel.json` is the schedule;
`apps/web/__tests__/cron-schedule-coverage.test.ts` fails if one of these jobs is on neither the
"Now" nor the "Launch day" value, so this table cannot drift from it.

## Launch-day checklist

1. In `vercel.json`, set each job in the table below to its "Launch day" schedule.
2. Run `pnpm --filter @agiworkforce/web exec vitest run __tests__/cron-schedule-coverage.test.ts __tests__/cron-low-power-window.test.ts`
   and `node scripts/check-cron-contract.mjs`; the second asks for the `overlapSafe` entry of any
   job that fires more often than its `maxDuration`.
3. Confirm `AGI_DB_LOW_POWER` is unset in Production, or decide to keep it (see below).
4. Update the cadence table in `knowledge-base/40-systems/observability-and-operations.md`, the
   detector table in `docs/runbooks/incident-response.md` and the object storage row in
   `docs/runbooks/business-continuity.md`.

## The 20 jobs

| Job                                   | Now            | Launch day                 | Why                                                                                                                                                                                             |
| ------------------------------------- | -------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/cron/live-artifacts-refresh`    | `0 7 * * *`    | `*/15 * * * *`             | Re-checks live artifacts; a failed check retries after 15 minutes. The view has a manual refresh.                                                                                               |
| `/api/cron/notify-upgrade-waitlist`   | `2 7 * * *`    | `4,19,34,49 * * * *`       | Tells waitlisted accounts when paid upgrades open; no one can pay yet. Email retries back off 15 minutes.                                                                                       |
| `/api/cron/remind-trials`             | `6 7 * * *`    | `13 * * * *`               | Reminds a trial at least two days before it converts; the daily run looks three days ahead.                                                                                                     |
| `/api/cron/run-schedules`             | `*/15 * * * *` | `*/15 * * * *`             | Kept: two tests pin it to `SWEEP_INTERVAL_MS`. The Schedules screen and schedule tool offer the effective sweep, `scheduleSweepIntervalMs()`: hourly while `AGI_DB_LOW_POWER` is on.            |
| `/api/cron/reclaim-sandboxes`         | `11 * * * *`   | `11 * * * *`               | Kept: the privacy and security pages publish the hourly sandbox cleanup and the minute; it also stops E2B spend.                                                                                |
| `/api/cron/reap-code-turns`           | `5 * * * *`    | `5,20,35,50 * * * *`       | Ends a turn whose invocation died; only matters when a turn dies.                                                                                                                               |
| `/api/cron/index-retrieval-documents` | `1 * * * *`    | `*/10 * * * *`             | A new upload becomes searchable at the next run, so an upload waits up to an hour instead of ten minutes. Hourly is the floor.                                                                  |
| `/api/cron/sweep-chat-file-intakes`   | `2 * * * *`    | `*/5 * * * *`              | Recovery path only: re-dispatches a check whose run died and frees abandoned uploads. A normal upload does not wait on it. Hourly is the floor.                                                 |
| `/api/cron/reap-agent-runs`           | `10 * * * *`   | `10,25,40,55 * * * *`      | Ends a cloud agent run whose invocation died, shrinks the event log of runs finished three days ago, and deletes old runs that belong to no saved chat.                                         |
| `/api/cron/recover-reservations`      | `0 * * * *`    | `0,15,30,45 * * * *`       | Returns quota a dead turn still holds. Until launch no one is told they hit a limit.                                                                                                            |
| `/api/cron/run-auto-reloads`          | `4 7 * * *`    | `7,17,27,37,47,57 * * * *` | Charges auto-reload top-ups; checkout is off, so there is nothing to charge.                                                                                                                    |
| `/api/cron/health-probe`              | `*/10 * * * *` | `*/10 * * * *`             | Kept: a test pins it, and its failure streak expires after 1800 seconds, so an hourly probe would never see a second miss and never page.                                                       |
| `/api/cron/evaluate-slo-burn`         | `5 * * * *`    | `5,35 * * * *`             | The fast burn window is one hour, so hourly still sees every hour; a daily run would see one hour in 24.                                                                                        |
| `/api/cron/replicate-object-backups`  | `10 7 * * *`   | `6 * * * *`                | Copies from a queue for 200 seconds a run, so daily is enough only while uploads are few. Neither /trust, /sla nor the privacy page publishes a backup interval; no recovery point is promised. |
| `/api/cron/expire-code-trials`        | `6 * * * *`    | `6 * * * *`                | Kept: it flips an ended code trial to Free, and nothing read confirmed access checks the end date themselves, so daily could extend paid access by up to a day.                                 |
| `/api/cron/drain-audit-streams`       | `*/30 * * * *` | `*/30 * * * *`             | Kept: the /enterprise page and the support claims say batches drain every thirty minutes, and a test ties the page to this schedule.                                                            |
| `/api/cron/drain-background-jobs`     | `*/5 * * * *`  | `*/5 * * * *`              | Kept: the privacy page says the job runner runs every few minutes, and it drives image generation, data export mail, device revocation and event triggers a user waits on.                      |
| `/api/cron/page-security-anomalies`   | `*/30 * * * *` | `*/30 * * * *`             | Kept: its alert rules count the last 30 and 60 minutes, so an hourly run would miss most bursts. It answers from a Redis marker without the database while quiet.                               |
| `/api/cron/evaluate-model-rollout`    | `5 * * * *`    | `5 * * * *`                | Kept: it scores the previous one-hour window each run, so a daily run would skip 23 of 24 windows.                                                                                              |
| `/api/cron/remind-free-quota-renewal` | `8 7 * * *`    | `5 * * * *`                | Pages when a free quota gate is about to lapse; with no users a lapse harms no one.                                                                                                             |

## The database stays awake because of the jobs that stay

Neon bills compute until it suspends about five minutes after the last query. With
`AGI_DB_LOW_POWER=1`, every job that calls `lowPowerCronSkip()` answers without the database after
minute 14 of the hour, so the database wakes in the first 15 minutes of each hour and the remaining
frequent jobs (`drain-background-jobs` at :00, :05, :10, `health-probe` at :00, :10) set that
window. `audit/live-check/neon-free-plan-readiness.md` records the variable as enabled in Production
on 31 October; `knowledge-base/40-systems/observability-and-operations.md` marks it unknown. Check it
first: with it unset, `drain-background-jobs` every five minutes keeps the database awake all day,
and no change to the other jobs helps. Cron jobs alone cannot explain an awake share above about
a third once it is set.

Jobs that can return before touching the database:

- `page-security-anomalies`: yes, when its Redis marker says nothing happened.
- `replicate-object-backups`: yes, only while the backup target is unconfigured (it answers 503).
- `drain-audit-streams`: not today. Its early return needs `false` from
  `hasActiveAuditStreamDestinations()`, which returns only `true` or `null`, so the branch never
  runs.
- every other job queries the database on each run that is not skipped for low power. A cheap
  "nothing due" marker for `drain-background-jobs` and `run-schedules`, set when work is queued,
  would let them skip it; that is a code change for after launch.

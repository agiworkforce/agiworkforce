# Pre-launch cost posture

Status: Current
Owner: Platform lead
Last updated: 2027-01-01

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

| Job                                   | Now            | Launch day                 | Why                                                                                                                                                                                                                                                                  |
| ------------------------------------- | -------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/cron/live-artifacts-refresh`    | `0 7 * * *`    | `*/15 * * * *`             | Re-checks live artifacts; a failed check retries after 15 minutes. The view has a manual refresh.                                                                                                                                                                    |
| `/api/cron/notify-upgrade-waitlist`   | `2 7 * * *`    | `2,17,32,47 * * * *`       | Tells waitlisted accounts when paid upgrades open; no one can pay yet. Email retries back off 15 minutes.                                                                                                                                                            |
| `/api/cron/remind-trials`             | `3 7 * * *`    | `3 * * * *`                | Reminds a trial at least two days before it converts; the daily run looks three days ahead.                                                                                                                                                                          |
| `/api/cron/run-schedules`             | `*/15 * * * *` | `*/15 * * * *`             | Kept: two tests pin it to `SWEEP_INTERVAL_MS`. The Schedules screen and schedule tool offer the effective sweep, `scheduleSweepIntervalMs()`: hourly while `AGI_DB_LOW_POWER` is on.                                                                                 |
| `/api/cron/reclaim-sandboxes`         | `11 * * * *`   | `11 * * * *`               | Kept: the security page publishes the minute and the privacy page that it runs every hour; it also stops E2B spend. It asks the database nothing while no sandbox has expired and no agent waits for a person (`route.test.ts` beside it).                           |
| `/api/cron/reap-code-turns`           | `2 * * * *`    | `2,17,32,47 * * * *`       | Ends a turn whose invocation died; only matters when a turn dies.                                                                                                                                                                                                    |
| `/api/cron/index-retrieval-documents` | `1 * * * *`    | `*/10 * * * *`             | A new upload becomes searchable at the next run, so an upload waits up to an hour instead of ten minutes. Hourly is the floor.                                                                                                                                       |
| `/api/cron/sweep-chat-file-intakes`   | `2 * * * *`    | `*/5 * * * *`              | Recovery path only: re-dispatches a check whose run died and frees abandoned uploads. A normal upload does not wait on it. Hourly is the floor.                                                                                                                      |
| `/api/cron/reap-agent-runs`           | `3 * * * *`    | `3,18,33,48 * * * *`       | Ends a cloud agent run whose invocation died, shrinks the event log of runs finished three days ago, and deletes old runs that belong to no saved chat.                                                                                                              |
| `/api/cron/recover-reservations`      | `0 * * * *`    | `0,15,30,45 * * * *`       | Returns quota a dead turn still holds. Until launch no one is told they hit a limit.                                                                                                                                                                                 |
| `/api/cron/run-auto-reloads`          | `3 7 * * *`    | `3,13,23,33,43,53 * * * *` | Charges auto-reload top-ups; checkout is off, so there is nothing to charge.                                                                                                                                                                                         |
| `/api/cron/health-probe`              | `*/10 * * * *` | `*/10 * * * *`             | Kept: a test pins it. In low power it runs at :00, and again at :10 only to confirm a first miss.                                                                                                                                                                    |
| `/api/cron/evaluate-slo-burn`         | `3 * * * *`    | `3,33 * * * *`             | The fast burn window is one hour, so hourly still sees every hour; a daily run would see one hour in 24.                                                                                                                                                             |
| `/api/cron/replicate-object-backups`  | `1 7 * * *`    | `1 * * * *`                | Copies from a queue for 200 seconds a run, so daily is enough only while uploads are few. Neither /trust, /sla nor the privacy page publishes a backup interval; no recovery point is promised.                                                                      |
| `/api/cron/expire-code-trials`        | `3 * * * *`    | `3 * * * *`                | Kept: it flips an ended code trial to Free, and nothing read confirmed access checks the end date themselves, so daily could extend paid access by up to a day.                                                                                                      |
| `/api/cron/drain-audit-streams`       | `*/30 * * * *` | `*/30 * * * *`             | Kept: the /enterprise page and the support claims say batches drain every thirty minutes, and a test ties the page to this schedule. In low power the run at :30 happens only for a workspace that streams.                                                          |
| `/api/cron/drain-background-jobs`     | `*/5 * * * *`  | `*/5 * * * *`              | Kept: the privacy page says the job runner runs every few minutes, and it drives image generation, data export mail, device revocation and event triggers a user waits on. In low power it runs at :00, and at any other fifth minute only when a queued job is due. |
| `/api/cron/page-security-anomalies`   | `*/30 * * * *` | `*/30 * * * *`             | Kept: its alert rules count the last 30 and 60 minutes, so an hourly run would miss most bursts. It answers from a Redis marker without the database while quiet.                                                                                                    |
| `/api/cron/evaluate-model-rollout`    | `1 * * * *`    | `1 * * * *`                | Kept: it scores the previous one-hour window each run, so a daily run would skip 23 of 24 windows.                                                                                                                                                                   |
| `/api/cron/remind-free-quota-renewal` | `1 7 * * *`    | `1 * * * *`                | Pages when a free quota gate is about to lapse; with no users a lapse harms no one.                                                                                                                                                                                  |

## How long the database is awake

Neon bills compute until it suspends about five minutes after the last query, and on the Free plan
the site stops when the month's 100 CU-hours are used. With `AGI_DB_LOW_POWER=1`, confirmed working
in Production on 2027-01-01, every job that calls `lowPowerCronSkip()` answers without the database
from minute 5 of the hour (`LOW_POWER_CRON_WINDOW_MINUTES`), and every hourly or daily job starts
before then. With the mode unset, `drain-background-jobs` alone keeps the database awake all day.

| At 0.25 CU                                           | Awake each hour  | In a month of 31 days |
| ---------------------------------------------------- | ---------------- | --------------------- |
| Before, nobody there: jobs from :00 to :11, measured | about 20 minutes | about 62 CU-hours     |
| Before, with three crawler starts an hour, estimated | up to 35 minutes | up to 108 CU-hours    |
| Now, nobody there: jobs from :00 to :03, computed    | about 9 minutes  | about 28 CU-hours     |
| Now, with the same crawlers, computed                | about 10 minutes | about 31 CU-hours     |
| The most the plan allows                             | 32 minutes       | 100 CU-hours          |

The sum is hours in the month, times awake minutes divided by 60, times 0.25. Three jobs keep a minute
outside the window because a public page prints it: `purge-security-audit-logs` (02:07) and
`purge-deleted-accounts` (04:07), which add about 3 minutes each a day, and `reclaim-sandboxes`.
Moving one of them changes legal text.

What may still wake it outside the window, each for about five minutes:

- a person signed in, whose open page asks for news every minute while it is used;
- `drain-background-jobs`, when a job that is due waits. `apps/web/lib/jobs/due-marks.ts` keeps the
  due times in the key-value store, so the drain knows without asking the database;
- `drain-audit-streams` at :30, for a workspace that streams its audit events;
- `health-probe` at :10, after a miss at :00;
- `page-security-anomalies`, when a security event was written since its last run;
- `reclaim-sandboxes`, when a sandbox or an agent's cloud computer needs settling;
- a public address that still reads Postgres, in the table below;
- the running steps of an agent, a file check or a video, which are somebody's work.

On 2027-01-01 three starts out of three between the jobs came from a crawler on a page for one
connector or one plugin, two of them for a name that does not exist.

| Public address                                                                                                                   | Reads Postgres                                                                                                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/connectors/mcp-directory` and every page under it, a name that does not exist included                                         | At the top of each hour, by the health probe, while the jobs have the database up. A visit reads it only after a deployment or a change                                                                              |
| `/plugins`, `/plugins/<name>`, `/apps`                                                                                           | The same                                                                                                                                                                                                             |
| `/pricing`                                                                                                                       | The checkout switch: by the health probe each hour while checkout is closed, and every 15 minutes with visitors once it is open. The notices: only while the last probe, or a request since, found the database down |
| `/api/connectors/directory/icon`                                                                                                 | Once for each new picture, then the CDN keeps it for 30 days                                                                                                                                                         |
| `/status`, `/api/health`                                                                                                         | On each look, cached for 60 seconds, because they report what is true now. Never point a monitor at them                                                                                                             |
| `/api/version`                                                                                                                   | At most once a minute on each server. Deploy checks use it; do not poll it                                                                                                                                           |
| `/share/<token>`, `/shared-artifact/<token>`, `/share/schedules/<token>`                                                         | On each visit with a well-formed token, and not cached: a link someone revoked must stop at once                                                                                                                     |
| `/trial/cancel`, `/github/connect`                                                                                               | Only with the token from our own mail or from GitHub                                                                                                                                                                 |
| `/api/plugins`, `/api/plugins/<name>`, `/api/connectors/directory`                                                               | When the CDN copy is older than its minute or hour. `robots.txt` closes `/api` to crawlers                                                                                                                           |
| The sitemap, `robots.txt`, feeds, `llms.txt`, share images, `/skills`, `/gallery`, `/connectors`, `/login`, `/` and the articles | Never                                                                                                                                                                                                                |

A charge still reads the checkout switch itself, and whatever installs a plugin or connects a
connector still reads the directory itself (`lib/server/published-list.ts`,
`lib/server/published-readings.ts` and `lib/server/database-sighting.ts` in `apps/web`).

## When a public page shows a change

Each list has an edition, a mark in the key-value store that is part of the cache key. The refresh
jobs and every action on a plugin release announce the change, make it, and write a new edition, so
a visit a few seconds later reads the list again.

| What happened                                                              | A page shows the change                                                                                  |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| The change went through                                                    | on the next visit                                                                                        |
| The new edition could not be written                                       | within 5 minutes. The operator's answer, or the refresh job, fails and says so; the change itself stands |
| Nothing at all could be written to the key-value store                     | within the hour, and the operator's answer says so. Any further change to that plugin tells the pages    |
| The key-value store cannot be read                                         | within 5 minutes, and visits wake the database that often until it answers                               |
| Somebody changed the tables by hand                                        | at the next full hour                                                                                    |
| Checkout was closed in the founder console and the pages could not be told | within 15 minutes. The console shows a warning, and nothing can be charged from the moment it was closed |

A plugin with a release row that cannot be read is left off the lists, its own page says it cannot
be shown, and the log names the row.

## What people notice in low-power mode

- The notice on our own pages that something is wrong can come up to an hour late when only the
  database failed and no request met it. A request that cannot reach the database clears the last
  good result, and the next page then looks for itself.
- "Working again" is said only by a check made after the last failure was seen. When chat or sign-in
  failed and the database did not, that can wait for the next hourly probe.
- Everything else is in `docs/runbooks/capacity-and-load-testing.md`, "What users notice in low-power
  mode".

## Is the month on pace

Ask Neon's management service, which does not wake the database. The project's id is in the Neon
console and never in this repository:

```bash
node scripts/ops/database-compute-pace.mjs <project-id>
```

It prints what is used, where the month ends at the average so far and at the recent rate, the awake
minutes of each hour, and the latest times the database was awake. It ends with an error when the
month would pass 80 CU-hours.

| Month end at the recent rate | Do                                                                                                                                                                   |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| up to 80 CU-hours            | Nothing. Look again once a week.                                                                                                                                     |
| 80 to 100                    | Find the cause: compare the printed start times with the request log of that minute. A start outside :00 to :04 and no visitor beside it is a new leak.              |
| over 100                     | The same, today. If the cause is people, the paid plan is the owner's decision, and it has to be made before the allowance ends: the site and the apps stop with it. |

Neon says these counters lag and are not its bill; the console has the billed figure.

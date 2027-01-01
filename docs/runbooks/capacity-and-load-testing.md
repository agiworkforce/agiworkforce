# Capacity and load testing

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

What the system's limits are, which of them are measured, and how to measure the
rest. `tools/load-test` holds the scenarios; this file holds the targets and the
rules for believing a result.

**Nothing here claims a proven capacity.** `AGENTS.md` section 8 is the rule: a
concurrency figure is a target that must be proven by measurement and never
claimed without a live run behind it. Every row below is marked either measured,
with the run that measured it, or unmeasured, with the scenario that would. No load
run is recorded in `docs/research/` or `audit/ledger/verification-records.jsonl`
(read again 2026-12-26), so every row is unmeasured.

**Where production runs today:** on Vercel and Neon
(`docs/architecture/infrastructure.md`, "Where production runs today"). The limits of
our own machine are in "One machine" below and apply only after the move.

The product's non-functional targets as a whole (availability, latency, error
budgets, retention, recovery) are indexed by owner in
`docs/product/non-functional-requirements.md`.

## Where the numbers live

Load scenarios and their thresholds live in `tools/load-test`. Every other
number a scenario measures against (objectives, burn windows, rate limits, plan
concurrency, pool sizing, attachment size) has the owner named in
`docs/product/non-functional-requirements.md`.

A threshold in a load scenario must come from one of those owners. A scenario
that invents its own target is measuring against an opinion, and its own
comment says so where that is currently the case.

## Capacity targets and their current state

| Dimension                       | Target                                            | State                                                       | Instrument                          |
| ------------------------------- | ------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------- |
| Concurrent streaming turns      | to be established by a run                        | unmeasured                                                  | `tools/load-test/chat-streaming.js` |
| Search over user history        | availability objective in the catalogue           | unmeasured latency                                          | `tools/load-test/search.js`         |
| Durable run throughput          | to be established by a run                        | unmeasured                                                  | `tools/load-test/durable-runs.js`   |
| Large request bodies            | the chat attachment policy, enforced in the route | enforced, unmeasured under load                             | `tools/load-test/large-uploads.js`  |
| Conversation and message volume | horizontal, on Postgres indexes                   | unmeasured                                                  | no scenario yet                     |
| Connector directory size        | data-driven, no per-connector cost at read        | unmeasured                                                  | no scenario yet                     |
| Remote-control fleet size       | one host per paired companion                     | unmeasured                                                  | no scenario yet                     |
| Provider rate limits            | per credential, with breakers                     | reacts correctly per credential; fleet behaviour unmeasured | no scenario yet                     |

The four dimensions with no scenario are the honest gaps. Two of them
(conversation volume, connector directory) need a seeded dataset far larger than
any test account holds, which is the work, not the script.

## Resource dimensions and who owns them

| Resource              | Bounded by                                                                                                                                     | Watched where                       |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Database connections  | `poolSize` in `apps/web/lib/server/db-pool-tuning.ts`                                                                                          | not alerted                         |
| Key-value throughput  | the provider's quota                                                                                                                           | a dead store closes the chat path   |
| Queue workers         | the durable runtime's own concurrency                                                                                                          | not configurable in this repository |
| CPU and memory        | the hosting platform's function limits                                                                                                         | platform dashboards, not in repo    |
| Object storage        | the store's own quota                                                                                                                          | platform dashboards, not in repo    |
| CDN                   | platform-managed                                                                                                                               | platform dashboards, not in repo    |
| Streaming connections | one active turn per conversation (`conversation-turn-admission.ts`), and a per-user concurrent turn ceiling by plan (`acquireManagedTurnSlot`) | per-request                         |
| Notification sends    | the generic rate limiter                                                                                                                       | per namespace                       |

Two of these are worth stating plainly rather than leaving implied:

- **There is no global backpressure.** Admission is per conversation and, for
  managed turns, per user by plan (denied as `plan-excluded`, `ceiling-reached`
  or `limiter-unavailable`), tier-scaled rate limits multiply by the plan's
  concurrent turn ceiling (`resolveTierRateLimit`), and video generation
  has its own slot. Nothing sheds load across the whole process, so
  the first symptom of saturation is latency rather than refusal. A run that
  finds the ceiling should say which of the two it hit.
- **The key-value store is a hard dependency of the completion path.** When it
  is unreachable, every completion is refused, because the limits fail closed.
  When its allowance is used up, the limiter counts in each running copy of the
  app instead and most turns go on, with weaker limits
  (`isSharedStoreQuotaExhausted` in `apps/web/lib/rate-limit.ts`). Both are
  capacity dimensions even though they look like availability ones, and the health
  probe pages on both (`docs/runbooks/incident-response.md`, Severity).

One cost grows with the people who use AGI Desktop:

- **AGI Desktop reads the run of a turn its page no longer shows.** A send whose
  response named no run costs no read. One that named a run costs one read two
  seconds after its end, and one cut off before the response a few in the first
  seventeen seconds. A run that goes on unshown is read every five seconds, and
  all of them together at most 24 times a minute for each window, which leaves
  room in the 120 a minute of `agent-run-follow` for the open chat. Without an
  answer the pause doubles up to a minute (`use-server-turns.ts`). Counted in
  tests, not measured under load.

## Running on the Neon Free plan

The Free plan caps two things a quiet deployment can still exhaust: public network
transfer (5 GB a month, every byte Postgres sends to Vercel, CI or a script) and
compute hours (a compute that never idles for five minutes never suspends).
Both limits read on 2026-12-05 at https://neon.com/docs/introduction/plans.

- **Transfer.** The connector directory snapshot lives in `mcp_response_cache`
  under two keys. `v2` holds it brotli-compressed (`br64:` prefix); `v1` keeps
  the plain JSON an older build reads. A snapshot write refreshes both rows, so
  a rollback still serves the full directory. This build reads `v2` when no
  legacy row exists or its stamp is newer than `v1`, otherwise it reads the
  legacy row, including changes an older build made during a rollback. It then
  refreshes `v2` with an insert if absent or a replacement conditional on the
  stamp it read, avoiding replacement of a concurrently refreshed `v2` row.
  An ingest refuses to merge onto a row it cannot decode. The icon route reads the small
  `connectors.directory.icon-index` row instead of the snapshot. Icons and the
  public directory listing carry `Vercel-CDN-Cache-Control` with `Vary: Origin`,
  so repeat visits are served by the CDN, not the database.
- **Compute.** Set `AGI_DB_LOW_POWER=1` in Production. Crons that run more than
  once an hour then do their work only in the first
  `LOW_POWER_CRON_WINDOW_MINUTES` (5) minutes of each UTC hour and answer
  `{"skipped":"db_low_power"}` otherwise, and every hourly or daily cron is
  scheduled inside that window, so the database wakes once an hour.
  `apps/web/__tests__/cron-low-power-window.test.ts` keeps new crons inside it
  and names the three whose minute a public page prints. What else can wake it,
  and how to read the month's pace, is in
  `docs/runbooks/pre-launch-cost-posture.md`.
- **What users notice in low-power mode.** Scheduled tasks can start up to an
  hour late; the missed-run grace widens to two hours, so a late run still
  runs, though the schedule screen still describes the 15-minute cadence.
  A queued background job runs within five minutes of falling due; what the drain
  finds by itself (a job whose worker died, an overdue support case) and the
  reapers wait for the next hour. The health probe runs only at :00, and at :10
  to confirm a miss, so an outage can go unpaged
  for up to about 70 minutes (`docs/runbooks/incident-response.md`). Reservation recovery
  runs hourly too, so a reservation stranded by a dead turn can hold a user's
  quota and show "limit reached" for up to an hour; turn the mode off for
  heavy testing. Retrieval indexing on upload is unaffected (it runs as a
  workflow).
- **Leaving low-power mode.** Remove the variable and redeploy once real traffic
  arrives or the plan changes; the cron schedules need no edit.

## One machine

After the move the whole product shares one virtual machine
(`docs/architecture/infrastructure.md`). Nothing scales by itself there, so its
size is the ceiling.

| Resource               | Set in                                                                                                           | What to expect when it is reached                                   |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Processor, memory      | `LIVE_CPUS` and `LIVE_MEMORY_GB` in `infrastructure/self-host/live.sh`                                           | Everything slows together                                           |
| Memory per program     | `share_memory` in `infrastructure/self-host/host.sh`, and `mem_limit` in `infrastructure/self-host/compose.yaml` | The program is stopped and started again; answers being written end |
| Database connections   | `max_connections` in the same compose file, against the pools in `apps/web/lib/server/db-pool-tuning.ts`         | New work waits for a connection                                     |
| Disk                   | `LIVE_DISK_GB` in `infrastructure/self-host/live.sh`                                                             | The database stops writing. `live.sh check` warns before            |
| Second copy of the app | None. The workflow store works for one machine only                                                              | An update or a crash is felt by everybody                           |

The memory the app takes at rest and under page requests was measured once, on Linux; the figures and what
they leave out are in `docs/runbooks/self-host.md`, "Moving to a rented server". Long chats, file work and
the nightly restore of a grown database were not measured. Do that on the Mac before the switch, not after.

**When to leave one machine:** answers wait although the vendors are fast, memory stays near its limit for
days, or people pay and an evening's outage is no longer acceptable. The next step is the rented server, then
two copies of the app and a managed database; the estimate behind that order is in
`docs/decisions/2026-12-25-zero-infrastructure-cost.md`, "How it grows to 10,000 monthly users". It is an
estimate.

## Running a load test

`tools/load-test/README.md` has the commands and the environment variables. Five
rules decide whether a run means anything:

1. **Never against production.** A load run against the live service is an outage
   you scheduled. Use a preview deployment sized like production and record which
   one.
2. **Verify the instrument.** The generator is a source like any other. Record
   where it ran and its own saturation; discard a run where the generator gave
   out before the target did.
3. **A failing threshold is the result.** Relaxing it to get a green run deletes
   the measurement. Change the target here, with the reason, or fix the system.
4. **One variable per run.** Changing the concurrency and the instance size in
   the same run answers neither question.
5. **Report the shape.** A p95 that holds while the error rate climbs is a system
   shedding load, which is a different finding from one that is coping.

## Recording a result

A completed run belongs in `docs/research/` with its date, the target
deployment, the scenario, the environment variables it ran with, and the raw k6
summary. Then, and only then, update the state column in the table above and,
where the run establishes a durable objective, promote it into
`apps/web/lib/server/slo/catalogue.ts`, which the alerting reads. The public pages
show what was measured and no objective, so a new number there promises nothing to
customers.

Do not write a capacity figure onto a public page from a run that is not
recorded that way. The claim-honesty tests exist to catch exactly that.

# Release Rollback Runbook

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

Until 2026-09-18 the only rollback in this repository was a step inside the job
that deployed, and that step still exists. It fires on `failure()` of the same
run, which covers exactly one case: the deploy job noticed its own build was bad and was still alive to say
so. A build that verified and broke an hour later, a job the runner killed, a
cancelled run, and any regression found by a human all had no path at all.

This runbook describes the path that does not depend on the deploying run.

**Where production runs today:** on Vercel and Neon, read 2026-12-26 (`docs/architecture/infrastructure.md`,
"Where production runs today"), and this page is about that home. Production is deployed by hand, because
`Deploy Production Surfaces` is disabled, so in practice a rollback starts from a laptop ("From a laptop",
below). After the move the way back is `live.sh update` with the commit that ran before: `docs/runbooks/self-host.md`,
"Living with it".

**First decide what is wrong.** A vendor that is down is not a release (`docs/runbooks/provider-outage.md`), one
bad capability has a kill switch that needs no deployment, and damaged data needs a restore
(`docs/runbooks/database-backup-restore.md`). Roll back when the failure began with a deployment and the version
before it was well.

## What production is serving, and what it did last

`/admin/releases` (platform operators only) answers four questions from rows,
not from configuration:

- the commit, deployment id, environment and region this instance is running,
  read from `/api/version`'s own sources;
- whether the migration ledger's newest production record for `web` agrees with
  that commit, which is how a promotion that never recorded itself shows up;
- every promotion, rollback, failed verification and drill in
  `public.release_events`, newest first, with its actor and workflow run;
- whether the audit trail's hash chain is intact.

The same data is available at `GET /api/admin/releases`.

## Deploying by hand: migrations first

`deploy-production.yml` verifies the schema ledger (`pnpm db:migrate -- verify`)
and records the migration state a deployment serves, but it never applies a
migration to production. A manual production deploy therefore starts with the
migrations:

0. Build the candidate deployment without promoting it, so no migration is applied for code that
   does not build (`docs/decisions/2026-11-28-recorded-founder-instructions.md`, R-03).
1. Apply every pending migration (no backup or rehearsal branch, D-2026-12-03-02)
   with `pnpm db:migrate -- apply --target production --confirm-production`.
   Record the new applied-through number in
   `scripts/config/production-migrations-applied.json`.
2. Only then probe and promote the new code.

Migration 0453 (`mandatory_inference_restrictions`) makes the order load-bearing. A cold
instance reads that table before it serves managed traffic and refuses all of it when the
table is missing, so promoting the code before step 1 takes managed inference down on every
fresh instance rather than on one route. Apply 0453 first, as part of the single apply from 0426
onward, and confirm it with `pnpm db:migrate -- verify` before step 2.

The production record in `scripts/config/production-migrations-applied.json` reads applied
through 0486 on 2026-12-21, so production has 0453; the order matters again for any
environment that has not applied it. Migrations 0487 to 0490 are on `main` and not applied. The database is
recorded as paused until about 2027-01-01, so they cannot be applied before it answers again, and no code that
needs them may be promoted until then.

Migration 0488 (`usage_credits_without_a_plan`) comes before the code that ships with it, even
though the feature is switched off, and the order is as load-bearing as with 0453. Every step of a
chat with tools, of a task and of Deep Research asks a function of 0488 for its hold, so without it
those turns fail for every paid plan with a billing error. Besides that, buying credits answers 503, a paid credit purchase
is not credited until Stripe's retry after the migration, top-up refunds, lost and won disputes and
fraud warnings on purchases fail and are retried, a plan upgraded in the middle of its period is not
credited, the refund console cannot look an account up, credit balances read as unknown and the
usage-credits switch does not save. Free's own chat is not affected. Apply it with 0487 in step 1.

Migration 0489 (`feedback_report_identity`) comes before its code too. Every report, bug report and
answer rating names two new columns of `feedback`, so without it none of them is stored; the apps keep
an unsent report and try again, a rating is lost. Migration 0490 (`product_improvement_engine`) adds
tables and one index on `provider_cost_events`. Model calls cannot write their cost while that index
is built, so look at the size of the table first and apply it at a quiet time. It comes before its code
as well: deleting an account takes its owner's name off the problems
they had in charge, so without the table every account deletion fails. The engine itself is off until
the founder switches it on; until then its console pages fail and each job drain logs three errors.

Migration 0491 (`council`) may come before or after the code that ships with it. Until its tables exist
every app says that Council is not available yet, and nothing else reads them. Turning the feature flag
`council.release` or the entitlement `can_use_council` off closes Council without a deploy; a council
that runs is held before its next call and can be resumed once it is open again. Its down migration deletes every council with its report; answers in the chats stay.

Nothing refuses a deploy made in the wrong order. `pnpm check:migration-dependencies` fails in the
repository, but an entry in its allowlist passes it, and a deploy by hand with the Vercel CLI runs
no check at all. The deploy workflow does stop on a pending migration, but it is disabled. Compare `appliedThrough` in the
production record with the newest file in `apps/web/db/neon` before step 2. A version that is ahead of its
database starts all the same and logs the error `migrations_missing` once per server start, with both numbers:
look for it in the logs right after promoting.

Code that reads a table or column from a migration production has not yet applied
is written for this order. `pnpm check:migration-dependencies` fails any such
reference that `scripts/config/migration-dependency-allowlist.json` does not name
by file and migration number. Promoting that code before step 1 breaks the routes
that read the new schema until the migration is applied, and a rollback does not
undo the migration (see "What the rollback does not do").

## Before credits without a plan are switched on

The switch is "Credits without a plan" in the founder console (`platform.pay_per_use`). Turn it on only
when all six hold; turning it off again keeps every balance and stops it from paying on Free.

- [ ] The reviews' findings are fixed, with their tests passing on the release commit: `run-holds.live.test.ts`,
      `paid-turns-keep-room.live.test.ts` and `credit-purchase-limits.live.test.ts` in
      `apps/web/lib/services/__tests__/`.
- [ ] 0488 was applied before the code, and `LOG_SALT` is set in production and never changes again.
      It keys the hash that counts one card across accounts: a new value forgets every card.
- [ ] The live webhook endpoint receives fraud warnings, disputes, refunds, asynchronous payments and
      expired sessions. The event names are in `audit/decisions/founder-actions.md`.
- [ ] A run in Stripe's test mode covered a purchase, 3-D Secure, a delayed and a failed payment, one
      event delivered twice and out of order, a partial and a full refund, a dispute won and one lost, a
      fraud warning, auto reload, Link, a wallet, and a live event refused by a test key.
- [ ] A real task longer than 210 seconds and a real research run, each on a nearly empty balance, cost
      the account what the provider charged for them, and passed the balance by one call at the most.
- [ ] A named person clears the holds that stay after a lost dispute (Admin > Refunds, "Clear hold").

## Rolling production back

Rollback is a **workflow dispatch**, not a step in the deploy run.

**Deploy Production Surfaces** is disabled by hand on GitHub (since 2026-11-11, read again
2026-12-26), and production is deployed with the Vercel CLI. Until somebody enables the workflow,
use the laptop path under these steps.

1. Actions -> **Deploy Production Surfaces** -> **Run workflow**.
2. Set `rollback` to true and give `rollback_reason` a sentence. The reason is
   required; it is what the audit trail records and what the postmortem reads.
3. Leave `rollback_to` empty unless you know which deployment you want. Empty
   picks the newest READY production deployment created **before** the one
   serving now, which is not the same as "the newest READY deployment": after a
   previous rollback the build that was reverted away from stays READY and is
   newer than the one actually serving.
4. Approve the `production-web` environment when GitHub asks. The rollback takes
   the same approval as a deploy, deliberately: it changes what users get.

The job builds nothing. It calls
`POST /v1/projects/{projectId}/rollback/{deploymentId}`, appends a
`rolled_back` row to the release audit trail, then re-runs
`scripts/verify-deployment.mjs` against the public apex. An audit write that
fails after the provider accepted the rollback is a workflow warning, not a
failure, so the serving-path verification still runs.

### The rollback floor

`scripts/config/rollback-floor.json` holds the oldest web deployment production
may be rolled back to. It is `{"web": null}` until the deploy that first carries
a stored-size check on chat files is live, and that deploy's step writes
`{"web": {"deploymentId", "createdAt", "reason"}}` (`createdAt` is the
deployment's creation time in epoch milliseconds, copied from the provider's own
`createdAt`; seconds or a date string are refused or caught below). From then on
`scripts/release/rollback.mjs` refuses a `--to` target created before the floor
deployment, skips such deployments when it chooses one itself, and refuses with
the floor deployment and its reason when none is left; a floor file it cannot
read stops the rollback instead of being ignored. While the floor deployment is
still among the 20 listed, a recorded time that differs from the provider's
stops the rollback, so the drill checks the record. A dry run and the drill
print the floor with its time, and the drill records it. With `web` null the
choice is the one described above. The floor is read from the checkout the script
runs in: run it from an up-to-date `main`, and once the floor has been written
treat "no rollback floor recorded" in a dry run as a stop.

### From a laptop, when Actions is the thing that is down

```sh
export VERCEL_TOKEN=... VERCEL_ORG_ID=... VERCEL_PROJECT_ID=...
export AGI_DATABASE_URL=...   # omit and the act is not audited, only warned about
node scripts/release/rollback.mjs --reason "why production is being reverted"
```

It is an outward action, so it needs the founder's word in that session. Then read
`/api/version` on the public address: `deploymentId` must be the target the script printed. The commit can read
`unknown` for an older hand deploy that sent no Git metadata. `scripts/verify-deployment.mjs` passes only while the
database answers; while it is paused `/api/health` answers 503 and the script fails, so open a public page instead. While the database is paused the audit write fails and the script only warns; write the time and the
reason into the incident record.

Add `--dry-run` to resolve the target and print it without acting. Add
`--to dpl_...` to name the deployment yourself.

### What the rollback does not do

- It does not revert the database. A deployment that ran a destructive migration
  is not recoverable by pointing traffic at an older build; see
  `docs/runbooks/database-backup-restore.md`.
- It does not stop the daily drift alarm from failing. `production-drift` asks
  whether production serves `main` HEAD, and after a rollback it correctly does
  not. That alarm stays red until a fix lands on `main` and deploys, which is
  the honest signal: production is knowingly behind. The alarm is a job of **Deploy Production Surfaces**.
  While that workflow is disabled, as today, it does not run, and nothing tells you that production is behind.

## The drill

`Rollback Drill` (`.github/workflows/rollback-drill.yml`) runs weekly
(cron `43 5 * * 1`, Mondays 05:43 UTC) and on `workflow_dispatch`. Its job
self-tests the resolver, then runs `rollback.mjs --drill`, which resolves the
deployment production would revert to and records a `rollback_drill` row. It
never acts: `--drill` forces dry run, so the only Vercel calls are a project read
and a deployment listing. It reads its credentials from the reviewer-free,
`main`-only environment `production-web-readonly` and fails with a NOT RUN line
until that holds them (`CI-ROLLBACK-DRILL-CONFIG-MISSING-01`); the setup is
`docs/development/ci-and-deploys.md`, "Scheduled checks that need credentials".

**It does not work today.** The scheduled runs of 2026-12-07, 2026-12-14 and 2026-12-21 failed (read through
the GitHub API on 2026-12-26). One of the four secrets the workflow asks for,
`AGI_RELEASE_AUDIT_DATABASE_URL`, cannot be created until the append-only release audit migration lands, so the
drill stays red until then. Do not say that the rollback path was tested.

The logical restore drill in `Recovery Drills` (`db-restore-drill.yml`) is a
separate workflow. It passed on the same days, and it says nothing about rollback.

`/admin/releases` flags the drill as stale after 35 days. A drill that has never
succeeded reads "the rollback path is untested", which is the true statement
until one has.

## The audit trail

`public.release_events` (migration `0263`) is append-only and hash chained.

- The only supported write is `public.append_release_event(...)`, which computes
  the chain under an advisory lock so two concurrent writers cannot both claim
  the same predecessor.
- `UPDATE` is refused for every role, including the owner connection the deploy
  path holds. `DELETE` is refused for any row inside the 400 day retention
  window, so the trail ages out but cannot be edited or cleared after an
  incident.
- Editing a row in place breaks every link after it, which the dashboard reports
  as a broken chain naming the first bad id.

## Credential surface

The rollback path needs `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` and
`AGI_DATABASE_URL`. That is the same set the deploy job already holds, and no
new secret was introduced. The `production-web` environment gates the acting
job; the weekly drill runs without that gate because `--drill` cannot act.

## Mobile: what can be stopped, and how fast

A shipped mobile binary cannot be rolled back: the store decides what a phone
runs, and a fix to native code waits for a new binary and its review. Each kind
of mobile incident therefore has its own lever, and the fastest one that reaches
the fault is the one to pull.

| The fault is in                         | Lever                                                                                                                                                                                                                                                                                       | Reaches the phone              |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| The server the app talks to             | The web rollback above; the app has no server of its own                                                                                                                                                                                                                                    | On its next request            |
| One capability, on every build          | Its kill switch (`apps/web/lib/feature-flags/kill-switches.ts`), evaluated on the server for every surface                                                                                                                                                                                  | On its next request            |
| One capability, on some builds          | A version disable (`apps/web/lib/feature-flags/version-disable.ts`): the same switch with a version range and a surface list, carrying the sentence the reader is shown and the incident reference support will be asked for                                                                | On its next request            |
| The app's JavaScript                    | None today. The build asks for over-the-air updates (`expo-updates` in `apps/mobile/app.config.js`), but no script or workflow publishes one, and none is published by hand (`docs/runbooks/mobile-store-first-release.md`, D8). The fix is a new binary; until then use the two rows above | After store review             |
| The app's native code                   | A new binary through the store, and the store's staged rollout controls for the one already out                                                                                                                                                                                             | After store review             |
| A whole build that must stop being used | Raising the minimum supported contract version, which answers that build with `CLIENT_UPDATE_REQUIRED`                                                                                                                                                                                      | On its next request, see below |

The last row is weaker on mobile than anywhere else. The server refuses the
build, but `apps/mobile/services/api.ts` does not recognise the refusal: the
reader sees the generic request failure instead of being told to update. It
is a recorded gap in `scripts/check-client-handshake-coverage.mjs`, so a
forced update stops a broken build from being used without telling its reader
why. Prefer a version disable, which the server answers as an ordinary
capability refusal carrying its sentence, until that gap is closed.

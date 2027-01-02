# Release Rollback Runbook

Status: Current
Owner: Platform lead
Last updated: 2027-01-01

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
   Make sure there is a way back first: read "The rollback floor" and "Secrets and the way back" below.
1. Export the production address in the same terminal. `vercel pull` writes a file and exports nothing,
   and `AGI_DATABASE_URL` wins over `DATABASE_URL`, so set that one:

   ```sh
   export AGI_DATABASE_URL="$(neonctl connection-string --project-id <project id>)"
   pnpm db:migrate -- status
   ```

   The first line it prints is the host and the database, without the login. Go on only when that is
   production's. `apply` refuses an address on this computer, and a database that is not at the number
   in `scripts/config/production-migrations-applied.json`. That is staging or another branch, unless
   production was restored to an earlier moment or an apply was not written down: only then, and with
   the host checked, add `--record-differs`.

2. Apply every pending migration (no backup or rehearsal branch, D-2026-12-03-02):

   ```sh
   pnpm db:migrate -- apply --target production --confirm-production
   pnpm db:migrate -- verify
   ```

   A migration and its ledger row are written together or not at all; one that builds an index without
   locking its table, like 0491, may be left unrecorded and is safe to run again. If a file fails, the
   ones before it stay applied: run `status` to see where it stopped, fix the cause and run `apply` again,
   now with `--record-differs`, because production is ahead of its record.
   Record the new applied-through number in `scripts/config/production-migrations-applied.json` and
   commit it. Check the data now: the time in which Neon can go back is short
   (`docs/runbooks/database-backup-restore.md`, "What Neon actually retains").

3. Only then probe the new code. On the candidate's own address, in a browser signed in to Vercel,
   `migration.sequence` at `/api/version` must be the number of the newest migration: it is read from
   the database that build uses. Then promote it.
4. Record what production now serves, or `/admin/releases` shows a mismatch:

   ```sh
   pnpm db:migrate -- record --surface web --commit <the full commit> \
     --target production --confirm-production --deployment-ref <the deployment's address>
   unset AGI_DATABASE_URL
   ```

A tab that was open before the promotion still runs the old version. Every build carries its own
deployment id (`apps/web/scripts/deployment-mark.mjs`), so such a tab reloads by itself when it moves
to another page, and a part of the page it can no longer fetch asks for a reload. With Vercel's Skew
Protection switched on for the project, old tabs also keep the parts they need for as long as its
maximum age says. A tab loaded from a build without an id, which is every one before 2027, has
neither: expect Settings to fail once in it and say so to anyone who asks.

Migration 0453 (`mandatory_inference_restrictions`) makes the order load-bearing. A cold
instance reads that table before it serves managed traffic and refuses all of it when the
table is missing, so promoting the code before step 2 takes managed inference down on every
fresh instance rather than on one route. Apply 0453 first, as part of the single apply from 0426
onward, and confirm it with `pnpm db:migrate -- verify` before step 3.

The production record in `scripts/config/production-migrations-applied.json` reads applied
through 0522 on 2027-01-01, so production has everything named below; the order matters again for any
other environment.

Migration 0488 (`usage_credits_without_a_plan`) comes before the code that ships with it, even
though the feature is switched off, and the order is as load-bearing as with 0453. Every step of a
chat with tools, of a task and of Deep Research asks a function of 0488 for its hold, so without it
those turns fail for every paid plan with a billing error. Besides that, buying credits answers 503, a paid credit purchase
is not credited until Stripe's retry after the migration, top-up refunds, lost and won disputes and
fraud warnings on purchases fail and are retried, a plan upgraded in the middle of its period is not
credited, the refund console cannot look an account up, credit balances read as unknown and the
usage-credits switch does not save. Free's own chat is not affected. Apply it with 0487 in step 2.

Migration 0489 (`feedback_report_identity`) comes before its code too. Every report, bug report and
answer rating names two new columns of `feedback`, so without it none of them is stored; the apps keep
an unsent report and try again, a rating is lost. Migration 0490 (`product_improvement_engine`) adds
tables and one index on `provider_cost_events`. Model calls cannot write their cost while that index
is built, so look at the size of the table first and apply it at a quiet time. It comes before its code
as well: deleting an account takes its owner's name off the problems
they had in charge, so without the table every account deletion fails. The engine itself is off until
the founder switches it on; until then its console pages fail and each job drain logs three errors.

Migrations 0491 to 0506 come before their code as well. Without 0494 a search of files fails and a
project cannot be deleted. Without 0496 live voice does not start. Without 0498 GitHub cannot be
connected, a connected repository is refused, and the GitHub part of a data export cannot be read.
Without 0493 the account of a person who shares a project is not erased until a run after the
migration. Without 0500 the event that ends a plan early fails and is sent again, and without 0495 one
step of the hourly run sweep fails. 0506 corrects a function of 0488, so apply both in the same run:
a renewal between the two writes down what is left of a credit purchase as spent. 0491, 0499 and 0503
build indexes without locking their tables, which can take long on a large one; 0495 holds writes to
`cloud_agent_runs` while it builds one.

Migration 0507 (`council`) may come before or after the code that ships with it. Until its tables exist
every app says that Council is not available yet, and nothing else reads them. Turning the feature flag
`council.release` or the entitlement `can_use_council` off closes Council without a deploy; a council
that runs is held before its next call and can be resumed once it is open again. Its down migration deletes every council with its report; answers in the chats stay.

Migration 0511 (`chat_activity_for_retention`) comes before its code: the release that ships with it writes a
column that 0511 adds whenever a chat is archived, starred, moved or given another model. 0508 and 0509 add
indexes for the support desk; each holds new rows of its table (`feedback`, `support_handoff_sessions`) while
it builds. 0510 closes a read of the support access records to suspended owners and admins and may come at any time.

Migrations 0512 to 0518 come before their code; 0519 to 0521 (row rules on the cost ledger, the guard of the audit trail, the
service tables closed to the customer role) may come before or after it. 0515 is the hard one: without it every Free answer that is
metered is refused. Without 0512 the sync of chats, the audit stream and the backup copy of files ask for what does
not exist. Without 0514 the payer of a Team and an administrator who revoked an access cannot be erased, as today.
Without 0518 disconnecting a Google account fails and the account stays connected. 0513 builds its index while the
table takes writes. 0516 and 0517 replace functions only and may come at any time. 0522 comes before its code: it adds the column that keeps the privacy notice an
account was shown. Without it nobody can accept the terms, so no new account can finish signing up, and data exports
leave out the profile. After 0512 the first run of the
audit stream sends the newest events of a workspace a second time; receivers tell them apart by their id.

These migrations were practised on 2026-12-29 on PostgreSQL 17 with 1.2 GB of made-up data and six writers going on:
0487 to 0521 took 4.2 seconds together and no request waited longer than 0.1 seconds. They also pass for an owner
without superuser rights, as the hosted database has. For such an owner all of them were then taken back one by one on
an empty copy, and the structure was the one of 0486 again, except that two rules no longer check old rows
(`organization_admin_delegations_revoked_pair`, `token_credits_subscription_id_fkey`). Taking a step back drops what was
written into its columns and tables since. The release that production serves then ran its database
tests on the copy at 0511. Only the rules of 0488 show in it: a finished call is charged what the period has left
instead of only its hold, and a payment dispute opened in between takes back the plan's credits and not the bought
ones. Neither touches Free. The time between the migration and the promotion is therefore safe, and still best kept
short.

Nothing refuses a deploy made in the wrong order. `pnpm check:migration-dependencies` fails in the
repository, but an entry in its allowlist passes it, and a deploy by hand with the Vercel CLI runs
no check at all. The deploy workflow does stop on a pending migration, but it is disabled. Compare `appliedThrough` in the
production record with the newest file in `apps/web/db/neon` before step 3. A version that is ahead of its
database starts all the same and logs the error `migrations_missing` once per server start, with both numbers:
look for it in the logs right after promoting. With `AGI_DB_LOW_POWER=1` a server start does not ask
the database, and the hourly health probe logs it instead.

Code that reads a table or column from a migration production has not yet applied
is written for this order. `pnpm check:migration-dependencies` fails any such
reference that `scripts/config/migration-dependency-allowlist.json` does not name
by file and migration number. Promoting that code before step 2 breaks the routes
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
   serving now that production has served. A build that was uploaded and never
   made live is READY too, and Vercel cannot go back to it, so the script asks
   for rollback candidates only and passes over what Vercel does not call
   `PROMOTED`. If Vercel does not say whether the build was live, the script
   stops and asks for `rollback_to`. After a previous rollback the build that
   was reverted away from stays READY and is newer than the one serving, which
   is why "newest" alone is wrong. A Vercel Hobby project can only go back to
   the deployment immediately before the one serving.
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
may be rolled back to. It is `{"web": null}` today, and that is not safe: a build
from before migration 0474 knows the plans by their old names, so paying
customers would not be recognised. **Set the floor before the next release**, while
the build of 2026-12-21 (`dpl_6Ye5cJTeAZcxLcbqUof2HMZcJG1J`) is still the one
serving: run the dry run below, copy the `createdAt` it prints for the serving
deployment, write it with the id and the reason "older builds cannot read the plan
names after 0474", and commit it. Raise the floor again in three cases:

- the way back becomes a rebuilt copy of an older commit ("Secrets and the way
  back"): name the copy;
- the database moves to another address: name the first build made for the new one,
  so nothing goes back to a build that writes to the old database;
- the deploy that first carries a stored-size check on chat files is live: name it.

The record is `{"web": {"deploymentId", "createdAt", "reason"}}` (`createdAt` is the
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

Add `--dry-run` to resolve the target and print it without acting; it also prints the
deployment production serves and its `createdAt`. Add
`--to dpl_...` to name the deployment yourself.

### Secrets and the way back

A rollback builds nothing, so the old build comes back with the settings and secrets it
was built with ([Vercel](https://vercel.com/docs/environment-variables/rotating-secrets), read
2026-12-26). Once an old database password, Stripe key or storage key is revoked, a
build that carries it cannot reach that service, and a Neon password reset ends the old
one at once. So revoke a secret the web app uses only after the new release is accepted.

If one must go earlier, make a new way back first, before any launch setting such as
`STRIPE_CHECKOUT_ENABLED` changes, because a rebuild takes every current setting and
not only the new secret:

1. Build the commit production serves, with the new secret in place. For the build of
   2026-12-21 that is `808f2b7a1f`: `/api/version` names `e6a9340529`, the same commit
   before the history rewrite of 2026-12-22, which no clone can read.
2. Upload it with `--env AGI_RELEASE_SHA=<that commit>`, make it live once, and check it.
   Only a build that was live can be gone back to.
3. Write it into the rollback floor, and name it with `--to` when you need it.

### Right after a rollback to a build from before 0488

Those builds keep the extra-usage switch on the subscription, and the database reads it from
the profile. The new build writes both, but a person who turned credits on without a plan and
then bought one still has "off" on the subscription, and would see "off" while credits are
spent. The subscription also keeps its old value when the switch moved at the moment Stripe
was changing the plan. Copy the switch back at once, and again after every later rollback:

```sql
set row_security = off;
update public.subscriptions subscription_row
set overage_enabled = profile_row.usage_credits_enabled
from public.profiles profile_row
where profile_row.id = subscription_row.user_id
  and subscription_row.overage_enabled is distinct from profile_row.usage_credits_enabled;
```

The first line makes a login that cannot see every account fail instead of changing nothing.
Until the new build is live again, look in Stripe by hand for new disputes and fraud
warnings: the old build neither holds bought credits for them nor takes them back.

Expected loss: from 2027-01-06 cloud read aloud fails on those builds, live or rolled back
to, because OpenAI shuts down the model they use
([OpenAI](https://developers.openai.com/api/docs/deprecations), read 2026-12-26).

### Right after a rollback to a build from before the deferred connector tools

Builds without `apps/web/app/api/llm/v1/chat/completions/lib/deferred-tools.ts` do not accept a
running or paused workflow run whose saved messages carry `__preloadedTools` or
`__toolReferences`. Only Claude turns with connected tools write them. Such a run can fail when
it goes on, and the person then has to ask again. Chats that are finished, and new ones, are not
affected. If many runs wait for an approval, prefer a fix forward, or go back once they ended.

### What the rollback does not do

- It does not bring back the extra-usage switch by itself for a build from before 0488
  ("Right after a rollback to a build from before 0488" above).
- It does not renew a secret in the build it brings back ("Secrets and the way back" above).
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

| The fault is in                         | Lever                                                                                                                                                                                                                                                                                       | Reaches the phone                 |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| The server the app talks to             | The web rollback above; the app has no server of its own                                                                                                                                                                                                                                    | On its next request               |
| One capability, on every build          | Its kill switch (`apps/web/lib/feature-flags/kill-switches.ts`), evaluated on the server for every surface                                                                                                                                                                                  | On its next request               |
| One capability, on some builds          | A version disable (`apps/web/lib/feature-flags/version-disable.ts`): the same switch with a version range and a surface list, carrying the sentence the reader is shown and the incident reference support will be asked for                                                                | On its next request               |
| The app's JavaScript                    | None today. The build asks for over-the-air updates (`expo-updates` in `apps/mobile/app.config.js`), but no script or workflow publishes one, and none is published by hand (`docs/runbooks/mobile-store-first-release.md`, D8). The fix is a new binary; until then use the two rows above | After store review                |
| The app's native code                   | A new binary through the store, and the store's staged rollout controls for the one already out                                                                                                                                                                                             | After store review                |
| A whole build that must stop being used | `AGI_MINIMUM_CLIENT_VERSIONS=mobile=<oldest build to serve>` on the web deployment, which answers older builds with `CLIENT_UPDATE_REQUIRED`                                                                                                                                                | After a web deployment, see below |

The last row reaches every installed app, one surface at a time: `cli`, `chrome`, `vscode`
and `mobile`, separated by commas. The app shows its own sentence asking for the update
(`apps/mobile/services/apiErrors.ts`), so use it only when the newer build is live in both
stores. Nothing is set by default, and the feeds an app updates itself from always answer.
The web build of 2026-12-21 does not read this setting, so it works from the next release on.
When one capability is what broke, prefer a version disable, which needs no deployment.

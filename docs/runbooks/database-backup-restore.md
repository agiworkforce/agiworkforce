# Database backup and restore

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

How the production database is brought back after a loss, how old the copy can be, and how each way is
practised.

**Where production runs today:** on Neon, read 2026-12-26 (`docs/architecture/infrastructure.md`, "Where
production runs today"). What recovers it is Neon's own point-in-time recovery: start at "Today, on Neon". The
move to the Mac Studio (D-2026-12-25-02) is prepared and not done. After it, the nightly encrypted copy in
Cloudflare R2 recovers the database: "On the Mac Studio". Nothing on that machine holds customer data yet, so its
commands restore nothing today.

| You have                                                  | Go to                                                                                            |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Damaged or deleted data in production, today              | "Today, on Neon"                                                                                 |
| A database that does not answer, but whose data is intact | Not here: `docs/runbooks/incident-response.md`, `database: unhealthy`. A restore would lose data |
| A bad release                                             | Not here: `docs/runbooks/release-rollback.md`                                                    |
| A lost machine or damaged data, after the move            | "On the Mac Studio"                                                                              |
| A move to another host                                    | "One-day host-swap procedure"                                                                    |

Section 3 of `docs/security/security.md` says what a restore needs from the encryption key ring.

## Today, on Neon

**Before you start.** Say that it is an incident and note the time (`docs/runbooks/incident-response.md`). A loss
of data is also a personal data breach (`docs/runbooks/personal-data-breach.md`), and its evidence is saved first.
Then act quickly: the history window can be only hours, and every hour you wait moves its start forward.

**Two things can stop you today.** The project is recorded as paused until about 2027-01-01 because its allowance is
used up; whether Neon creates a branch or restores in that state was not tested. And the replay of deleted accounts,
which gates the promotion below, needs the object backup bucket. `audit/blockers/31-database-backup-restore-open-gaps.md`
records that bucket as not configured. Set it up first, and fill the list from the database as it is now, before you
restore anything: "Replaying erased accounts before the database serves traffic" says how.

**Practising.** The drill for this home is `scripts/db-restore-drill.mjs`, against Neon's own API. The drill for any
other PostgreSQL is `scripts/db-restore-drill-logical.mjs`.

## What Neon actually retains

**Assume six hours.** Neon's point-in-time window is a per-project setting,
`history_retention_seconds`. It was last read on 2026-09-19, in the drill logged below: 21,600
seconds. Read it again before you rely on more:

- Console: the project's **Settings → Instant restore** page shows the
  configured window in human units.
- API: `GET https://console.neon.tech/api/v2/projects/{project_id}` returns
  `history_retention_seconds` (an integer count of seconds) on the project
  object. A vendor default of another length says nothing about this project.

Everything past this window is gone. There is no secondary backup underneath
Neon's own retention: if the history window has elapsed, this runbook cannot
help.

## Two different operations, do not confuse them

Neon exposes both, and they behave differently:

| Operation                            | Endpoint                                                                                                | What happens to the branch                                                                                                                  | Connection string                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Create a branch from a point in time | `POST /projects/{project_id}/branches` with `branch.parent_timestamp`                                   | A brand new branch, disposable, existing branches untouched                                                                                 | New, separate URI                                                                                 |
| Restore a branch in place            | `POST /projects/{project_id}/branches/{branch_id}/restore` with `source_branch_id` + `source_timestamp` | The named branch's data is replaced by the historical state; pass `preserve_under_name` to keep the pre-restore state as a new branch first | Unchanged. Same host, same compute; connections reconnect automatically once the restore finishes |

The drill script only ever uses the first form. It creates a disposable
branch, never touches the branch it is restoring from, and deletes what it
created. A real incident restore is a decision to use the second form against
the production branch itself, made by a human, after the verification step
below has passed against a branch made the first way.

## Recovery procedure

1. **Pick the recovery point.** The last known-good timestamp, in RFC 3339
   form, no later than `now - history_retention_seconds`.
2. **Branch from it and verify, before touching production.**

   ```bash
   NEON_API_KEY=<api key, loaded from your shell's own env> \
   NEON_PROJECT_ID=<project id> \
     node scripts/db-restore-drill.mjs --at=2026-08-30T00:00:00Z --keep
   ```

   `--keep` leaves the branch up so the verification step below has something
   to point at; omit it for a routine drill that only needs the row counts.
   The script never prints the branch's connection string or the API key. It
   only prints the branch id and the row counts.

3. **Point a preview at the restored branch and verify.** Git deployments are off, so make the preview
   by hand from a clean worktree at the commit production serves. Put the drill branch's connection URI into
   the shell variable `DRILL_DATABASE_URL` without printing it, then run
   `vercel deploy --env AGI_RELEASE_SHA=<full commit> --env AGI_DATABASE_URL="$DRILL_DATABASE_URL"`, without `--prod`.
   Without `AGI_RELEASE_SHA` the deployment can report its commit as "unknown", and the check below then fails. The address then belongs to
   that one deployment, never to Production and never to the whole project. This way of making it was
   not rehearsed. Vercel protects previews, so without the bypass secret every call gets Vercel's own 401. Set `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` and
   `VERCEL_AUTOMATION_BYPASS_SECRET`, then run the same checks a real deployment gets:

   ```bash
   node scripts/verify-deployment.mjs --vercel-preview https://<that-one-preview-url> <full commit>
   ```

   `scripts/verify-deployment.mjs` already asserts the exact contract that
   matters here: `/api/health` returns this app's health envelope (not just
   any 200), and `/api/me` / `/api/usage` return the application's
   `UNAUTHORIZED` envelope rather than a raw framework error. That is proof
   the restored branch has the schema and the RLS policies the app expects,
   not just rows.

   That preview is serving a copy of production, real email addresses and
   all, so decide what it can reach before pointing it at the branch.
   Scheduled jobs run only on the production deployment, so the preview
   drains no queue and sends nothing on a timer. A live payment credential
   on a preview is a configuration finding (`live_credential`) and refuses
   the boot once `AGI_ENFORCE_PRODUCTION_CONFIG` is on. A Vercel preview sends no
   mail unless `AGI_ALLOW_NON_PRODUCTION_EMAIL=1` is set
   (`emailBlockedOnThisDeployment` in `apps/web/lib/support/handoff/resend-client.ts`):
   check that it is not set there. Leaving `RESEND_API_KEY` out of that preview as
   well costs nothing.

4. **Check the schema is current**, not just queryable:

   ```bash
   NEON_DATABASE_URL=<the drill branch's connection uri> \
     node scripts/neon-migrate.mjs status
   ```

   A recovery point older than the newest deployed migration will show a gap
   here. Decide whether to apply forward migrations to the restored branch or
   to pick a later recovery point before promoting anything.

5. **Replay the erasure ledger. This step is not optional and it gates
   promotion.** See the next section.

## Replaying erased accounts before the database serves traffic

A restore to a point before an erasure brings that account's data back.
`public.erasure_tombstones` (0103) is the suppression list that would normally
re-erase it, but it is a table in the same database, so the restore rolls it
back too and the account stays resurrected.

The suppression list is therefore mirrored outside the Postgres timeline, into
the object backup bucket at `erasure-ledger/tombstones.ndjson`. That copy is
not part of the restore, so it still names every subject erased up to its last
write, the ones after the recovery point included.

**The list has to exist before the restore.** The purge writes it from the tombstones
of the database it runs against. If the bucket was never configured, or the object is
gone, set the bucket up and call the purge once on production while production still
holds its present state, then check that `erasure-ledger/tombstones.ndjson` is there.
The purge writes no object when `erasure_tombstones` is empty; then nobody has to be
deleted again.
If you skip this, the first purge against the restored branch writes a new list from
the restored, older tombstones, re-arms nothing and looks clean, although the accounts
deleted since the recovery point are back.

Nothing has to be written to run the replay: `/api/cron/purge-deleted-accounts`
runs it on every call, through `syncErasureLedger`
(`apps/web/lib/server/erasure-tombstones.ts`). Against the preview that step 3
pointed at the restored branch, with the object backup variables set on that
preview so the ledger is readable, call the purge and then the drain that
carries out the erasures it queues:

```sh
curl -i -H "Authorization: Bearer $CRON_SECRET" \
  -H "x-vercel-protection-bypass: $VERCEL_AUTOMATION_BYPASS_SECRET" \
  https://<that-one-preview-url>/api/cron/purge-deleted-accounts
curl -i -H "Authorization: Bearer $CRON_SECRET" \
  -H "x-vercel-protection-bypass: $VERCEL_AUTOMATION_BYPASS_SECRET" \
  https://<that-one-preview-url>/api/cron/drain-background-jobs
```

What the purge does with the ledger, in order:

- It reads the ledger and re-inserts a tombstone with a null `erased_at` for
  every subject the restore rolled back; `erasureLedger.reArmed` in the
  response names them.
- It records that replay in `erasure_ledger_replays` with the ledger digest,
  the counts and `cron/purge-deleted-accounts` as the actor. Two replays of one
  restore that read different digests mean the ledger changed between them.
- It marks every row of `object_backup_replicas` due again
  (`erasureLedger.replicasRequeued`), because the restore also rolled that
  table back to a moment when erased objects were still tracked as freshly
  verified; without it the scheduled reconciliation re-checks the wrong keys for
  weeks and the erased objects sit in the backup bucket.
- The next call queues the re-armed subjects for erasure, and the drain
  deletes their rows and objects.

**Do not promote until a purge run re-arms nothing and reports `resurrected`
as 0.** That is the condition `isSafeToPromote` states: no subject re-armed and
no erasure still open. Two more things have to be true before you believe that
answer:

- `failed` is 0 and the log holds no `ErasureLedgerUnavailableError`. That error
  means the object backup is not configured on that deployment, so nothing was
  compared.
- `erasureLedger.ledgerEntries` is at least the number of tombstones production held
  before the restore. The purge treats a missing list as an empty one
  (`syncErasureLedger`), so a low number means it compared against nothing. Only
  `readErasureLedger` refuses a missing list.

## Promotion or rollback decision

Verification passing on a disposable branch is not itself a promotion. The
decision after that point is one of:

- **Promote**: perform the in-place restore (`POST
.../branches/{branch_id}/restore`) against the actual production branch,
  with `preserve_under_name` set so the pre-restore state is not discarded.
  Connection strings do not change, so no surface needs a redeploy. Traffic
  reconnects once the restore completes. The restore takes production to the old
  moment again, without the erasures you carried out on the disposable branch, so
  call the purge and the drain on production at once and repeat the check above.
  Keep people out until it passes. Pausing the project in Vercel also stops these two
  routes, so before you pause it, point the preview of step 3 at the production branch and
  call them there. This order was read from the code and has not been rehearsed.
  The founder approves this step. List the branches first; the production branch is the one with
  `"default": true`:

  ```bash
  curl -sS -H "Authorization: Bearer $NEON_API_KEY" \
    "https://console.neon.tech/api/v2/projects/$NEON_PROJECT_ID/branches"
  curl -sS -X POST -H "Authorization: Bearer $NEON_API_KEY" -H "Content-Type: application/json" \
    "https://console.neon.tech/api/v2/projects/$NEON_PROJECT_ID/branches/<production branch id>/restore" \
    -d '{"source_branch_id":"<production branch id>","source_timestamp":"<RFC 3339 time>","preserve_under_name":"before-restore-<date>"}'
  ```

  Neon requires `preserve_under_name` when a branch is restored from its own history. Checked against
  Neon's page (<https://api-docs.neon.tech/reference/restoreprojectbranch>, read 2026-12-26). Never run here.

- **Roll back the decision, not the database**: if verification failed, or a
  later recovery point looks safer, delete the disposable branch (or, for a
  kept one, `node scripts/db-restore-drill.mjs`'s branch id via the Neon
  console) and try again from an earlier or later point. Nothing in
  production has been touched yet.

Never run the in-place restore as the first attempt at a recovery point. The
disposable-branch-then-verify path exists specifically so a bad recovery
point is caught before it overwrites the only copy of production.

## After promotion: billing and entitlements

The restored database holds each subscription, plan and credit balance as it
was at the recovery point; the payment provider holds them as they are now.
Nothing above compares the two, because a preview cannot: it refuses a live
payment credential, and the comparison needs one. So the comparison runs on
production, immediately after the promotion, rather than waiting for its
schedule:

```sh
curl -i -H "Authorization: Bearer $CRON_SECRET" \
  https://agiworkforce.com/api/cron/reconcile-billed-plans
curl -i -H "Authorization: Bearer $CRON_SECRET" \
  https://agiworkforce.com/api/cron/reconcile-credits
```

`reconcile-billed-plans` names every subscription whose stored plan differs
from what the provider is charging; `reconcile-credits` compares stored
subscription state with the provider and alerts a human past its threshold.
It repairs a subscription whose status, period or cancellation differs from
Stripe, and its answer counts the ones it could not repair; the log names them. `reconcile-billed-plans`
repairs nothing. The restore is not finished until each
account either reports clean or has been corrected against the provider, and
the "Data integrity: reconcile before calling it resolved" section of
`docs/runbooks/incident-response.md` lists the other reconcilers to run.

## On the Mac Studio

For after the move. None of this has run on a Mac or against a real bucket.

**What is kept.** Each night at 02:35 UTC the machine copies the database at one moment, restores the copy
beside the live one and compares every table, right and rule, encrypts it with a key it does not hold,
sends it to the bucket `agi-backups` and reads it back. The copy also holds the app's settings, unfinished
work and the access log. Seven days and four weeks are kept. Three things make old copies go: the script
deletes what is not to be kept and tries again each night until it is gone, a rule in the bucket deletes
everything after 30 days, and `live.sh check` says so when a copy is older than the 35 days the privacy
page promises. The bucket itself says which copies there are; the script's own file, `index/backups.json`, only
adds checksums, so losing it costs nothing. Nothing is deleted while the bucket's listing is incomplete, and a file
the script did not make is only named.
**When tonight's backup is less than half as big as an earlier one**, the database may be damaged. All copies stay,
`live.sh check` says so, and the backup alarm rings because it is not told that all is well. Look within a few days,
because the bucket's own rule still deletes at 30 days: if data is missing, restore an earlier copy (below); if
the smaller size is right, `live.sh accept-small-backup`. **At most one day of data is lost. Files in R2 are not in the copy.**

**When to restore.** The machine or its disk is gone, or the data is damaged and cannot be repaired by the
app. Not for a bad release: that is `live.sh update` with the earlier commit.

1. **Say that it is an incident** and note the time: `docs/runbooks/incident-response.md`. A loss of data is also a
   personal data breach: `docs/runbooks/personal-data-breach.md`.
2. On the same machine: `live.sh backup` if it still works, so today's state is kept too. On a new machine: steps 1 to 7
   of `docs/MAC_STUDIO_SETUP.md`, with the existing bucket `agi-backups`. `prepare` makes a new backup key and replaces
   the one in the keychain. Save the new key in the password manager beside the old one, not over it. Then, before
   step 3, put the old key in the keychain and paste it when asked:

   ```sh
   security add-generic-password -U -a agi-live -s "AGI backup key" -w
   ```

   After `recover`, put the new key back the same way, because the next backups are locked with it. Keep the old key
   for as long as copies made with it are stored. Read in `create_backup_key` of `infrastructure/self-host/live.sh`, not run.

3. ```sh
   bash infrastructure/self-host/live.sh recover
   ```

   It fetches the newest copy, opens it with your key, restores it beside the live database, compares it, marks
   everybody who deleted their account since, **shuts the tunnel**, and only then puts it in place. If it cannot
   learn who was deleted, or the copy is older than the list of deleted accounts can answer for, it says so, stops and
   changes nothing. To take an earlier copy than the newest, add its name, which `live.sh list-backups` shows. The replaced database is kept for seven days.

4. ```sh
   bash infrastructure/self-host/live.sh update <the commit that ran>
   ```

   It starts the app with the door still shut, lets the app delete those accounts again, and opens the door when none
   of them has data left. If one will not go, the product stays shut and says so.

5. Run the two billing checks of "After promotion: billing and entitlements" from the machine:
   `live.sh scheduled reconcile-billed-plans` and `live.sh scheduled reconcile-credits`.
6. Write the date, the copy used and how long it took into the drill log below.

**How deleted people stay deleted.** Every ten minutes the machine writes the accounts and workspaces that were deleted, and those
whose deletion is planned, to `erasures/list.json` in the bucket: outside the database, so no restore takes it back.
The list holds keyed hashes and no account id; the key is on the machine and inside the encrypted copies
(`infrastructure/self-host/erasures.mjs`). A line leaves the list 60 days after the deletion, if every stored copy was made
after it; while the bucket does not answer, or an older copy is still there, it stays. The list remembers from when it can
answer, so a file from before that, kept elsewhere, is refused. A lost list is made again within ten minutes, but it answers
only for copies made after that: make one at once with `live.sh backup`. If the machine and the list are both lost, `recover`
stops, and no way around that is built.
The database keeps its own table of deleted account ids, `erasure_tombstones`, without an end date. After a restore each account in the copy is compared with it. A match gets an
open entry in `erasure_tombstones` again, which is what makes the app's own job delete the account with its data, files
and sign-in (`apps/web/app/api/cron/purge-deleted-accounts/route.ts`, `reEraseTombstonedAccount`). What it cannot cover: an
account or workspace whose deletion was asked for in the last ten minutes before a machine died, and single chats, which come back.
`live.sh status` warns when the list was not written for two hours.

**Proven** on 2026-12-25 on Linux: the clearing of old copies and of the list over simulated months, the marking and the deletion on a database with all 486 migrations, the shut door and
the order of steps with stand-ins for Docker, and that a store which refuses a deletion for seven days still ends empty.
Not proven: a real R2 bucket, and a restore on the Mac. **Run `live.sh test-backup` once a month** and note it below.

## The encryption-key implication

A restored row is encrypted under whatever key was active in the environment
at the moment the recovery point was written, not the key active now. This is
exactly what the "Restoring a database backup" part of section 3 of
`docs/security/security.md` already covers: put that old key into
`<NAME>_RETIRED` under the id the restored rows carry, then run
`scripts/reencrypt.mjs`'s sweep to bring them forward. Skipping that step
leaves `connector_oauth_grants`, `user_custom_connectors`,
`github_installations`, and `user_two_factor` rows permanently unreadable. Read the "Accepted risk: no KMS, no escrow" part of
that same section before promoting a restore that crosses a rotation boundary.

## The host-neutral drill: proving a Postgres host swap is real

The Neon drill above proves Neon's own point-in-time recovery works. It
proves nothing about what happens the day this application moves off Neon,
because it only ever speaks Neon's branch API. `scripts/db-restore-drill-logical.mjs`
is the drill for that day: it speaks plain Postgres wire protocol through
`pg_dump` and `pg_restore`, so it runs unchanged against Neon, a self-hosted
server, RDS, or the Homebrew Postgres this project uses for local
development.

It dumps the source database in custom format with `--no-owner
--no-privileges`, creates a scratch database on the target server, restores
into it, then checks the target against the source: every table in
`scripts/lib/restore-drill-core.mjs`'s `CORE_TABLES` is present, its row count
matches the source exactly, and the migration ledger
(`public.schema_migrations`, the table `scripts/lib/neon-migrations.mjs`'s
runner writes to) has the same row count on both sides. It prints a pass or
fail summary, host and database names only, and always drops the scratch
database on exit, including when a step fails partway through.

`CORE_TABLES` and the count and presence checks live in
`scripts/lib/restore-drill-core.mjs` so the Neon drill and this one check the
same tables the same way instead of drifting apart. Adding a table to the
core set updates both drills from one place.

### Configuration

Four environment variables, none of them read from a checked-in file:

| Variable                             | Meaning                                                                                                                                                                        |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `AGI_RESTORE_DRILL_SOURCE_URL`       | Postgres connection string to dump from. Required.                                                                                                                             |
| `AGI_RESTORE_DRILL_TARGET_ADMIN_URL` | Connection string to an existing maintenance database (for example `postgres`) on the target server, used to create and drop the scratch database. Required.                   |
| `AGI_RESTORE_DRILL_SCRATCH_PREFIX`   | Prefix for the disposable scratch database name. Optional, defaults to `agi_restore_drill`.                                                                                    |
| `AGI_RESTORE_DRILL_PG_BIN_DIR`       | Directory holding `pg_dump` and `pg_restore`. Optional, defaults to whatever `PATH` resolves; on a Homebrew Postgres 17 install that is `/opt/homebrew/opt/postgresql@17/bin`. |

The script never prints a connection string, a username, or a password. It
prints only the source and target host and database names, and the scratch
database it created and dropped.

Source and target may point at the same server with a distinct scratch
database name, which is how the drill runs locally and in CI. Run it against
the Homebrew Postgres this project uses for local development:

```bash
AGI_RESTORE_DRILL_SOURCE_URL="postgresql://<user>:<your-password>@127.0.0.1:5432/agiworkforce_dev" \
AGI_RESTORE_DRILL_TARGET_ADMIN_URL="postgresql://<user>:<your-password>@127.0.0.1:5432/postgres" \
AGI_RESTORE_DRILL_PG_BIN_DIR="/opt/homebrew/opt/postgresql@17/bin" \
  node scripts/db-restore-drill-logical.mjs
```

### CI

`.github/workflows/db-restore-drill.yml` runs the logical drill weekly
(Monday 05:13 UTC) and on demand through `workflow_dispatch`, against a fresh
`pgvector/pgvector:pg17` service container: it applies every migration under
`apps/web/db/neon` through `pnpm db:migrate -- apply --target ci`, then runs
the drill with that same container as both source and target. It does not
touch the Neon drill's triggers or the Neon drill itself.

The CI run sets `AGI_RESTORE_DRILL_SEED=1`, so before the dump it writes one
row into each table in `CORE_TABLES` (`scripts/lib/restore-drill-seed.mjs`).
That matters: an empty database restores an empty database, and a drill over
zero rows proves the commands ran and nothing about whether data survives
them. After the restore the drill compares, per table, presence, row count and
an `md5` over every row's text, so a restore that produced the right number of
different rows fails. The seed is refused outright against any source host
that is not loopback, because a drill that can write to a shared host is a
drill that can corrupt one.

`AGI_RESTORE_DRILL_MAX_SECONDS` (600 in CI) fails a run that took longer than
its budget. That number is a regression guard on a container-sized database,
not a recovery time objective for production: see `audit/blockers/31-database-backup-restore-open-gaps.md`.

## One-day host-swap procedure

The P0 architecture mandate's target is a Postgres host swap provable by a
real rehearsal, not a diagram. The data half is this drill. The application
half is the second adapter, which landed on 2026-09-05: the same contract
suite in `packages/platform/data-layer/src/__tests__/adapter-contract.test.ts`
runs against both providers, and the app itself was driven against local
Postgres 17 over plain TCP with the tenant scope enforced.

1. **Pick the target host** and provision a database on it with the same
   encoding and extensions the current schema expects (`apps/web/db/neon`'s
   migrations are the source of truth for what those are).
2. **Choose the provider.** `AGI_DATABASE_PROVIDER` selects it and no code
   changes. `neon` speaks the Neon serverless WebSocket protocol and is the
   default; `postgres` speaks plain TCP through node-postgres and reaches any
   other host. The application's DB handles name no provider, so setting the
   variable is the whole change. A Postgres target that will serve an edge
   runtime still needs the Neon driver, which is the one capability the plain
   driver does not have.
3. **Rotate credentials** for the new host and store them the way section 3 of
   `docs/security/security.md` expects; never reuse a Neon-scoped credential
   against a different host.
4. **Run this drill against the new host** with `AGI_RESTORE_DRILL_SOURCE_URL`
   pointed at the current production database and `AGI_RESTORE_DRILL_TARGET_ADMIN_URL`
   at the new host's maintenance database. A pass proves the schema, the core
   tables, and the migration ledger transfer cleanly; run it more than once if
   the first attempt required schema changes.
5. **Rehearse the application against the new host** before any traffic moves.
   Point `AGI_DATABASE_CONTRACT_TEST_URL` at it and run the adapter contract
   suite, which proves query, transaction, rollback and tenant-scope behaviour
   on that host. The suite refuses a non-loopback host by design, so a remote
   rehearsal runs it through a local tunnel rather than by relaxing that check.
6. **Cut over** by setting `AGI_DATABASE_PROVIDER` and `AGI_DATABASE_URL` for
   the new host in one environment at a time, starting with a preview
   deployment, the same escalation `scripts/verify-deployment.mjs` already
   checks in the Neon recovery procedure above. Pool sizes in
   `apps/web/lib/server/db-pool-tuning.ts` assume a pooled endpoint; a host
   without one needs PgBouncer or RDS Proxy in front, because `pg` does not
   multiplex.

## Restore drill log

Run the Neon drill in `--keep` mode, do the verification step, then delete
the branch; run the logical drill directly, it always cleans up its own
scratch database. Record every real run here.

| Date       | Drill   | Recovery point / source → target                                            | Result                                                                       | Operator               |
| ---------- | ------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------- |
| 2026-09-19 | Neon    | production at `2026-09-19T07:37:44.535Z` → disposable branch                | PASS, all five core tables readable with expected row counts; branch deleted | Codex release engineer |
| 2026-09-05 | Logical | local Postgres 17, `agiworkforce_dev` → scratch database on the same server | PASS, 1457 ms, all `CORE_TABLES` and the migration ledger (168 rows) matched | Claude Code (Sonnet 5) |

After the move, `live.sh test-backup` each month is the drill; add a row with "Mac" as the drill.

The first Neon drill ran through an authenticated operator session on
2026-09-19. The project reported a 21,600-second history-retention window at
that time. The logical drill runs weekly in CI against a disposable
`pgvector/pgvector:pg17` container.

## Object storage backups

Postgres is not the only durable state. Objects (attachments, generated media)
live in the private bucket, and until 2026-09-17 nothing copied them anywhere:
a bucket-level mistake or a region incident took them with it.

`apps/web/lib/server/object-backup.ts` resolves a **second, independent**
object store from its own variables and `apps/web/app/api/cron/replicate-object-backups/route.ts`
copies newly stored objects into it on its schedule (daily until launch, hourly after), resuming from a cursor and skipping
anything the backup already holds at the same size.

| Variable                               | Meaning                                      |
| -------------------------------------- | -------------------------------------------- |
| `AGI_STORAGE_BACKUP_ENDPOINT`          | S3-compatible endpoint for the backup bucket |
| `AGI_STORAGE_BACKUP_REGION`            | Region the backup bucket lives in; optional  |
| `AGI_STORAGE_BACKUP_BUCKET`            | Backup bucket name                           |
| `AGI_STORAGE_BACKUP_ACCESS_KEY_ID`     | Credential for the backup bucket only        |
| `AGI_STORAGE_BACKUP_SECRET_ACCESS_KEY` | Its secret                                   |

Endpoint, bucket and both credentials are required; without any of them the
backup counts as unconfigured. `AGI_STORAGE_BACKUP_FORCE_PATH_STYLE` is also read.

**Cross-region is a configuration fact, not a claim.** The replication report
carries `crossRegion`, which is true only when the backup endpoint or region
differs from the primary's; a second bucket behind the same endpoint is a copy,
not a disaster-recovery copy. **It does not copy what is already there:** the first run
looks back 48 hours, and nothing fills in older files
(`WEB-OBJECT-BACKUP-SCAN-SKIPS-OBJECTS-01`). With no backup configured the route writes nothing, logs
an error and answers HTTP 503 with the names of the missing settings, so the scheduled
job shows as failed.

One property this does **not** give you, and the reason it is open below:
object versioning is a bucket setting on the storage provider, not something
the application can set per write. Deletions do reach the backup, by
reconciliation rather than by a delete notification; the "Deletes ARE
replicated" note below says how, and the erasure replay above says what a
restore does to it.

## Replication scope

- Deletes ARE replicated. `object_backup_replicas` records every key the sweep
  copied, and each run asks the primary about the oldest-verified tracked keys
  and deletes the backup copy of any key the primary no longer holds, which
  covers media purge, retention sweeps and erasure alike without relying on a
  delete notification no path guarantees. `apps/web/lib/server/account-erasure.ts`
  additionally deletes the backup copies of the objects it erased and drops
  their ledger rows, so a GDPR erasure does not wait a round of the sweep.
- What is replicated: `media_assets` and `project_knowledge_files`, the two
  tables that hold object-storage keys. Published artifacts are a Postgres
  column and are covered by the database's own recovery; a GDPR export package
  is built per request and streamed, so neither is a stored object. Adding a
  third class is a row in `BACKUP_SOURCES` in
  `apps/web/app/api/cron/replicate-object-backups/route.ts`.

Related: section 3 of `docs/security/security.md` for what a restore does to
encrypted columns, `docs/runbooks/incident-response.md` for what paged this in
the first place, `apps/web/db/neon/verify/README.md` for standing up a throwaway
Postgres to test migration SQL directly (a different tool for a different
question, it never talks to Neon's API), `scripts/lib/restore-drill-core.mjs`
for the table list and checks both drills share, and
`scripts/db-restore-drill-logical.mjs` for the host-neutral drill itself.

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
| The same, and no other machine to put it on               | "When the Mac is gone and there is no other machine"                                             |
| A move to another host                                    | "One-day host-swap procedure"                                                                    |

Section 3 of `docs/security/security.md` says what a restore needs from the encryption key ring.

## Today, on Neon

This is for the hosted database, before the move or after a return to it.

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

**Assume six hours, and at most 1 GB of changes.** That is the default and the maximum on Neon Free
([Neon](https://neon.com/docs/introduction/restore-window), read 2026-12-26), the plan production is on
(`audit/registers/launch-risks.md`, LR-03). The project itself reported 21,600 seconds on 2026-09-19, in the drill
logged below, and on 2026-10-18 (`docs/compliance/soc2-controls.json`). A fault noticed the next morning can no
longer be undone this way.

After a production migration, check the data at once. The steps below take time out of the same six
hours, so decide within two hours whether to restore. No backup is taken before a migration
(D-2026-12-03-02) unless the founder asks for one; Neon Free includes one manual snapshot, which would
outlast the window.

The window is a per-project setting, `history_retention_seconds`. Read it again before you rely on the
number, above all after a change of plan:

- Console: the project's **Settings → Instant restore** page shows the
  configured window in human units.
- API: `GET https://console.neon.tech/api/v2/projects/{project_id}` returns
  `history_retention_seconds` (an integer count of seconds) on the project
  object: 21600 is six hours. Launch starts at one day and allows seven, Scale
  thirty; a longer window costs more.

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
   form, no earlier than `now - history_retention_seconds`: Neon has nothing older.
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
   to pick a later recovery point before promoting anything. To the drill branch
   they go with `apply --target branch`. The in-place restore takes production back
   to before them, so apply them there again right after it, with production's
   address in `AGI_DATABASE_URL`:

   ```bash
   pnpm db:migrate -- apply --target production --confirm-production --record-differs
   ```

   Without the last word `apply` stops, because the database is behind
   `scripts/config/production-migrations-applied.json`. If they stay out, write the
   lower number into that file.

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
of the database it runs against. If the bucket was never configured, set it up and call
the purge once on production while production still holds its present state, then check
that `erasure-ledger/tombstones.ndjson` is there. The purge writes no object when
`erasure_tombstones` is empty; then nobody has to be deleted again.

### When the list is lost

The purge refuses to write a new list when one was written before: it answers HTTP 500
with `erasureListMissing: true` and logs `ErasureLedgerMissingError`. It knows from
`erasure_ledger_replays`, which gets a row with the first list. New erasures go on
meanwhile; only the list and the replay wait. First find out whether this database was
restored since the list was last there.

- **It was not restored.** The database still knows every erased account. Upload an empty
  object to `erasure-ledger/tombstones.ndjson` in the backup bucket and call the purge: it
  writes the full list again, and `erasureLedger.ledgerEntries` equals the number of rows in
  `erasure_tombstones`.
- **It was restored, or you are not sure.** Do not upload an empty object: the accounts erased
  since the recovery point would stay back, and the run would look clean. Put the list back: an
  earlier version of the object if the bucket keeps versions, or a new one from the database the
  restore replaced. On the machine, reach that one with `live.sh open-database` and then
  `\connect <the name recover printed>`; on Neon it is the branch that kept the state from
  before the restore. One line for each account, saved as it is printed (`psql -At`):

  ```sql
  select json_build_object('userId', user_id, 'openedAt', last_swept_at, 'erasedAt', erased_at)
    from erasure_tombstones order by user_id;
  ```

  Then go on with the replay below. If the replaced database is gone too, keep people out and
  ask the founder. This shows how many accounts a list held when it was last recorded:

  ```sql
  select created_at, ledger_entries from erasure_ledger_replays order by created_at desc;
  ```

One case it cannot see: a database restored to a time before the first list holds no such
row, so the purge takes the missing list for a first one, writes it from the older
tombstones, re-arms nothing and looks clean. Check that the object is there before the
first purge against a restored database.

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

- `failed` is 0, `erasureListMissing` is false and the log holds no `ErasureLedgerUnavailableError`. That error
  means the object backup is not configured on that deployment, so nothing was
  compared.
- `erasureLedger.ledgerEntries` is at least the number of tombstones production held
  before the restore. A lower number means that the list was made again from the restored
  database, and it compared against nothing ("When the list is lost" above).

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
schedule.

First the credits bought since the recovery point, which neither comparison finds. Have the app read every
payment event since then, with the recovery point as an ISO time in UTC. Run it before traffic returns, and
again while the answer says that some were `deferred` or `failed`:

```sh
curl -i -H "Authorization: Bearer $CRON_SECRET" \
  "https://agiworkforce.com/api/cron/replay-stripe-events?since=<the recovery point>"
```

The version of 2026-12-21, which production serves today, does not have this route. Until a newer one is live,
compare Stripe's payments since the recovery point with the product by hand. The self-hosted machine makes this call
by itself. Then the two comparisons:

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
Stripe, and its answer counts the ones it could not repair; the log names them. A version newer than that of
2026-12-21 also applies a paid subscription that Stripe has and the product does not. `reconcile-billed-plans`
repairs nothing. The restore is not finished until each
account either reports clean or has been corrected against the provider, and
the "Data integrity: reconcile before calling it resolved" section of
`docs/runbooks/incident-response.md` lists the other reconcilers to run.

## On the Mac Studio

For after the move. None of this has run on a Mac or against a real bucket.

**What is kept.** Each night at 02:35 UTC the machine copies the database at one moment, restores the copy
beside the live one and compares every table, right and rule, encrypts it with a key it does not hold,
sends it to the bucket `agi-backups` and reads it back. The copy also holds the app's settings, unfinished
work and the access log. Seven days and four weeks are kept, the weeks only while everything fits
`AGI_BACKUP_MAX_MB`. Three things make old copies go: the script
deletes what is not to be kept and tries again each night until it is gone, a rule in the bucket deletes
everything after 30 days, and `live.sh check` says so when a copy is older than the 35 days the privacy
page promises. The bucket itself says which copies there are; the script's own file, `index/backups.json`, only
adds checksums, so losing it costs nothing. Nothing is deleted while the bucket's listing is incomplete, and a file
the script did not make is only named.
**When tonight's backup is less than half as big as an earlier one**, the database may be damaged. All copies stay,
`live.sh check` says so, and the backup alarm rings because it is not told that all is well. Look within a few days,
because the bucket's own rule still deletes at 30 days: if data is missing, restore an earlier copy (below); if
the smaller size is right, `live.sh accept-small-backup`.
**When eleven copies as large as the newest no longer fit `AGI_BACKUP_MAX_MB`**, the weekly copies go first. The newest
seven are always stored, also above the limit. `live.sh check` says so and the backup alarm rings until you raise
the number with `live.sh setting AGI_BACKUP_MAX_MB`. R2 is free up to 10 GB, shared with people's files.
**At most one day of data is lost. Files in R2 are not in the copy.**

**When to restore.** The machine or its disk is gone, or the data is damaged and cannot be repaired by the
app. Not for a bad release: that is `live.sh update` with the earlier commit.

1. **Say that it is an incident** and note the time: `docs/runbooks/incident-response.md`. A loss of data is also a
   personal data breach: `docs/runbooks/personal-data-breach.md`.
2. On a new machine: steps 1 to 7 of `docs/MAC_STUDIO_SETUP.md`, with the existing bucket `agi-backups`. When `prepare`
   asks for the backup key, paste the one from the password manager: only that one opens the copies there are. When it asks
   for the settings file, give nothing: they are in the backup. Between step 6 and step 7 bring them back, and in step 7 use
   the version it names:

   ```sh
   bash infrastructure/self-host/live.sh fetch-settings
   ```

   On the same machine **make no backup first**: it would hold the damage and be the newest. `recover` keeps the replaced
   database for seven days, so today's state is not lost. If a backup is running, it waits for it, half an hour at most.

3. ```sh
   bash infrastructure/self-host/live.sh list-backups
   ```

   ```sh
   bash infrastructure/self-host/live.sh recover <the name of the last good one>
   ```

   On a new machine leave the name out, which takes the newest. When the data was damaged, take the newest copy from
   **before** the damage: a later one brings it back. It shows when the copy was made before you agree.

   It fetches the copy, opens it with your key, restores it beside the live database, compares it, marks
   everybody who deleted their account since, **shuts the tunnel**, and only then puts it in place. If it cannot
   learn who was deleted, or the copy is older than the list of deleted accounts can answer for, it says so, stops and
   changes nothing. The replaced database is kept for seven days.

   A copy from before `live.sh new-backup-key` opens with the key of its time, which this Mac's keychain still has. Keep
   that key in the password manager too, for as long as copies made with it are stored (35 days). On another Mac add it
   after `prepare` and before `recover`; the command asks for the key:
   `security add-generic-password -a agi-live -s "AGI backup key until 2026-12-01" -w`, with its own date.

   The app's settings come back with the data, because they hold the keys its rows are encrypted with. It names those that
   differ from the ones here. If one was changed since the copy because it leaked, run `live.sh newer-settings` before
   number 4; the newer settings are kept for seven days. That is also so when you take a second copy before the first is
   finished: the newest settings that were ever here, not those of the first copy, come back.

4. ```sh
   bash infrastructure/self-host/live.sh migrate <the commit that ran>
   ```

   ```sh
   bash infrastructure/self-host/live.sh update <the commit that ran>
   ```

   `recover` names the version the copy itself ran; use that one or a newer one. A copy from the night before a release
   lacks that release's migrations, and `migrate` adds them. When there are none it says so. If `update` says that the
   database is not ready, run `migrate` with the same commit and then `update` again. A backup made before `update` has
   opened the product, as `migrate` makes one, lacks what was paid since the copy. If it is ever put back, payments are
   read again from the time of that copy.

   `update` starts the app with the door still shut and lets the app delete those accounts again. If one will not go, the
   product stays shut and says so. Then the app reads from Stripe every payment, refund and dispute since the copy was
   made and applies what the copy does not know, so bought credits are back and no automatic purchase charges twice.
   Until that is done no card is charged, also not by work that goes on by itself; then the app starts once more with
   payments as they were. If Stripe cannot be read, or one payment is not applied after about ten minutes, the product stays
   shut; `live.sh start` tries again. A payment whose price or account the product does not know is set aside for a person
   when you try again an hour later. One that never works is in the incident alert by its id. Settle it by hand in Stripe
   and the product, then say so with `live.sh open-database write`, and start again:

   ```sql
   select mark_stripe_event_unprocessable('evt_...', 'settled by hand');
   ```

   If some payments need a person it says how many, and the incident alert names them: compare them with Stripe's payments
   since the copy. A copy older than 26 days always says so, because Stripe lists events for 30 days only. Then the door opens.

   On a new machine the scheduled jobs wait: `live.sh start-jobs`. On the same machine they go on by themselves.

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
the order of steps with stand-ins for Docker, the payments since the copy with a stand-in for Stripe, and that a store which refuses a deletion for seven days still ends empty.
Not proven: a real R2 bucket, and a restore on the Mac. **Run `live.sh test-backup` once a month** and note it below.

## When the Mac is gone and there is no other machine

A new Mac or a rented server comes first ("On the Mac Studio", step 2), because it brings everything back. This is the way that
needs neither, while the Vercel and the Neon project exist. **Never move the address to Vercel before step 5**: until then
Vercel reads the Neon database of the day of the move. Not rehearsed with a real Neon. A second full copy may not fit Neon Free,
which allows 1 GB a project ([Neon](https://neon.com/docs/introduction/plans), read 2026-12-26), and its monthly allowance
stopped production in December; a paid plan is the founder's decision.

1. Any Mac or Linux computer you trust, with its disk encrypted: Docker, `age`, Node 24, this repository and `pnpm install`
   in it. From the password manager: the backup key, the R2 key of `agi-backups` and Neon's direct address.
2. ```sh
   bash infrastructure/self-host/live.sh copy-to-neon
   ```

   It fetches the newest copy, or the one you name, opens it, restores it into Neon under a new name, compares it, and marks everybody
   who deleted their account since. It says when the copy was made, the new name, the version the copy ran, and where it left the
   app's settings. In that file `STRIPE_CHECKOUT_ENABLED` is `false`, and it says what it was: until step 4 is finished balances lack
   what was paid since the copy, and an automatic purchase would charge a card a second time.

3. **You:** in Vercel, Production, import that settings file, because Vercel's own are those of the day of the move and its encryption
   keys may not open the rows. Leave `STRIPE_CHECKOUT_ENABLED` at `false`. Set `AGI_DATABASE_URL` to Neon's address with the
   new name at the end. Then delete the file and empty the Trash. Keep the cron jobs off, resume the project if it is paused,
   and deploy the version step 2 named. If its policy pages describe our own server, the production build on Vercel stops
   (`apps/web/scripts/check-hosting-disclosure.mjs`), so those pages change first: `docs/architecture/release-architecture.md`, section 12.
4. On that deployment's own address, before anybody else can come in, call these with the `CRON_SECRET` of the file and the
   bypass header, as in "Replaying erased accounts before the database serves traffic". Repeat the first three until nothing is
   left to delete: `/api/cron/purge-deleted-accounts`, `/api/cron/purge-deleted-organizations`,
   `/api/cron/drain-background-jobs`. Then `/api/cron/replay-stripe-events?since=<the time step 2 said the copy was made>`,
   until `deferred` and `failed` are both 0.
5. **You:** only now, set `STRIPE_CHECKOUT_ENABLED` in Vercel back to what step 2 said it was, and deploy the same version again.
   Then put the DNS records back as written down, and enable the cron jobs. The public pages that name our hosts change the same day.
   Unfinished cloud tasks do not come along.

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
copies every stored file into it on its schedule (daily until launch, hourly after) from the queue `object_backup_queue`, for up to
200 seconds a run, and skips anything the backup already holds at the same size.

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
not a disaster-recovery copy. **It copies what is already there too:** the queue
holds every file stored since migration 0512, configured or not, and each run adds up to 5,000 older
ones of each kind until `backfillFinished` is true. With no backup configured the route writes nothing, logs
an error and answers HTTP 503 with the names of the missing settings, so the scheduled
job shows as failed.

One property this does **not** give you, and the reason it is open below:
object versioning is a bucket setting on the storage provider, not something
the application can set per write. Deletions do reach the backup, in
the purge that deletes the file; the "Deletes ARE
replicated" note below says how, and the erasure replay above says what a
restore does to it.

## Replication scope

- Deletes ARE replicated, in the purge that deletes the file: `deleteStoredMedia`
  (`apps/web/lib/server/media-storage.ts`) and the two purges of project files delete
  the copy after the object, through `apps/web/lib/server/object-backup-erasure.ts`. A copy the
  backup store would not delete is put at the head of the next sweep, and an account or workspace
  erasure stays open until its copies are gone.
- The sweep is the net under that. `object_backup_replicas` records every key that was copied, and
  the rest of each backup run asks the primary about the tracked keys, each about once a
  day, until its time is used. It deletes the copy of any key that neither the primary nor
  a row of the two tables below still has, unless a legal hold still keeps the object of a removed
  project source.
- A loss is NOT replicated. When the primary has no object for a file the
  product still lists, the copy stays, the run answers HTTP 500 with
  `missingPrimary`, and the log names the key. To repair it, copy that key from
  the backup bucket to the private bucket, then find out what removed it.
- **After a database restore, check before you copy.** The restored database
  lists files again that people deleted for good since the copy was made, and
  copying one back undoes their deletion. Look the key up in the database the
  restore replaced: on the machine, `live.sh open-database` and then
  `\connect <the name recover printed>`; on Neon, the branch that kept the
  state from before the restore.

  ```sql
  select 'listed' from media_assets where storage_pathname = '<key>'
  union all
  select 'listed' from project_knowledge_files where storage_uri = '<key>' and deleted_at is null;
  ```

  Listed there, or under a legal hold: it was lost, copy it back. Not listed: it
  was deleted. Leave the bucket alone and repeat the deletion in the live
  database (`live.sh open-database write`); the next run removes the copy.

  ```sql
  delete from media_assets where storage_pathname = '<key>';
  update project_knowledge_files set deleted_at = now() where storage_uri = '<key>' and deleted_at is null;
  ```

  If the replaced database is gone too, ask the person whose file it is first.

- What is replicated: `media_assets` and `project_knowledge_files`, the two
  tables that hold object-storage keys. Published artifacts are a Postgres
  column and are covered by the database's own recovery; a GDPR export package
  is built per request and streamed, so neither is a stored object. Adding a
  third class is a row in `BACKUP_SOURCES` in
  `apps/web/app/api/cron/replicate-object-backups/route.ts` and its table in
  `keysStillListed` in `apps/web/lib/server/object-backup.ts`, or its copies are
  deleted when the primary loses them.

Related: section 3 of `docs/security/security.md` for what a restore does to
encrypted columns, `docs/runbooks/incident-response.md` for what paged this in
the first place, `apps/web/db/neon/verify/README.md` for standing up a throwaway
Postgres to test migration SQL directly (a different tool for a different
question, it never talks to Neon's API), `scripts/lib/restore-drill-core.mjs`
for the table list and checks both drills share, and
`scripts/db-restore-drill-logical.mjs` for the host-neutral drill itself.

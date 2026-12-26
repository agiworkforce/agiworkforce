# Business continuity and disaster recovery

Status: Current
Owner: Platform lead
Last updated: 2026-12-25

This is the summary /trust points at. It states what the repository can prove
about recovering the product, and names what it cannot. Nothing here is a
commitment to a customer: /sla promises no figure, and this document carries
mechanisms and their evidence. Where a number would be invented, this document
says so instead of inventing it.

## What recovery covers

| Asset                 | Mechanism                                                                                                      | Evidence in this repository                                                                                                  |
| --------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Primary database      | An encrypted copy each night in Cloudflare R2, restored and compared before it is sent                         | `docs/runbooks/database-backup-restore.md`, `infrastructure/self-host/host.sh`, `infrastructure/self-host/recovery.test.mjs` |
| Database, other hosts | The same copy restores on another machine; `pg_dump` and `pg_restore` move it to any PostgreSQL, Neon included | `infrastructure/self-host/db.test.mjs`, `scripts/db-restore-drill-logical.mjs`                                               |
| Object storage        | Daily replication until launch (hourly after), 200 objects per run, off until configured                       | `apps/web/app/api/cron/replicate-object-backups/route.ts`, `apps/web/lib/server/object-backup.ts`                            |
| Encryption keys       | Key ring resolution at the restored point in time                                                              | Section 3 of `docs/security/security.md`                                                                                     |
| Serving               | One Mac Studio, with the last three versions kept and a declared degraded mode per capability                  | `infrastructure/self-host/host.sh`, `apps/web/lib/server/slo/degradation.ts`, rendered on /status                            |
| Incident handling     | Written process, severity ladder and notification duty                                                         | `docs/runbooks/incident-response.md`, the incident section of /status                                                        |

## Recovery point and recovery time

**Recovery point.** For the database, the last night's copy: up to one day is lost. There is no copy
to the minute any more. The machine is one, in one place, so the copy in Cloudflare R2 is the only thing
that survives its loss. Files in R2 are not in that copy.

For object storage there is no recovery point until the backup bucket is
provisioned. The route runs daily at 07:10 UTC (`vercel.json`; hourly after launch), but
`isObjectBackupConfigured` requires four `AGI_STORAGE_BACKUP_*` variables
(`ENDPOINT`, `BUCKET`, `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY`), and with any of them
unset the run answers `{"replicated":0,"reason":"unconfigured"}`
and copies nothing. Do not read the cadence below as a recovery point until
`objectBackupReadiness` reports ready in the deployment. Once it is configured,
the bound is that cadence, carrying at most 200 new objects and 200 reconciled
deletions per run, so a burst larger than that trails by more than one run.

**Recovery time.** Not measured. A power cut lasts until somebody types the Mac's password, because its
disk is encrypted. A lost Mac takes a new one and the setup of `docs/MAC_STUDIO_SETUP.md`. No restore of
production data has been timed, so any figure would be a guess and none is published.

## What the drills prove, and what they do not

On the Mac each nightly copy is restored and compared before it leaves, so a copy that cannot be restored
is never sent. `live.sh test-backup` goes further: it fetches the newest copy from Cloudflare and opens it
with the founder's key. It is run by hand once a month and written into the log of
`docs/runbooks/database-backup-restore.md`. Neither has run on the Mac yet.

`scripts/db-restore-drill-logical.mjs` speaks plain PostgreSQL, so it proves the database is not welded to
one host. `scripts/db-restore-drill.mjs` proves Neon's own point-in-time recovery, for the day we go back.

The logical one is scheduled. `.github/workflows/db-restore-drill.yml` runs
every Monday at 05:13 UTC, and on demand, and it runs the logical drill against
a throwaway `pgvector/pgvector:pg17` service container: it applies the canonical
migrations, seeds a row in every core table so an empty restore cannot pass
vacuously, and caps the run at 600 seconds. It never touches production data,
so it proves the commands and the schema, not that this deployment's data
restores.

A separate workflow, `.github/workflows/rollback-drill.yml`, runs every Monday
at 05:43 UTC, and on demand, a rollback drill that resolves the deployment
production would revert to and records a `rollback_drill` row in the release
audit trail through `scripts/release/rollback.mjs --drill`. It has its own
schedule and result so a missing credential there cannot turn the restore
drill red. `--drill` forces a dry run, so
the only Vercel calls are a project read and a deployment listing, and nothing
is rolled back. If `AGI_DATABASE_URL` is unset the script warns and writes no
row, so the attestation is conditional on that secret being present.

The rollback drill resolves a Vercel deployment, so it says nothing about the Mac, where the way back is
`live.sh update` with the earlier commit and has not been rehearsed.

`scripts/db-restore-drill.mjs`, the Neon point-in-time drill, is in no workflow. It is run by a human and leaves no stored
attestation, and the same is true of `scripts/key-rotation-drill.mjs`. Until
those are scheduled, treat the database recovery point above as a property of
the configuration rather than a tested outcome.

## If the Mac cannot come back

Three ways out, in the order to try them. Each starts from last night's copy, and none has been rehearsed.

1. **Another Mac or a rented server**, the same containers: `docs/runbooks/self-host.md`, "Moving to a rented server".
2. **Vercel and Neon**, from the newest backup and any computer with Docker: `docs/runbooks/database-backup-restore.md`, "When the
   Mac is gone and there is no other machine". Works while both projects exist, and Neon may need a paid plan for the copy.
   Never only move the address back: Vercel still reads the database of moving day. The public pages that name our hosts must change the same day.
3. **Nothing runs, but the data is safe**: say so on the status mirror and by the ways in
   `docs/runbooks/incident-communication.md`.

## Recovery by dependency

One row per entry in `PRODUCTION_DEPENDENCIES`
(`apps/web/lib/config/dependency-readiness.ts`), which is the registry the
health endpoint and the signal-coverage report both read. The registry is the
enumeration, not this table: `scripts/check-dr-recovery-table.mjs` fails when a
dependency exists in the code with no row here, when a row names a dependency
the code does not declare, or when a "rehearsed" cell claims a drill the
repository cannot show.

"Rehearsed" means this repository holds the drill that exercises it. Where it
does not, the cell says `no recorded drill`, which is a statement about
evidence, not a claim that recovery would fail.

| id                    | What is lost while it is down                               | What the code does                                                                         | Recovery step                                                                                                    | Who can do it       | Rehearsed                                                              |
| --------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | ------------------- | ---------------------------------------------------------------------- |
| `database`            | Everything; no conversation, account or setting is readable | Readiness fails closed and `api/health` reports the database check                         | `live.sh recover` from the nightly copy, then `live.sh update`                                                   | Platform lead       | `infrastructure/self-host/db.test.mjs` on Linux, not on the Mac        |
| `key_value`           | Rate limits, reservations and cached reads                  | Rate limiting and cached reads fail closed rather than serving unlimited                   | `live.sh start`; it holds counters only, and starts empty if it must                                             | Platform lead       | no recorded drill                                                      |
| `identity`            | Sign-in; existing sessions continue until they expire       | The proxy refuses session routes rather than authenticating without an azp binding         | Vendor recovery; no product-side step exists                                                                     | Vendor              | no recorded drill                                                      |
| `billing`             | Checkout, portal and payment method changes                 | Checkout and portal refuse; existing entitlements keep serving from the ledger             | Vendor recovery; the ledger needs no repair afterwards                                                           | Vendor              | no recorded drill                                                      |
| `object_storage`      | Upload and download of files and media                      | Uploads and downloads refuse; nothing else in a conversation is blocked                    | Point the adapter at the replica bucket, once one is provisioned                                                 | Platform lead       | no recorded drill                                                      |
| `artifacts`           | The separate renderer origin                                | Artifacts render in a same-origin frame with the narrower policy                           | Restore the static origin, or leave the degraded frame in place                                                  | Platform lead       | no recorded drill                                                      |
| `observability`       | Traces and metrics export                                   | Spans are dropped and the request is served; nothing waits on the exporter                 | Restore the OTLP endpoint; dropped spans are not recoverable                                                     | Platform lead       | no recorded drill                                                      |
| `code_execution`      | Running code in a sandbox                                   | Code execution refuses and the turn says so; the conversation continues                    | Vendor recovery, or raise the quota                                                                              | Platform lead       | no recorded drill                                                      |
| `model_providers`     | One provider's models, not the product                      | Routing fails over to another provider for the same model family                           | None needed; routing treats every provider as able to fail                                                       | Automatic           | no recorded drill                                                      |
| `local_llm`           | Local inference on one operator device                      | The surface offers the cloud models instead and says the local one is not there            | Reinstall the runtime on that device                                                                             | The device's owner  | no recorded drill                                                      |
| `context_engine`      | Context assembly for a turn                                 | It throws into the turn that asked, which is answered as a failed turn                     | Redeploy; it is in process and has no configuration of its own                                                   | Platform lead       | no recorded drill                                                      |
| `transactional_email` | Outbound email                                              | The send is queued on the email queue and retried to its dead letter                       | Restore the vendor, then drain the dead letter                                                                   | Platform lead       | no recorded drill                                                      |
| `web_search`          | Web search inside a turn                                    | The search tool answers unavailable and the turn is told to answer without it              | Vendor recovery, or declare a second provider in `web-search-providers.json`                                     | Platform lead       | no recorded drill                                                      |
| `push_delivery`       | Device push notifications                                   | The notification stays in the in-app inbox and the email channel still sends               | Vendor recovery; nothing is lost from the inbox                                                                  | Vendor              | no recorded drill                                                      |
| `signaling`           | Pairing a device and remote or browser actions              | A remote or browser action is refused at admission rather than held                        | `live.sh start`; it runs beside the app on the same machine                                                      | Platform lead       | no recorded drill                                                      |
| `paired_browser`      | Browser actions on one reader's device                      | A browser action is refused and says the browser was not reachable                         | Reopen the browser and its extension on that device                                                              | The device's owner  | no recorded drill                                                      |
| `connector_providers` | One connector's tools                                       | The connector tool refuses; a revoked grant is dropped and the reader is told to reconnect | Provider recovery, then the reader reconnects if the grant was revoked                                           | Vendor, then reader | no recorded drill                                                      |
| `marketing_analytics` | Page analytics on public pages                              | The public pages render without it; nothing signed in is affected                          | None needed                                                                                                      | Automatic           | no recorded drill                                                      |
| Serving               | The deployment itself                                       | Degraded mode per capability, rendered on /status                                          | `live.sh start`, or `live.sh update` with the earlier commit; a new version that is not well goes back by itself | Platform lead       | `infrastructure/self-host/self-host.test.mjs` on Linux, not on the Mac |

### RPO and RTO

These are the founder's to state. The table below is what the code can support,
so a published number can be chosen against it rather than invented.

| Asset        | Founder's target | What the code supports today                                                                |
| ------------ | ---------------- | ------------------------------------------------------------------------------------------- |
| Database RPO | not stated       | Up to one day: one copy each night                                                          |
| Database RTO | not stated       | Unmeasured. No restore of production data has been timed                                    |
| Object RPO   | not stated       | One hour, and longer for a burst above 200 new objects or 200 deletions per run             |
| Object RTO   | not stated       | Unmeasured. The replica exists; no drill reads from it                                      |
| Serving RTO  | not stated       | About a minute for an earlier version; after a power cut, until the Mac's password is typed |

## Backup behaviour by synced object

One row per type in `SYNC_OBJECT_TYPES`
(`packages/contracts/types/src/sync/object-semantics.ts`), the registry that
decides where each type's bytes may live and how its deletion travels. The
`Bytes` and `Deletion` cells repeat that registry's `payload` and `deletion`
values, and `scripts/check-dr-recovery-table.mjs` fails when a type has no row,
when a row names a type the registry does not declare, or when either cell
disagrees with the registry, so this table cannot describe a type the code has
since moved.

Every row of every type is a Postgres row, so every type is recovered by the
same mechanism: the nightly encrypted copy.
What differs is what a restore cannot reach, and what it does to a deletion made
after the recovery point.

| type               | Bytes             | Deletion           | What a restore cannot reach                                                 | A deletion made after the recovery point                                                      |
| ------------------ | ----------------- | ------------------ | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `conversation`     | `cloud`           | `tombstone`        | Nothing beyond the database; attached files are replicated objects          | Comes back live; an erased account's conversations are re-erased by the erasure ledger replay |
| `message`          | `cloud`           | `tombstone`        | Nothing beyond the database; attached files are replicated objects          | Comes back live; an erased account's messages are re-erased by the erasure ledger replay      |
| `artifact`         | `cloud-or-device` | `tombstone`        | A copy held only on a device; the product copies device bytes nowhere       | Comes back live; an erased account's artifacts are re-erased by the erasure ledger replay     |
| `project`          | `cloud`           | `tombstone`        | Nothing beyond the database; knowledge files are replicated objects         | Comes back live; an erased account's projects are re-erased by the erasure ledger replay      |
| `project-metadata` | `cloud`           | `tombstone`        | Nothing beyond the database                                                 | Comes back live with its project                                                              |
| `memory`           | `cloud`           | `tombstone`        | Nothing beyond the database                                                 | Comes back live; an erased account's memories are re-erased by the erasure ledger replay      |
| `memory-controls`  | `cloud`           | `document-replace` | Nothing beyond the database                                                 | The document returns to its state at the recovery point                                       |
| `settings`         | `cloud`           | `document-replace` | Nothing beyond the database                                                 | The document returns to its state at the recovery point                                       |
| `task`             | `cloud`           | `tombstone`        | Nothing beyond the database                                                 | Comes back live                                                                               |
| `notification`     | `cloud`           | `server-expiry`    | Nothing beyond the database                                                 | Comes back until the server expires it again                                                  |
| `connector`        | `cloud`           | `hard-delete`      | The grant at the provider, which may have been revoked since                | The connection comes back; a revoked grant fails on use and the reader is told to reconnect   |
| `skill`            | `cloud-or-device` | `tombstone`        | A skill installed only on a device; the product copies device bytes nowhere | Comes back live                                                                               |
| `device`           | `cloud`           | `server-expiry`    | The device itself, which is not in the database                             | Comes back until the server expires it again                                                  |

Two things follow from the last column and are stated rather than covered.
A deletion a reader made after the recovery point is undone by a restore for
every `tombstone` type: the only deletions replayed after a restore are account
erasures. On the Mac a list of keyed hashes outside the database decides whom
(`infrastructure/self-host/erasures.mjs`), and the product stays shut until they are
gone; on Neon it is `replayErasureTombstones`
(`apps/web/lib/server/erasure-tombstones.ts`). No other deletion is recorded outside
the database. And bytes that live
only on a device are outside every mechanism in this document; recovering them
is recovering that device.

## Vendor recovery is not product recovery

Every vendor in the table above publishes its own durability and availability
material. None of it is evidence about this product. A provider that serves from
many regions makes the provider resilient; it says nothing about whether this
deployment can be brought back, because recovery here depends on configuration,
credentials and dependency state that the provider does not hold.

Three things a restore needs beyond data, and where each one lives:

| Needed        | Where it lives                                                                                            | What happens if it is lost                                      |
| ------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Configuration | `/etc/agi-host` on the machine and inside each nightly copy, classified in `apps/web/lib/validate-env.ts` | The deployment boots and core readiness fails closed            |
| Credentials   | The same place; the key that opens the copies only in the founder's keychain and password manager         | Each dependency reports unconfigured; nothing silently degrades |
| Dependencies  | `PRODUCTION_DEPENDENCIES`, with the keys each one requires                                                | `unreadyCoreDependencies` names exactly what is missing         |

The recovery order that follows from this is data last, not first: restore the
environment, confirm `resolveDependencyReadiness` reports every core dependency
ready, and only then promote a restored database. A restored database promoted
into a deployment with missing credentials is an outage with a second cause.

## Who owns an incident

Incident ownership is the on-call responder at the time, resolved by
`responderAt` from `AGI_ONCALL_ROTATION`, escalating through
`primary`, `secondary` and `everyone` on elapsed minutes. The full process,
including severity and customer notice, is `docs/runbooks/incident-response.md`;
the four communication paths and what each depends on are
`docs/runbooks/incident-communication.md`.

This is a one-person operation. Both runbooks are written to be followed by
somebody who was not the author, because there is no second responder to ask,
and every environment variable an incident step needs is named in the step
rather than assumed.

## Known gaps, stated rather than covered

This plan does not yet cover everything: there is one machine in one place, no
declared RPO or RTO, no second region or provider, no copy of the files, nobody but
the founder who can start the machine after a power cut, and no 24/7 rotation. Each gap is tracked in
`audit/blockers/34-business-continuity-open-gaps.md`.

## When this page must be re-read

Whenever any row in the table above changes mechanism, and at each /trust
review. `apps/web/app/__tests__/compliance-claim-honesty.test.ts` fails the
build when the trust ledger's review date has passed, which is the prompt to
come back here.

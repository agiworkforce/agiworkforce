---
id: "ENG-recovery"
type: "engineering"
title: "Recovery"
basis: "code inspection and project documents"
second_reader: "not challenged"
last_reviewed: "2026-12-05"
revision: "a331aff2e6"
corrected_on: "2026-12-26"
---
# Recovery

Recovery in AGI Workforce is a set of runbooks plus code. Web rollback re-points Vercel to an older deployment (scripts/release/rollback.mjs); it never reverts the database. The database is restored with Neon point-in-time branches, then the erasure ledger is replayed before promotion. Incidents page through one dispatcher. Breach notice clocks are in a draft runbook. Users can restore soft-deleted chats, media and memories within 30 days.

## Purpose

This page tells an engineer or an LLM how AGI Workforce recovers from six kinds of trouble, and which code and documents back each one. Every claim has a basis tag. [code] means a file line was opened. [requirement] means a project document states it. [inferred] means reasoned from code. [unknown] means not established.

Important scope fact: almost all recovery is a **web server and cloud database** matter. The six apps (surface:web, surface:desktop, surface:mobile, surface:cli, surface:vscode, surface:chrome) talk to one hosted backend, so the web rollback and database restore reach every app on the next request [requirement] (docs/runbooks/release-rollback.md, "Mobile: what can be stopped, and how fast"). Data held only on a device (mode:local) is outside every server mechanism [requirement] (docs/runbooks/business-continuity.md, section 'Backup behaviour by synced object'). Local mode data never reaches the servers, which narrows breach scope [requirement] (docs/runbooks/personal-data-breach.md, section 3).

Implementation status and verification status are kept apart. Code exists for most paths. Real runs recorded in documents are few: one Neon drill (2026-09-19), one local logical drill (2026-09-05), and weekly CI drills that touch no production data [requirement] (docs/runbooks/database-backup-restore.md, "Restore drill log"). No production restore has ever been performed [requirement] (docs/runbooks/business-continuity.md, 'Recovery time').

**Where production runs today:** on Vercel and Neon; the Mac Studio is decided and prepared, not done. The one place that says so is docs/architecture/infrastructure.md, "Where production runs today". The production database is recorded as paused until about 2027-01-01. A vendor that is down, or an account there that is empty, is docs/runbooks/provider-outage.md and not a recovery. [requirement]

## Procedure

### 1. Roll back a release (web)
1. Look at `/admin/releases` (platform operators only) or `GET /api/admin/releases`. It shows the serving commit, the migration ledger match, `public.release_events` and the audit hash chain [requirement] (docs/runbooks/release-rollback.md, "What production is serving, and what it did last"). Route files exist: apps/web/app/admin/releases/page.tsx and apps/web/app/api/admin/releases/route.ts [code].
2. Dispatch the workflow **Deploy Production Surfaces** with `rollback` true and a `rollback_reason`. `rollback_to` is optional; empty picks the newest READY deployment that production has served and that was created before the one now serving; when Vercel does not say whether it was live, the script stops and asks for `rollback_to` [code] (.github/workflows/deploy-production.yml:15-25; scripts/release/rollback.mjs, `chooseRollbackTarget`). Approve the `production-web` environment [requirement] (release-rollback.md, "Rolling production back").
3. The job builds nothing. It calls Vercel `POST /v1/projects/{projectId}/rollback/{deploymentId}` [code] (scripts/release/rollback.mjs, `requestRollback`), appends a `rolled_back` row via `public.append_release_event` [code] (rollback.mjs, `appendReleaseEvent`), then re-runs `scripts/verify-deployment.mjs` against the apex [requirement] (release-rollback.md, "Rolling production back").
4. If GitHub Actions is down, or the workflow is disabled, run `node scripts/release/rollback.mjs --reason "..."` from a laptop with the Vercel and database variables set. Without `AGI_DATABASE_URL` the act is not audited [requirement] (release-rollback.md, "From a laptop, when Actions is the thing that is down"). `--reason` is required [code] (rollback.mjs:44).
5. The runbook says the workflow has been disabled in GitHub Actions since 2026-11-11 and production is deployed by hand with the Vercel CLI, so the dispatch needs it enabled first and the laptop script is the practical way [requirement] (release-rollback.md, "Rolling production back"). It was still `disabled_manually` on 2026-12-26 [code] (`gh workflow list --all`).
6. The rollback does not revert the database, and the daily `production-drift` alarm stays red until a fix lands on main; while the deploy workflow is disabled, as on 2026-12-26, that alarm does not run [requirement] (release-rollback.md, "What the rollback does not do").

**Deploying by hand:** build the candidate without promoting it (R-03), then, with no backup or rehearsal branch (D-2026-12-03-02), apply with `pnpm db:migrate -- apply --target production --confirm-production`, record the number in `scripts/config/production-migrations-applied.json`, and only then probe and promote the code [requirement] (release-rollback.md, "Deploying by hand: migrations first"; docs/decisions/2026-11-28-recorded-founder-instructions.md).

**Mobile and extensions:** a shipped mobile binary cannot be rolled back. Use, fastest first: web rollback; a kill switch (`apps/web/lib/feature-flags/kill-switches.ts`); a version disable (`apps/web/lib/feature-flags/version-disable.ts`); a new store binary (no over-the-air path exists for a JavaScript fault); or a raised minimum contract version. That last lever shows a generic error on mobile, not an update prompt, so prefer a version disable [requirement] (release-rollback.md, "Mobile: what can be stopped, and how fast"). Both flag files exist [code].

### 2. Restore the database
The mechanism is a Neon point-in-time branch. There is no `pg_dump` schedule and no backup under Neon's history window [requirement] (docs/runbooks/database-backup-restore.md, "What Neon actually retains").
1. Check `history_retention_seconds` in the Neon console or API. It read 21,600 seconds (six hours) on 2026-09-19 and 2026-10-18, which is also the maximum on Neon Free, with at most 1 GB of changes: assume six hours until you have read it again [requirement] (database-backup-restore.md, "What Neon actually retains" and "Restore drill log"; docs/compliance/soc2-controls.json).
2. Pick the last known-good time in RFC 3339 form.
3. Make a disposable branch with `scripts/db-restore-drill.mjs --at=<time> --keep`. It only creates branches and never prints a connection string [requirement] (database-backup-restore.md, "Recovery procedure").
4. Point ONE preview deployment at the branch via `AGI_DATABASE_URL`. A Vercel preview sends no mail unless `AGI_ALLOW_NON_PRODUCTION_EMAIL=1`; check that it is not set there. Run `node scripts/verify-deployment.mjs <preview url>` [requirement] (database-backup-restore.md, "Recovery procedure").
5. Run `node scripts/neon-migrate.mjs status` against the branch to find a migration gap. The in-place restore takes production back to before the missing migrations, so apply them there again right after it, with `--record-differs`, because the database is then behind `scripts/config/production-migrations-applied.json` [code] (scripts/neon-migrate.mjs, `assertAtRecordedProduction`).
6. Replay the erasure ledger: call `/api/cron/purge-deleted-accounts` then `/api/cron/drain-background-jobs` on the preview with the object backup variables set. The list must have been written before the restore. Once one was written, a missing list stops the purge with a 500 and `erasureListMissing`; put it back, or upload an empty one if the database was not restored since [code] (`syncErasureLedger`). A database restored to a time before the first list was written cannot know that one is missing. Do not promote until a purge run re-arms nothing and reports `resurrected` 0. This is `isSafeToPromote` [code] (apps/web/lib/server/erasure-tombstones.ts:328) and the step gates promotion [requirement] (database-backup-restore.md, "Replaying erased accounts before the database serves traffic").
7. Promote with the in-place restore `POST /projects/{id}/branches/{id}/restore` and `preserve_under_name` set. Connection strings do not change. Never run the in-place restore as a first attempt [requirement] (database-backup-restore.md, "Promotion or rollback decision").
   The in-place restore goes back to the old moment without the erasures done on the branch, so run the purge and the drain on production again before people are let in.
8. On production, before traffic returns, call `/api/cron/replay-stripe-events?since=<the recovery point>` until nothing is `deferred` or `failed`: it applies what was paid since then [code] (apps/web/app/api/cron/replay-stripe-events/route.ts). The version of 2026-12-21 that production serves does not have this route, so until a newer one is live compare Stripe's payments by hand. Then run `/api/cron/reconcile-billed-plans`, which reports a plan that differs from the payment provider and repairs nothing, and `/api/cron/reconcile-credits`, which repairs a subscription whose status, period or cancellation differs and names the ones it could not [requirement] (database-backup-restore.md, "After promotion: billing and entitlements").
9. Encrypted rows need the old key: put it in `<NAME>_RETIRED` and run the `scripts/reencrypt.mjs` sweep. Otherwise `connector_oauth_grants`, `user_custom_connectors`, `github_installations` and `user_two_factor` rows stay unreadable [requirement] (database-backup-restore.md, "The encryption-key implication").

**On the Mac Studio (after the move by 2027-01-01, D-2026-12-25-02).** The steps are in docs/runbooks/database-backup-restore.md, "On the Mac Studio". [requirement] Proven on Linux with stand-ins, not yet on a Mac or with a real bucket.

- Each night at 02:35 UTC the database is copied, restored beside the live one and compared, encrypted, sent to an R2 bucket and read back. Seven days and four weeks are kept, the weekly copies only while everything fits `AGI_BACKUP_MAX_MB`; at most one day of data is lost, and files in R2 are not in the copy. A backup less than half as big as an earlier one stops the clearing of old copies until a person accepts it. [code] (infrastructure/self-host/backup-store.mjs; host.sh)
- Every ten minutes the deleted accounts and workspaces are written as keyed hashes to a list outside the database, so a restore cannot bring them back. A line leaves 60 days after the deletion, when no older copy is left. [code] (infrastructure/self-host/erasures.mjs)
- `live.sh recover` marks everybody deleted since the copy, shuts the tunnel and only then puts the copy in place; the product stays shut until those accounts are deleted again and every payment Stripe holds since the copy is applied. [code] (infrastructure/self-host/live.sh; host.sh, `finish_erasures` and `apply_payments`)
- The order is `live.sh recover`, then `live.sh migrate <commit>`, then `live.sh update <commit>`. On the same machine make no backup first: it would hold the damage and be the newest. On a new machine `live.sh fetch-settings` brings the app's settings out of the newest backup before the first `update`, and `live.sh start-jobs` starts the scheduled jobs at the end. [requirement] (database-backup-restore.md, "On the Mac Studio")
- With no other machine, `live.sh copy-to-neon` puts a stored copy into Neon from any computer with Docker, `age` and Node. [code] (infrastructure/self-host/live.sh, `copy_to_neon`); the steps after it are in database-backup-restore.md, "When the Mac is gone and there is no other machine". Not rehearsed with a real Neon. [requirement]

**Host swap:** `AGI_DATABASE_PROVIDER` chooses `neon` (default) or `postgres`; the logical drill `scripts/db-restore-drill-logical.mjs` proves the dump and restore path [requirement] (database-backup-restore.md, "The host-neutral drill: proving a Postgres host swap is real").

### 3. Respond to an incident
1. Detection: `/api/cron/health-probe` every 10 minutes (pages after two consecutive misses, so up to 20 minutes; up to about 70 with `AGI_DB_LOW_POWER=1`, when it runs only at :00, and at :10 to confirm a miss), `evaluate-slo-burn` hourly at :03, `drain-background-jobs` every 5 minutes for stuck queues, `page-security-anomalies` every 30 minutes but only to the pager, `reconcile-credits` daily, `remind-free-quota-renewal` daily at 07:01 UTC. The last one and the burn evaluation run more often from launch day (docs/runbooks/pre-launch-cost-posture.md) [requirement] (incident-response.md, "What detects an outage"). The schedules match vercel.json, `crons` [code].
2. Alert path: `apps/web/lib/server/incident/dispatch.ts` sends email (Resend), then the `PAGER_WEBHOOK_URL` webhook, then the `INCIDENT_CHANNEL_WEBHOOK_URL` webhook, and an out-of-band webhook when none of those was delivered. With nothing delivered, the probe returns HTTP 500 [requirement] (incident-response.md, "Where the alert lands"). Files in apps/web/lib/server/incident/ exist: dispatch.ts, on-call.ts, pager.ts, out-of-band.ts [code].
3. Escalation: level 1 on-call, level 2 after `AGI_ONCALL_ESCALATE_AFTER_MINUTES` (15), level 3 everyone after twice that [requirement] (incident-response.md, "Escalation").
4. Triage by failing check: database, cache, search/vector, environment, stripe, probe_failed, credit settlement drift [requirement] (incident-response.md, "Triage"). Database and cache outages page as CRITICAL; Stripe and retrieval are WARNING only.
5. If the release caused it, revert first (procedure 1).
6. Update `/status` (apps/web/app/status/page.tsx [code]) and send the availability notice from the template in incident-response.md, "Customer notice".
7. Do not call it resolved until the reconcilers that apply have run clean (see Commands).
8. Blameless postmortem within five working days from `docs/runbooks/incident-postmortem-template.md`. Each follow-up becomes a row in `audit/prior-audits/active-issues-register.md` or `audit/registers/known-flaws.md`. A repeat cause needs a decision record under `docs/decisions/` [requirement] (incident-response.md, "Postmortem").

### 4. Handle a personal data breach
The runbook is a draft, not reviewed by counsel (`Legal review: pending-counsel`) [requirement] (personal-data-breach.md header).
1. Start the clock at first awareness, not at confirmation. Declare in writing with a timestamp and name one owner (the founder by default) [requirement] (personal-data-breach.md section 1-2).
2. Preserve evidence BEFORE remediating: Vercel logs, a `security_audit_logs` snapshot (purged at 90 days), a Neon dump or branch, the deployment SHA and migration head. Then contain.
3. Scope the breach with the questions in section 3.
4. Notify the Data Protection Board 'without delay' and each affected person 'without delay'; the detailed Board report is due within 72 hours. Neither notice waits for legal review. GDPR has its own 72-hour clock where it applies.
5. Mail reality: single-account mail exists. `sendBulkTransactionalEmail` exists as a tested primitive with no production caller and no operator entry point, so a bulk notice is a script an engineer writes on the day. No in-product notice to a set of users exists. Do not promise users an email [requirement] (personal-data-breach.md section 5).
6. Review within five working days; record durable defects in `audit/registers/known-flaws.md`.

### 5. Continue the business through an outage
The continuity page lists, for each production dependency, what is lost, what the code does and who recovers it. Order: restore environment and credentials first, confirm every core dependency is ready, and promote a restored database last [requirement] (business-continuity.md, 'Recovery by dependency' and 'Vendor recovery is not product recovery'). Key degraded behaviours: a model provider's outage moves a turn to another route of the same model, only Auto may change model, and a model with one route fails; billing outage keeps serving entitlements from the ledger; cache outage fails closed so turns refuse; object storage outage refuses uploads and downloads only; local inference on a device is unaffected by our servers [requirement] (same table). This is a one-person operation with no 24/7 rotation, no declared RPO or RTO and no second region [requirement] (business-continuity.md, 'Known gaps').

### 6. Restore a user's deleted data (where the product allows it)
| Thing | How it comes back | Window | Basis |
| --- | --- | --- | --- |
| Chat conversation | `POST /api/chat/conversations/{id}/restore` sets `deleted_at` to null for the caller's own row | 30-day recovery window is the policy value | [code] (apps/web/app/api/chat/conversations/[id]/restore/route.ts; apps/web/lib/resources/deletion-policies.ts:12) |
| Media asset | `restoreMediaAsset`, via the `/api/media` route | Only if deleted within 30 days | [code] (apps/web/lib/server/media-assets.ts; apps/web/app/api/media/route.ts:82) |
| Memory | `/api/memory/{id}/restore` | not read | [code] route exists (apps/web/app/api/memory/[id]/restore/route.ts); window [unknown] |
| Custom agent | `/api/custom-agents/{id}/restore` | not read | [code] route exists; window [unknown] |
| Account scheduled for deletion | Cancel via `/api/user/delete-account/cancel` or `/cancel-schedule` before the deadline. Deletion is scheduled 24 hours ahead | 24 hours | [code] (apps/web/app/api/user/delete-account/route.ts:481; cancel routes listed) |
| Workspace scheduled for deletion | `/api/settings/organization/deletion/cancel` | before the deadline | [code] route exists |
| Erased account | Not recoverable. The erasure ledger exists to keep it erased, even after a database restore | none | [requirement] (database-backup-restore.md, "Replaying erased accounts before the database serves traffic") |

The web UI for deleted chats is apps/web/features/settings/sections/DeletedChatsSection.tsx [code]. Whether desktop, mobile and the extensions show a restore control: only a string match in apps/desktop/src/stores/chat/chatStore.ts and apps/extension/src/features/privacy/dataHandling.ts was seen; [unknown].

An operator cannot restore a single user's rows from Neon in place: a database restore returns every user's tombstoned deletions to live [requirement] (business-continuity.md, synced-object table). A per-user restore from a branch is [proposed], not documented.

### 7. Operator access during recovery (break-glass)
Holding credentials is not access. Reading one workspace needs a grant requested through `POST /api/admin/support-access` (`action: request`, at least a 20 character reason, scopes, ticket) and approved by a DIFFERENT platform operator. A grant lasts at most eight hours and defaults to one hour, enforced by a check constraint. Every transition and every read under a grant lands in the append-only, hash-chained `support_access_events`; a page without a grant leaves the content out and appends nothing [requirement] (break-glass-production-access.md). The route exists [code] (apps/web/app/api/admin/support-access/route.ts).

## Commands

Names only. Never put values in notes.

| Purpose | Command or call | Source |
| --- | --- | --- |
| Roll back web (laptop) | `node scripts/release/rollback.mjs --reason "<why>" [--dry-run] [--to dpl_...]` | [code] scripts/release/rollback.mjs:30-47 |
| Rollback drill (never acts) | `node scripts/release/rollback.mjs --drill` | [code] rollback.mjs:35 |
| Apply production migration | `pnpm db:migrate -- apply --target production --confirm-production` | [requirement] release-rollback.md, "Deploying by hand: migrations first" |
| Check migration ledger | `pnpm db:migrate -- verify`; `node scripts/neon-migrate.mjs status` | [requirement] |
| Disposable restore branch | `node scripts/db-restore-drill.mjs --at=<RFC3339> --keep` (needs `NEON_API_KEY`, `NEON_PROJECT_ID`) | [requirement] database-backup-restore.md, "Recovery procedure" |
| Host-neutral drill | `node scripts/db-restore-drill-logical.mjs` (needs `AGI_RESTORE_DRILL_SOURCE_URL`, `AGI_RESTORE_DRILL_TARGET_ADMIN_URL`) | [requirement] |
| Verify a deployment | `node scripts/verify-deployment.mjs <url>` | [requirement] |
| Re-encrypt after restore | `scripts/reencrypt.mjs` sweep, old key in `<NAME>_RETIRED` | [requirement] |
| Run a reconciler | `curl -H "Authorization: Bearer $CRON_SECRET" https://<deployment>/api/cron/<name>` | [requirement] incident-response.md, "Data integrity: reconcile before calling it resolved" |
| Alert path test | invoke `/api/cron/health-probe` twice on a preview with the database variables removed and `AGI_ALLOW_INVALID_ENV=1` and `AGI_ALLOW_NON_PRODUCTION_EMAIL=1` set | [requirement] incident-response.md, "Verifying the alert path (drill)" |
| Probe logic tests | `pnpm --filter @agiworkforce/web exec vitest run app/api/cron/health-probe lib/server/incident` | [requirement] |

Reconcilers to run before closing a data incident: reconcile-credits, reconcile-billed-plans, recover-reservations, reconcile-provider-costs, purge-deleted-accounts, replicate-object-backups, drain-background-jobs [requirement] (incident-response.md, "Data integrity: reconcile before calling it resolved"). All seven exist as cron directories [code] (apps/web/app/api/cron/).

Per the project rules heavy local jobs go through `scripts/dev/heavy-job.sh`. This page ran none.

## Rules and traps

- A web rollback never undoes a migration. Code written against a new column breaks until the migration is applied, so migrations go first [requirement] (release-rollback.md, "Deploying by hand: migrations first").
- The rollback floor file `scripts/config/rollback-floor.json` currently holds `{"web": null}` [code], so no floor is enforced yet; the runbook says to set it before the next release, because a build from before migration 0474 cannot read the plan names [requirement] (release-rollback.md, "The rollback floor"). Once set, rollback refuses older targets, and a floor file it cannot read stops the rollback [code] (rollback.mjs, `parseRollbackFloor` and `chooseRollbackTarget`).
- 'Newest READY deployment' is the wrong target after an earlier rollback; so is a build that was uploaded and never made live, which is READY too; the script picks the newest one created BEFORE the one serving that Vercel calls PROMOTED [code] (rollback.mjs, `mayHaveServed`).
- A rollback brings a build back with the secrets it was built with, so revoke an old secret only after the new release is accepted [requirement] (docs/runbooks/release-rollback.md, "Secrets and the way back").
- `public.release_events` is append-only and hash chained; UPDATE is refused, DELETE only after 400 days [requirement] (release-rollback.md, "The audit trail").
- Never first-attempt the in-place Neon restore. Branch, verify, then promote with `preserve_under_name`.
- Erasure ledger replay gates promotion. The ledger copy lives in the object backup bucket at `erasure-ledger/tombstones.ndjson`; an unconfigured bucket fails closed, and so does a missing file once one was written; only a database from before the first list takes a missing one as the start [requirement] (database-backup-restore.md, "Replaying erased accounts before the database serves traffic").
- A restore undoes user deletions made after the recovery point for every tombstone type; only account erasures are replayed [requirement] (business-continuity.md).
- The preview that serves a restored branch holds real email addresses: never set `AGI_ALLOW_NON_PRODUCTION_EMAIL`, never use a live payment credential, scope the variable to one preview.
- Backups: object replication is off until four `AGI_STORAGE_BACKUP_*` variables are set, and then works a queue the database fills when a file is stored (`object_backup_queue`, 0512); files from before the queue enter it page by page, and `unreplicated` in its answer counts what still waits. A second bucket on the same endpoint is a copy, not a disaster-recovery copy (`crossRegion` flag) [requirement] (database-backup-restore.md, "Object storage backups"; business-continuity.md).
- Soft-delete purge is OFF unless the platform lever `platform.soft_deleted_purge` is on, or `SOFT_DELETED_RESOURCE_PURGE_ENABLED` is true and no stored value says otherwise (apps/web/lib/feature-flags/platform-levers.ts) [code] (apps/web/app/api/cron/purge-soft-deleted-resources/route.ts:14-16). Media purge runs daily at 04:00 with a 30-day window [code] (vercel.json:82; apps/web/app/api/cron/purge-deleted-media/route.ts:35). Whether the flag is on in production is [unknown].
- Legal holds can preserve rows past their window [code] (purge-soft-deleted.ts imports legal-hold-gate; docs/runbooks/legal-hold.md exists, not read).
- Health pages: `degraded` (Stripe, retrieval) must not page as a platform outage; cache loss does page because limits fail closed [requirement] (incident-response.md, "Severity").
- Never claim a cause, availability number or date that is unconfirmed in customer notices [requirement].
- Breach: do not rotate credentials or redeploy before logs are captured; there is no materiality threshold; loss of availability counts; legal review does not pause sending [requirement].
- Trust boundaries: recovery tools must never move Local data to BYOK or cloud. Nothing here does; no recovery path reads device-only data [inferred].
- Mobile forced-update refusal is not understood by `apps/mobile/services/api.ts` today [requirement] (release-rollback.md, "Mobile: what can be stopped, and how fast"); not re-verified in code.

## Where the canonical document is

| Question | Canonical document |
| --- | --- |
| Release rollback, rollback floor, drill, audit trail, mobile levers | docs/runbooks/release-rollback.md |
| Database restore, erasure replay, object backups, host swap, drill log | docs/runbooks/database-backup-restore.md |
| Detection, alerting, on-call, severity, triage, reconcilers, postmortem | docs/runbooks/incident-response.md |
| Incident communication paths | docs/runbooks/incident-communication.md (not read) |
| Postmortem template | docs/runbooks/incident-postmortem-template.md (not read) |
| Breach clocks and notice templates | docs/runbooks/personal-data-breach.md |
| Dependency recovery table, RPO and RTO status | docs/runbooks/business-continuity.md |
| Operator access and offboarding | docs/runbooks/break-glass-production-access.md |
| Legal hold | docs/runbooks/legal-hold.md (not read) |
| Encryption key restore | docs/security/security.md section 3 (not read) |
| Open gaps | audit/blockers/31-database-backup-restore-open-gaps.md, 34-business-continuity-open-gaps.md, 37-personal-data-breach-open-gaps.md (not read); audit/registers/known-flaws.md |
| Deletion policy per resource | apps/web/lib/resources/deletion-policies.ts [code] |

Related knowledge pages: not named in this task; link by id when known.

## Gaps in the documents

- No declared RPO or RTO. Database RPO depends on a Neon setting that last read six hours (2026-10-18). No production restore has been done, and recovery time is unmeasured [requirement] (business-continuity.md).
- The Neon point-in-time drill against the real project is in no workflow, leaves no stored attestation, and ran once by hand (2026-09-19). Key rotation drill is likewise unscheduled.
- Most dependency rows say 'no recorded drill'.
- The breach runbook is unreviewed by counsel; no bulk-notice operator tool, no in-product notice, no public notice route; the breach notice drill has never run. The subprocessors page is described as incomplete.
- The DPA customer notice has no approved template.
- Release rollback: no recorded real production rollback; the workflow was disabled when read on 2026-12-26 (`disabled_manually`), so a rollback today uses the laptop script or needs the workflow enabled first.
- No documented per-user restore of deleted data from a database branch; user restore is only the product restore routes.
- Windows for memory and custom agent restore are not documented in the runbooks.
- Which apps expose restore controls is not documented in these runbooks.
- No second region or provider; no 24/7 rotation.
- Mobile app does not display a forced-update refusal (recorded gap).

## Key facts

| Fact | Basis | Source |
|---|---|---|
| Web rollback is a workflow dispatch or a laptop script that re-points Vercel to an earlier deployment that production has served; it builds nothing and does not revert the database. | read in the code | `scripts/release/rollback.mjs`, `requestRollback`; `docs/runbooks/release-rollback.md`, "Rolling production back" and "What the rollback does not do"; `.github/workflows/deploy-production.yml:15-25` |
| Rollback requires a reason (--reason) and records a rolled_back row in public.release_events via append_release_event; without AGI_DATABASE_URL the act is not audited. | read in the code | `scripts/release/rollback.mjs`, `parseArguments` and `appendReleaseEvent`; `docs/runbooks/release-rollback.md`, "From a laptop, when Actions is the thing that is down" |
| The rollback floor file currently holds {"web": null}, so no floor is enforced; once written, older targets are refused. | read in the code | `scripts/config/rollback-floor.json`; `scripts/release/rollback.mjs`, `chooseRollbackTarget` |
| The runbook says Deploy Production Surfaces has been disabled in GitHub Actions since 2026-11-11 and production is deployed by hand with the Vercel CLI; read as `disabled_manually` on 2026-12-26. | stated requirement | `docs/runbooks/release-rollback.md`, "Rolling production back" |
| A weekly Recovery Drills workflow runs a logical restore drill (Mondays 05:13 UTC); the rollback drill, which only resolves the target, runs in its own Rollback Drill workflow (Mondays 05:43 UTC); the drill flags stale after 35 days in /admin/releases. | stated requirement | `docs/runbooks/release-rollback.md`, "The drill"; `docs/runbooks/database-backup-restore.md`, "CI"; `.github/workflows/db-restore-drill.yml:5,16,87` |
| Database recovery is Neon point-in-time branching; no pg_dump schedule and no backup beneath Neon's history window, which read six hours on 2026-09-19 and 2026-10-18. | stated requirement | `docs/runbooks/database-backup-restore.md`, "What Neon actually retains"; `docs/runbooks/business-continuity.md` |
| Production restore uses the in-place Neon branch restore with preserve_under_name only after a disposable branch has been verified; connection strings do not change. | stated requirement | `docs/runbooks/database-backup-restore.md`, "Two different operations, do not confuse them" and "Promotion or rollback decision" |
| Promotion of a restored database is gated on the erasure ledger replay: no subject re-armed and resurrected = 0 (isSafeToPromote). | read in the code | `apps/web/lib/server/erasure-tombstones.ts:328`; `docs/runbooks/database-backup-restore.md`, "Replaying erased accounts before the database serves traffic" |
| The erasure ledger is mirrored to the object backup bucket at erasure-ledger/tombstones.ndjson and replayed by /api/cron/purge-deleted-accounts (daily 04:07 UTC). | stated requirement | `docs/runbooks/database-backup-restore.md`, "Replaying erased accounts before the database serves traffic"; `vercel.json:90` |
| Only one real Neon restore drill (2026-09-19, PASS) and one local logical drill (2026-09-05) are recorded; no production restore has ever been performed; RTO is unmeasured and no RPO or RTO is declared. | stated requirement | `docs/runbooks/database-backup-restore.md`, "Restore drill log"; `docs/runbooks/business-continuity.md` |
| Object storage replication to an independent backup bucket runs daily at 07:01 UTC until launch and hourly after, copies what its queue holds for up to 200 seconds, and answers HTTP 503 until four AGI_STORAGE_BACKUP_* variables are set. | read in the code | `vercel.json` (crons); `docs/runbooks/business-continuity.md`; `apps/web/app/api/cron/replicate-object-backups/route.ts` |
| Most incidents reach people through apps/web/lib/server/incident/dispatch.ts: email via Resend, pager webhook, incident channel webhook, then an out-of-band webhook; if none delivers, the probe returns HTTP 500. Security anomalies, the free quota reminder, model rollout and the billing reconcilers use their own path. | stated requirement | `docs/runbooks/incident-response.md`, "Where the alert lands"; `apps/web/lib/server/incident/dispatch.ts exists` |
| Health probe runs every 10 minutes and pages after two consecutive misses; SLO burn evaluates hourly at :03 until launch and at :03 and :33 after. | read in the code | `vercel.json` (crons); `docs/runbooks/incident-response.md`, "What detects an outage" |
| Escalation has three levels (on-call, plus next, everyone), with a 15-minute default step, held in the key-value store for six hours. | stated requirement | `docs/runbooks/incident-response.md`, "Escalation" |
| Stripe and retrieval outages are WARNING/degraded; database, cache and probe failures are CRITICAL; a cache outage makes turns refuse because limits fail closed. | stated requirement | `docs/runbooks/incident-response.md`, "Severity" |
| Before closing a data incident, seven reconcilers must be run against the serving deployment; an HTTP 500 means it did not finish. | stated requirement | `docs/runbooks/incident-response.md`, "Data integrity: reconcile before calling it resolved" |
| Severity 1 and 2 incidents need a blameless postmortem within five working days; a repeat cause needs a decision record under docs/decisions/. | stated requirement | `docs/runbooks/incident-response.md`, "Postmortem" |
| The personal data breach runbook is a draft pending counsel review; the clock starts at first awareness; Board and individual notice are both 'without delay'; detailed report within 72 hours; legal review does not hold sending. | stated requirement | `docs/runbooks/personal-data-breach.md header, sections 1, 4, 5` |
| Bulk breach mail has a tested primitive (sendBulkTransactionalEmail) but no production caller or operator entry point; no in-product notice to a set of users exists; the breach drill has never been run. | stated requirement | `docs/runbooks/personal-data-breach.md section 5 and 7` |
| Local mode data never reaches our servers, so a server breach cannot expose it; BYOK keys are encrypted on-device. | stated requirement | `docs/runbooks/personal-data-breach.md section 3` |
| Operator access to a workspace needs a grant approved by a different operator, max eight hours, logged in append-only hash-chained support_access_events. | stated requirement | `docs/runbooks/break-glass-production-access.md`; `apps/web/app/api/admin/support-access/route.ts exists` |
| A user can restore a deleted chat via POST /api/chat/conversations/{id}/restore, which clears deleted_at on the caller's own row. | read in the code | `apps/web/app/api/chat/conversations/[id]/restore/route.ts` |
| Deleted media can be restored only if deleted within 30 days; the policy recovery window for soft-deletable resources is 30 days. | read in the code | `apps/web/lib/server/media-assets.ts`; `apps/web/lib/resources/deletion-policies.ts:12` |
| Hard purge of soft-deleted resources is off unless the lever platform.soft_deleted_purge, or its setting SOFT_DELETED_RESOURCE_PURGE_ENABLED, turns it on; it runs daily at 04:03 UTC and respects legal holds. | read in the code | `apps/web/app/api/cron/purge-soft-deleted-resources/route.ts:14-16`; `vercel.json:86` |
| Account deletion is scheduled 24 hours ahead and can be cancelled before the deadline; erased accounts are not recoverable. | read in the code | `apps/web/app/api/user/delete-account/route.ts:481`; `apps/web/app/api/user/delete-account/cancel/route.ts exists` |
| A database restore returns post-recovery-point user deletions to live for tombstone types; only account erasures are replayed; device-only bytes are outside every mechanism. | stated requirement | `docs/runbooks/business-continuity.md synced-object table` |
| A shipped mobile binary cannot be rolled back; levers are kill switch, version disable, store release, or minimum contract version, and the last gives mobile users a generic error. | stated requirement | `docs/runbooks/release-rollback.md`, "Mobile: what can be stopped, and how fast"; `apps/web/lib/feature-flags/version-disable.ts exists` |
| Restored encrypted rows need the key active at the recovery point supplied as <NAME>_RETIRED and a reencrypt sweep, or connector grants, custom connectors, GitHub installations and 2FA rows stay unreadable. | stated requirement | `docs/runbooks/database-backup-restore.md`, "The encryption-key implication" |
| AGI_DATABASE_PROVIDER selects neon (default) or postgres, making a host swap a configuration change; the logical drill proves dump and restore portability. | stated requirement | `docs/runbooks/database-backup-restore.md`, "One-day host-swap procedure" |

## Open questions

- Is SOFT_DELETED_RESOURCE_PURGE_ENABLED set in production, and are soft-deleted rows therefore still kept forever?
- What are the recovery windows for memory restore and custom-agent restore (routes read only by name)?
- Do desktop, mobile, CLI, VS Code and Chrome show any restore control for deleted chats, or is it web only?
- Does the account-deletion 24-hour deadline match the documented grace in the privacy pages, and is the Sign in with Apple note shown on all apps?
- Has apps/mobile/services/api.ts since started recognising CLIENT_UPDATE_REQUIRED (not re-verified)?
- Founder has not stated RPO or RTO; no second region or provider is planned in any document read.
- Is there any admin tool to restore one user's deleted rows from a Neon branch without a full restore? None found.
- Do the runbooks for legal hold, incident communication and security.md section 3 change any recovery step? Not read.
- Does the web UI on other apps expose the cancel path for a scheduled account deletion? Not checked beyond web routes.

## Project documents found out of date

- `docs/runbooks/release-rollback.md`: Nothing found contradicting code; the statement that the workflow is disabled held on 2026-12-05 (`gh workflow list --all`), and the intro says the only rollback was an in-job step until 2026-09-18, while that in-job step still exists. The code says: deploy-production.yml still contains a failure() rollback step using vercel rollback, alongside the dispatch inputs and a rollback-web job. (.github/workflows/deploy-production.yml:515-525,15-25,819)
- `docs/runbooks/personal-data-breach.md`: Last updated 2026-10-03; its claims that no admin route or script calls sendBulkTransactionalEmail and that no in-product or public notice route exists were not re-verified against current code. The code says: Not re-checked in code in this pass; treat as unverified rather than wrong. (docs/runbooks/personal-data-breach.md section 5 (header date 2026-10-03))

## Open recovery gaps

None of the paths above has a published recovery objective. The open gaps are recorded in `audit/blockers/31-database-backup-restore-open-gaps.md` (no RPO or RTO, backup bucket and versioning not provisioned, erasure replay not asserted in CI), `32-incident-response-open-gaps.md` (no pager vendor, no external uptime monitor), `33-release-rollback-open-gaps.md` (rollback target is Vercel's, audit write best effort) and `34-business-continuity-open-gaps.md` (no declared targets, no second region, no 24/7 on-call). As of 2026-12-26 `scripts/config/rollback-floor.json` is still `{"web": null}`. [code]

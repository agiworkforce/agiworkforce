# Break-glass production access

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

## Why this exists

Until this runbook, `/security` and `/trust` both said the same true thing:
production database credentials existed, the operator held them, and there was
no just-in-time approval, no scope, no expiry and no audit trail over them.
Every action the application takes on a tenant's behalf was audited; the one
path with the most authority was not.

The mechanism is `apps/web/lib/server/support-access-service.ts` and migration
`apps/web/db/neon/0229_support_access_grants.sql`. This document is the part
that is a process rather than code, plus the two things a reviewer always asks:
how an operator's access ends when they leave, and what stops a production
tenant being assembled by hand in the database.

## Which path applies today

| Date                                                            | Where the product runs                      | Use                                                              |
| --------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------- |
| 2026-12-26, until step 11 of `docs/MAC_STUDIO_SETUP.md` is done | the web app on Vercel, the database on Neon | [Today: Vercel and Neon](#today-vercel-and-neon)                 |
| After that step (planned by 2027-01-01, D-2026-12-25-02)        | our own Mac Studio                          | [After the move: the Mac Studio](#after-the-move-the-mac-studio) |

The Mac Studio is prepared and nothing of ours runs on it yet. Going back to Vercel after
the move makes the first row true again. The person who makes the switch updates this table
in the same change.

Requests, approvals, the record and the keys (the sections after these) are the same on both,
because they are part of the application.

## The rule

**Holding credentials is not access.** Reading one workspace's data as an
operator requires an approved, unexpired grant naming that workspace and the
scope of the read. There is no exception for an incident: an incident is the
case the eight-hour ceiling and the one-hour default were sized for.

## Opening the database by hand

Two rules hold on every host:

- Allowed reasons: repairing the product, a legal duty, or a person's own request about their own data. A
  customer's workspace is never one of them without the grant below.
- **Not settled:** recording a vendor invoice each month
  (`docs/runbooks/infrastructure-cost-allocation.md`) is also a production write and is not in that list. It
  reads no personal data. The founder has to add it as a reason or choose another way:
  question 86 in `audit/decisions/open-questions.md`.
- With one operator nobody can approve a grant, because a second person must. Until there is one, a
  workspace's content is not read at all; ask its owner to send what is needed.

### Today: Vercel and Neon

Whoever is signed in to our Neon project, or holds a production connection string, can reach the
database. The connection strings are settings of the Vercel project and secrets of the
`production-web` environment on GitHub. This repository has no command that opens production by hand
and no code that records such a connection, so the person who does it makes the record:

1. Write the date, the reason and the statements you plan to run in the ticket or incident record
   first, without anybody's name.
2. Read before you write. Rehearse any change on a branch or a restored copy, see
   `docs/runbooks/database-backup-restore.md`, "Today, on Neon". Schema changes go through the migration
   runner only (`docs/architecture/database.md`).
3. Afterwards add what ran, how many rows it touched and who ran it. If personal data was read without
   an allowed reason, follow `docs/runbooks/personal-data-breach.md`.

On 2026-12-26 the production database is paused until about 2027-01-01
(`docs/work/mac-studio-first-run.md`), so it may not answer at all.

### After the move: the Mac Studio

This part is prepared and not in use. One person will reach everything on the machine: whoever has the
Mac's password. No code can stop that person, so these make it visible instead:

- `bash infrastructure/self-host/live.sh open-database` is the only way that is allowed. It asks for a
  reason, writes it down with the time, and opens the database read-only. The word `write` behind it
  allows changes and asks again. Every statement typed there is in the database's log.
- `live.sh access-log` shows every command given to the machine. A copy goes into each night's encrypted
  backup, where the store's lock keeps it for seven days, so a line removed on the Mac is still in the copy.

## Requesting and approving

1. The operator who needs the access calls
   `POST /api/admin/support-access` with `action: "request"`, the workspace id,
   the scopes (`conversations`, `files`, `projects`, `connectors`, `billing`,
   `audit_logs`, `workspace_settings`, `background_jobs`), the ticket, and a reason of at least 20
   characters. The workspace's owners and admins read that reason under Workspace, Audit, and it
   cannot be taken back from the log, so write it for them. Name no other customer, no colleague and
   no member, the one who consented included: the list hides ids, names and tickets, but not a name
   typed into the reason. In the console this is Accounts, Support access. Only the scopes in
   `SUPPORT_ACCESS_SCOPES_WITH_A_PAGE` (today `background_jobs`) have a page that reads with them,
   and the questions before a request and before an approval say so. Requesting and approving each ask for a fresh confirmation of the
   operator's identity (`requireStepUp` in the same route).
2. A **different** platform operator calls the same route with
   `action: "approve"` and the grant id. The requester approving their own
   request is refused twice over: in `approveSupportAccess`, and by the
   `support_access_grants_needs_a_second_approver` check constraint, so the
   property holds even for a write made directly against the database. The console
   offers the requester no approval and says that another operator has to give it.
3. The grant expires on its own. `ttlMs` may shorten the window; nothing can
   lengthen it past eight hours, because `support_access_grants_is_time_boxed`
   is a constraint rather than a code path. Access ends at `expires_at` whether
   or not anything has run, and the console and the workspace's list say so from that
   moment, by the database's clock and never by the browser's; the daily `/api/cron/expire-support-access-grants`
   sweep then marks the grant `expired` and appends its `expired` trail entry,
   keeping the approval. The eight hours count from the request, so a request older
   than that can no longer be approved: deny it and make a new one. The sweep needs migration
   0403 applied first, and answers 500 (with the counts) when a grant could not be closed.
4. `action: "revoke"` ends a grant early, and `action: "deny"` closes a request
   that should not have been made. Both are recorded. A revoke that comes after the
   grant has run out closes it as `expired`, as the sweep would, so the record never
   says that somebody ended it. The `revoked` entry carries `revokedAt`, the time the
   database gave the revocation; the entry itself can be written later, when it waited
   for the workspace's chain. An entry without it is judged by the time it was written.

### When the customer's consent is the reason

With the purpose `customer_consent` the ticket is the evidence, so it has to be a support case: give the
reference the desk shows (`AGI-...`) or the id. Either way the id is stored. `consentingMember` in `apps/web/lib/server/support-access-service.ts` accepts it only when all of
these hold:

- the ticket is of an active member of that workspace, whose account is open now, so not suspended or locked;
- that member wrote in it while signed in. A recovery request, an appeal, a message through an emailed link
  and what somebody wrote signed out before adding the conversation to an account do not count, and
  neither does a case an operator opened where the member never wrote.

A refused request says which it is: no support case has the reference, nothing in the case counts as
consent, or its writer is not an active member of the workspace with an open account. The last does not
say whether the membership or the account is missing; the account's own card shows both.

The same is checked again at the approval, so a request whose member has left since is refused; deny it.
No code can tell whether the words are a consent. The second operator opens the case from the request in the
console (Accounts, Support access), which also shows the reason and who asked, and reads it before approving.

A grant that is live is not checked again. When the member leaves, is suspended or takes the consent back
while it runs, it still ends by itself within eight hours of the request. End it at once with **Revoke**.

## What is recorded, and what a customer can check

Every transition and every read taken under a grant is appended to `support_access_events`. A page
that finds no grant leaves the content out and appends nothing, because nothing was read: today that is
Operations (`readOperatorContentUnderGrants`), and the general audit log still records that the page was
opened. `assertSupportAccess`, the gate in front of a workspace's encryption keys, does append a
`refused` entry, but no caller asks for keys as support today. That table is append-only
three ways:

- the application role holds no `INSERT`, `UPDATE` or `DELETE` privilege;
- a trigger refuses `UPDATE` and `DELETE` for every role, including the owner
  connection an operator holds;
- each row carries the hash of the previous row for that workspace, so a row
  changed, or removed from the middle, through a direct connection that disabled
  the trigger leaves a break, unless the chain from there on is computed again.

The chain does not show everything. The hash has no key and its recipe is public, so whoever can write
to the table can compute it again, and the newest hash is kept nowhere else, so removing the newest rows
leaves no break (`WEB-SUPPORT-ACCESS-CHAIN-ANCHOR-01` in `audit/registers/known-flaws.md`).

`GET /api/admin/support-access?action=verify&organizationId=…` recomputes the
chain and names the first entry that does not reconcile. Only a platform operator can run it. A workspace's owners
and admins read their own trail under Workspace, Audit, "Support access"
(`GET /api/settings/organization/support-access`), on their own connection and through row-level
security. It shows each step, the purpose, the reason, the data and the times, all taken from
`support_access_events`: `support_access_grants` can be rewritten by a direct connection, and a change
there does not reach this list. A direct connection that rewrites the log itself does reach it, and the
verify endpoint names a break only in the cases above. The list names no operator, no ticket and not the member who consented.

## Keys, and why support cannot read around this

A workspace with a customer-managed key is opaque to us without its own KMS
answering (`apps/web/lib/crypto/cmek.ts`). A workspace on the platform key used
to be the bypass, because the operator holds the platform root. Two changes
close it:

- `resolveOrganizationKeyRing` takes a principal. A `support` principal is
  gated on `assertSupportAccess` for **both** key sources, and a deployment that
  wires no gate refuses support resolution outright rather than serving the
  platform key.
- With `AGI_PLATFORM_KEY_PROVIDER` set to a KMS provider, the environment holds
  only a wrapped platform data key and enveloped secrets
  (`apps/web/lib/crypto/platform-keys.ts`). Unsealing is a call the KMS records
  in a trail we do not write.

`platformKeyPosture()` reports which of the two the deployment is actually in.
Do not claim the second on a public page while the first is configured.

## Employee offboarding from production

Run all of these on the last working day, in this order. An employee who only
changes job runs the steps for the access they no longer need. Each is a step whose
result is visible to somebody other than the person doing it.

1. **Revoke live grants.** `GET /api/admin/support-access?status=approved`,
   then `action: "revoke"` on anything the departing operator requested.
2. **Revoke their staff role.** In the staff console, or
   `DELETE /api/admin/staff-roles`, which asks for a fresh confirmation. Only the platform admin
   can do it (`revokeStaffRole` in `apps/web/lib/server/staff-roles-admin.ts`). The
   role is read on every request, so it ends at once, and the audit log keeps who
   revoked it. Skip this step only for somebody who never held a role.
3. **Remove them from the operator allowlist.** `AGI_PLATFORM_ADMIN_USER_IDS`
   in the production settings. It takes effect with the next deployment: on Vercel
   change the variable and redeploy; on the Mac Studio change the app's settings,
   run `live.sh prepare`, then `live.sh update` with the running commit. Until this
   is done they can still request a grant, and a second approver might approve it
   out of habit. If their account used a company address, also end its sessions
   and disable it at the identity provider.
4. **Remove their access to the hosts and vendors.** A grant is the authorisation;
   the credential is the capability, and offboarding has to take both.
   - Today: their membership of the Vercel team, the Neon project and the GitHub
     organization, any database role made for them, and any connection string or
     token they hold. The list of vendors that hold production access is the table
     "Every company the product calls" in `docs/MAC_STUDIO_SETUP.md`.
   - After the move: change the Mac's password and the FileVault recovery key,
     remove their SSH key from the machine's `authorized_keys` and their address
     from the Cloudflare Access login. Do the "today" list as well for every vendor
     that is still in use.
5. **Remove their KMS access.** The IAM principal that can call
   `Decrypt`/`GenerateDataKey` on the platform key, and any grant on a
   customer's key.
6. **Rotate what they could read.** Anything in step 4 or 5 they held long
   enough to copy: the encryption keys through a rotation window, the platform data
   key (`AGI_PLATFORM_DATA_KEY`) where one is in use, and the deployment secrets
   they could read from the environment. The classes and where each is changed are
   in `docs/security/secrets-and-encryption.md`.
7. **Record it.** File the offboarding under the same ticket the access was
   granted against, and note the date each step completed. A reviewer asks for
   this list with dates, not for an assurance that it happened.

## No production tenant is provisioned by hand

Creating or altering a tenant directly in the database is not a shortcut, it is
an unaudited write with no second approver, and it produces a workspace whose
shape no code path can reproduce. Provisioning runs through the org-creation,
SSO and SCIM flows, which are reproducible and leave an audit event.

If a tenant genuinely cannot be created through those flows, that is a defect in
them; fix the flow. If a manual write is unavoidable before that fix lands, it
requires a break-glass grant covering `workspace_settings` on that workspace,
the ticket in the grant reason, and an entry in the same trail as every other
break-glass action, so it is visible in exactly the place a reviewer already
looks, rather than only in a shell history.

## Rehearsal

Twice a year, and after any change to the tables above:

1. Request a grant against a scratch workspace and have a second operator
   approve it. Confirm `expires_at` is set and no longer than asked for.
2. Ask for `background_jobs` in step 1, on a workspace with a job that failed for good, and open
   Operations: the reason of the failure shows, and one `accessed` entry is appended. Open it again
   after the grant has ended: the content is withheld and no entry is appended.
3. Run the verify endpoint. Confirm `intact: true`.
4. On a throwaway copy of the database only, delete one event row with the trigger
   disabled, not the newest one of its workspace, and re-run verify. Confirm it reports the
   break and names the entry after the one you deleted.
   Never do this against production data.
5. As an owner of the scratch workspace, open Workspace, Audit and read each step of the rehearsal in
   "Support access".

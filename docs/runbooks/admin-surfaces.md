# Admin surfaces

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

The administrative surfaces in `apps/web`, who each one admits, and what can be
done from it. Read this before granting anyone access to any of them: the
platform console and an organisation admin role look similar and admit entirely
different populations.

This runbook holds the steps. What every control touches, what protects it, what
it records and whether it can be undone is in
[administration.md](../architecture/administration.md).

The waitlist section below was last read against the code on 2026-12-12; the
rest on 2026-12-26.

## The surfaces

| Route                       | Admits                                                      | Scope                                                             |
| --------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------- |
| `/settings`                 | any signed-in user                                          | their own account                                                 |
| `/admin`                    | a platform operator on the allowlist                        | every account on the platform                                     |
| `/admin/staff`              | a platform operator                                         | staff roles, what staff may do alone, test accounts               |
| `/admin/staff/<role>`       | the staff member who holds that role; an operator opens any | that role's panels                                                |
| `/admin/support`            | an operator, or Support                                     | support cases; see [support-operations.md](support-operations.md) |
| `/admin/support/refunds`    | an operator, or Finance                                     | support cases that wait on a refund                               |
| `/admin/refunds`            | an operator, or Finance                                     | refund requests, disputes, holds on credits                       |
| `/admin/releases`           | a platform operator                                         | what was promoted and rolled back                                 |
| `/admin/plugins`            | a platform operator                                         | plugin submissions and versions                                   |
| `/admin/directory-sync`     | a workspace owner or admin, or an operator                  | that customer's own workspace                                     |
| `/admin/workspace-deletion` | a workspace owner or admin, or an operator                  | that customer's own workspace                                     |

`/operator` no longer renders a page: `apps/web/app/operator/route.ts` answers
with a 308 to `/admin`, which keeps the old tab hash, and the founder console
maps each old hash to the section that now holds it.

One more population is easy to confuse with our own people: an **organisation**
owner or admin. `hasAdminConsoleAccess` in
`apps/web/features/admin/lib/admin-console-access.ts` passes for any Clerk user
whose `publicMetadata.role` is `owner` or `admin`. That is a customer's own role
over their own organisation, held by any customer who created one. It is not
platform access, and it must never be treated as such. The `/admin` layout
admits operators, staff and organisation admins, because it cannot see which page
it wraps, and each page gates itself. `apps/web/app/admin/page.tsx` shows a staff
member the not-found page and sends an organisation admin to `/`.

## Who is a platform operator

`apps/web/features/admin/lib/platform-admin-access.ts` is the only answer for
this group; staff members are the next section. Access is an allowlist of Clerk
user ids in `AGI_PLATFORM_ADMIN_USER_IDS`, comma separated. The code and the
console call an operator the CEO.

Three properties of that gate matter operationally:

- **Ids, not email addresses.** An email can be changed at the identity provider
  by whoever controls the mailbox, which would make the gate only as strong as
  that mailbox.
- **An unset variable denies everyone.** There is no implicit operator. Losing the
  variable locks the platform team out rather than opening the surface up, which
  is the correct direction for a surface that can mutate billing state.
- **The page rendering is not the authorisation.** Every API route behind these
  pages checks again: the same allowlist, or the staff capability the route is
  mapped to. A page that renders for someone who should not see it is a bug to
  report, not access they have.

### Adding and removing an operator

Adding an operator is an environment change, not a database change: add the Clerk
user id to `AGI_PLATFORM_ADMIN_USER_IDS` in the deployment environment and
redeploy. Removing one is the same edit in reverse, and takes effect on the next
request the process serves, because the value is read per request rather than
cached at boot.

Grant it to the smallest set that can run the platform. Everything behind
`/admin` reads every account. Give a staff role instead whenever one covers the
work.

## Staff members and their roles

There are five roles: Support, Finance, Operations, Engineering and Analyst. What
each may do is in [administration.md](../architecture/administration.md), "What
each role is for". An account holds one role at a time.

### Give someone a role

1. Check that `AGI_STAFF_EMAIL_DOMAINS` in the deployment's settings names the
   company's email domain. When it is unset, nobody can hold a role.
2. Ask the person to sign in once with their company email address, verify it,
   and turn on two-factor sign-in in Settings.
3. Open `/admin/staff`. Under "Staff access", enter their account id, choose the
   role, choose "Grant role" and confirm. The account id is on their account in
   `/admin#accounts`. The console asks you to prove it is you.
4. If it refuses, it says which condition failed. Fix that and try again.
5. Ask them to open `/admin/staff/<role>`, and check that `/admin` answers "not
   found" for them.

### Take a role away

Open `/admin/staff`, choose Revoke next to the person and confirm. The next
request they make is refused. To change a role, revoke it and grant the new one.
When someone leaves, revoke the role as well as the steps in
[break-glass-production-access.md](break-glass-production-access.md), "Employee
offboarding from production".

### Change what staff may do alone

The largest credit grant, the largest refund, the daily totals and the daily
counts are on `/admin/staff`, "What staff may do on their own". Change a value,
read the dialog and confirm. "Roll back" restores the values the last change
replaced. A staff member who reaches a limit is told that the action needs the
CEO.

### Test accounts

`/admin/staff` also lists the test accounts. An operator or Engineering registers
one, with a reason. An account with a paid plan or a purchase is a real customer
and is refused. Only an operator can give a test account a plan, and the plan
ends by itself.

## What is on `/admin`

`apps/web/features/admin/pages/OperatorDashboardPage.tsx`, exported as
`FounderConsolePage`. Ten sections, each addressable by location hash so a link
can land on a control rather than on the overview: `today`, `feedback`,
`support`, `accounts`, `models`, `plans`, `features`, `safety`, `money`,
`operations`.

| Section      | Panels                                                                                                                                                                     | What it is for                                                                                                                                                |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `today`      | key numbers, `OverviewStatsPanel`, growth chart                                                                                                                            | the day at a glance                                                                                                                                           |
| `feedback`   | `FeedbackInboxPanel`                                                                                                                                                       | feedback triage, and opening a support ticket from a report                                                                                                   |
| `support`    | `SupportTicketQueuePanel`                                                                                                                                                  | open, unassigned and overdue case counts, and the link to the support desk at /admin/support                                                                  |
| `accounts`   | `AccountLookupPanel`, the list of recent accounts, clear usage for everyone                                                                                                | one account's credits, plan and history, and the incident usage reset                                                                                         |
| `models`     | `KillSwitchesPanel`, `MandatoryRestrictionsPanel`, `RoutingHealthPanel`, `ModelRolloutPanel`, `RoutingControlPanel`, `FreeQuotaAttestationPanel`                           | model kill switches and restrictions, route health, staged rollout, which provider serves a model, free quota gates; see `docs/runbooks/free-quota-models.md` |
| `plans`      | `FreeProgramPanel`, `UpgradeAccessPanel`, `UsagePromotionsPanel`, `WaitlistPanel`                                                                                          | the Free program, paid upgrade access, usage promotions and who joined a waitlist; see the section below                                                      |
| `features`   | `PlatformLeversPanel`, `AdsPanel`, `FeatureFlagsPanel`, `FlagMaintenancePanel`                                                                                             | platform levers, the ads switch and house ads, feature flag state                                                                                             |
| `safety`     | `SecurityOperationsPanel`, `ContentReportQueuePanel`, `CopyrightNoticeQueuePanel`, `ContentTakedownPanel`, `PrivacyRequestsPanel`                                          | security telemetry and account action, the report and copyright queues, takedown, data subject requests                                                       |
| `money`      | link to `/admin/refunds`, `OperatorCostsPanel`, `CostOperationsPanel`, `EconomicsSummaryPanel`, `RouteEconomicsPanel`                                                      | refunds and disputes, provider spend, spending by user, plan or model, the economic picture, per-route margin                                                 |
| `operations` | `OperationsControlsPanel`, `SettingsRegistryPanel`, `CouncilOperationsPanel`, `BackgroundJobsPanel`, `ServiceHealthPanel`, `ServiceDashboardsPanel`, `ProductMetricsPanel` | region moves and release announcements, governed settings, how Council is doing, background jobs, dependency health, dashboards, product metrics              |

Old `/operator` hashes land here: `overview` on `today`, `users` on `accounts`,
`waitlist` on `plans`, `routing`, `rollout` and `quota` on `models`, `flags` on
`features`, `content` and `privacy` on `safety`, `costs`, `routes` and
`economics` on `money`, and `product`, `services`, `dashboards` and `jobs` on
`operations`.

## Watching and controlling Council

Open `/admin#operations`, or the Operations and Engineering role pages. `CouncilOperationsPanel` reads
`GET /api/admin/council` (`health.read`): outcomes, working time, tokens, failed calls, limits and reused
results for customer accounts over a window, and the councils that are stuck now. It never shows a
question, an answer or an account. Provider cost needs `economics.provider_cost`, and what customers were
charged needs `economics.read`, so Operations sees no money and Engineering sees no charges. A database
without migration 0507 answers "Not available yet".

- **Turn it off for everyone:** `KillSwitchesPanel`, capability `can_use_council`.
- **Narrow who has it:** feature flag `council.release`, in `FeatureFlagsPanel`.
- **Change its defaults and limits:** `SettingsRegistryPanel`, area Council.
- **A council is stuck** when a worker should be driving its run and nothing about it has changed for 20
  minutes. The stall sweep (`cloud-agent-run-reaper.ts`) ends such a run by itself later. A count that
  keeps rising means workers are being lost: turn Council off, then read `docs/runbooks/incident-response.md`.

## Money: refunds, credits, holds and disputes

Refunds, disputes and holds on bought credits are at `/admin/refunds`; goodwill
credits are given from the account in `/admin#accounts`. The steps are in
[billing-support-and-refunds.md](billing-support-and-refunds.md). Two rules hold
for all of them:

- Money that has left cannot be called back. Check the account, the charge and
  the amount before you confirm.
- When a request times out, look at the account and at Stripe before you send it
  again. A credit grant sent twice is applied twice (`STAFF-CONSOLE-GRANT-RETRY-01`).

## Changing a governed setting

Open `/admin#operations`, find the setting by its area, and read what uses it. The
panel shows the value, where it comes from (stored, deployment variable or
default), its bounds and the last change. Type the new value and confirm. A
change to the refund policy, or a shorter retention period, also asks for a typed
phrase: the refund policy page changes on the same day, and data past a shorter
period is deleted and does not come back. "Roll back" undoes the last change
only.

## Suspending an account, and answering an appeal

1. Find the account in `accounts`. **Suspend** stops the use of every app; the
   person can still sign in and sees why, with a form to appeal. **Ban**, in
   `safety`, also blocks sign-in at the identity provider. Both need a reason,
   and the reason is kept in the audit log. Both also stop the web plan from
   renewing: read that rule at the end of this page first.
2. An appeal from `/appeal` arrives as a support case whose reason is "appeal". A
   person decides it; the case cannot go back to the assistant. When it was
   written while signed out, nobody has shown that the sender holds the account,
   so do not tell them anything about the account.
3. Compare the appeal with the reason in the audit log. The log deletes old rows
   after its retention period, so for an old suspension the reason may be gone.
4. To lift the suspension, choose **Restore** on the account, read what the result
   says about the plan, then reply in the case. To keep it, reply in the case.
5. What we promise in public is the paragraph "Appeals" in the acceptable use
   policy (`apps/web/app/acceptable-use/page.tsx`): a reference, a reply from a
   person, and what triggered the suspension, unless telling would harm an
   investigation or somebody's safety. It names no time, so do not promise one.

Who may review an appeal is not written down anywhere. With one operator, the
person who suspended the account also decides the appeal.

## Seeing who joined a waitlist

Open `/admin#plans`. The public pages collect an address through a
waitlist form: the platform availability form on `/download` and the home page,
and the Enterprise access form on `/waitlist` and in the dialog the surface
pages open. This tab is the list of everyone who submitted one.

- **Public waitlist.** One row per address and source, newest first, with the
  total and a count per source. The source is the value the form sends, not the
  page the visitor was on, so it separates the Enterprise list from the platform
  availability list but does not name a platform.
- **Consent on record.** Each row shows the latest decision for the purposes its
  own list asks for, and no others; `consentPurposesForWaitlistSource` in
  `apps/web/lib/consent-purposes.ts` owns which purposes those are. A withdrawal
  is the latest decision, so it reads `not granted`. A purpose missing from a
  row has no decision on record for that list and is never consent. That has two
  causes: the row is older than the consent ledger, or the form asked under
  another list's notice when the address was stored. The home page Mobile form
  did the second until the change that derives a form's purposes from its source
  was deployed, so a `mobile` row stored before that deploy agreed to the
  Enterprise purpose, shows no `platform_availability_waitlist` decision here,
  and is not to be mailed a launch notice.
- **Export CSV** downloads the same rows from `GET /api/admin/waitlist/export`,
  with one column per consent purpose. Send a launch notice only to rows where
  `platform_availability_waitlist` says `granted`. `product_updates` is a
  separate choice from joining the list, so mail product news only to rows where
  it says `granted`. An address on two lists has two rows. Cells a spreadsheet
  would run as a formula are written with a leading quote.
- **Paid plan upgrade waitlist.** Signed-in accounts that asked for a paid plan,
  by account id and plan. That table stores a pseudonym rather than an address,
  so reach each one through its account in the `accounts` section. Above the rows the
  tab shows demand counted by the database over the whole list: distinct people,
  and plan requests by plan, by billing interval, by source and by day joined.
  One person can ask for several plans, so people and requests differ.
- **Paid upgrade access.** One switch decides whether paid upgrades are open to
  everyone or held behind the waitlist and access codes. It is the
  `billing.upgrades_open` flag, read on every checkout, portal, seat and store
  request through `hasBillingWaitlistAccess` in
  `apps/web/lib/server/billing-waitlist-access.ts`, so a change needs no
  deployment and no client build and reaches every server within the flag
  definition cache window. An absent flag and an unreadable flag store both
  read closed. Opening and closing each ask for confirmation and write a
  `feature_flag_changed` audit row; the card shows the last change and who made
  it. `AGI_BILLING_WAITLIST_OPEN=1` is a force-open override that holds upgrades
  open whatever the switch says, and the card says so when it is set.
- **Access codes.** Create a code (typed or generated, with a redemption limit,
  an optional expiry and a note), see how many accounts redeemed each, and
  disable one. A code grants upgrade access only, never a plan or a trial.
  Disabling stops further redemptions;
  accounts that already redeemed keep their access. Each creation and each
  disabling writes an `admin_action` audit row with the invite id, never the
  code.

Joining sends no confirmation, and nothing in the product mails the public
waitlist. People on the paid plan upgrade waitlist are told in the app and by
email once upgrades and checkout are open (`/api/cron/notify-upgrade-waitlist`).
Each time the tab loads and each export writes an `admin_action` row to
`security_audit_logs` with the operator id and the row count, never the
addresses. When that row cannot be written the read is refused: the tab shows an
error and the export answers with an error instead of a file, so a failure here
can mean the audit table is unreachable and never means the list is empty. A
join is recorded only after the consent decisions are written, so a visitor who
saw the success message is in this list.

## Rules for acting from these surfaces

- **An action a user cannot undo asks first, and the question names the
  consequence.** `useConfirmAction` in `@agiworkforce/ui` is that surface. This
  is `AGENTS.md` section 9 and it is not optional on an operator control.
- **Privacy requests are legally timed.** The `safety` section is the working queue
  for data subject requests; the procedure and the clock are in
  `docs/compliance/`, not here.
- **A takedown and a ban are logged.** Every change from these panels writes an
  audit event, except the escalation of a support case, which is kept in its own
  table, `support_ticket_escalations`. When another action appears not to have
  been recorded, treat that as an incident rather than as a missing feature, and
  follow `docs/runbooks/incident-response.md`. Audit rows are deleted after the
  period in `docs/architecture/RETENTION_MATRIX.md`, so an old action may
  rightly have no row.
- **A suspension or a ban stops the web plan from renewing.** The customer can no
  longer reach billing, so the plan ends with the current period; nothing is
  refunded. A failed payment is no longer retried. When the person pays for a
  Team plan, everyone with a seat on it loses the plan on that day. Restoring
  the account turns the renewal back on, except where the suspension had to
  remove a scheduled plan change: then the plan still ends. A failed payment
  stays the customer's to pay from billing. When the result line says the
  renewal could not be stopped, submit the action again or cancel the plan in
  Stripe. A plan bought in an app store keeps charging until the customer
  cancels it there.
- **Use the smallest switch.** Turn off one route or one model before a whole
  provider, and one capability before a client version range.
  [provider-outage.md](provider-outage.md) has the steps.
- **An organisation locked out of its own policy** is a different procedure:
  `docs/runbooks/organization-policy-lockout.md`.

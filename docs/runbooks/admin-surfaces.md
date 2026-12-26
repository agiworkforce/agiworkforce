# Admin surfaces

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

The administrative surfaces in `apps/web`, who each one admits, and what can be
done from it. Read this before granting anyone access to any of them: the
platform console and an organisation admin role look similar and admit entirely
different populations.

## The surfaces

| Route       | Admits                               | Scope                         |
| ----------- | ------------------------------------ | ----------------------------- |
| `/settings` | any signed-in user                   | their own account             |
| `/admin`    | a platform operator on the allowlist | every account on the platform |

`/operator` no longer renders a page: `apps/web/app/operator/route.ts` answers
with a 308 to `/admin`, which keeps the old tab hash, and the founder console
maps each old hash to the section that now holds it.

There is a third population that is easy to confuse with the second:
an **organisation** owner or admin. `hasAdminConsoleAccess` in
`apps/web/features/admin/lib/admin-console-access.ts` passes for any Clerk user
whose `publicMetadata.role` is `owner` or `admin`. That is a customer's own role
over their own organisation, held by any customer who created one. It is not
platform access, and it must never be treated as such. The `/admin` layout
admits either population so the org-scoped pages under it (directory sync) work,
and each page gates itself: `apps/web/app/admin/page.tsx` sends anyone who is not
a platform operator to `/`.

## Who is a platform operator

`apps/web/features/admin/lib/platform-admin-access.ts` is the only answer.
Access is an allowlist of Clerk user ids in `AGI_PLATFORM_ADMIN_USER_IDS`,
comma separated.

Three properties of that gate matter operationally:

- **Ids, not email addresses.** An email can be changed at the identity provider
  by whoever controls the mailbox, which would make the gate only as strong as
  that mailbox.
- **An unset variable denies everyone.** There is no implicit operator. Losing the
  variable locks the platform team out rather than opening the surface up, which
  is the correct direction for a surface that can mutate billing state.
- **The page rendering is not the authorisation.** Every API route behind these
  pages checks the same allowlist again. A page that renders for someone who
  should not see it is a bug to report, not access they have.

### Granting and revoking

Adding an operator is an environment change, not a database change: add the Clerk
user id to `AGI_PLATFORM_ADMIN_USER_IDS` in the deployment environment and
redeploy. Removing one is the same edit in reverse, and takes effect on the next
request the process serves, because the value is read per request rather than
cached at boot.

Grant it to the smallest set that can run the platform. Everything behind
`/admin` reads every account.

## What is on `/admin`

`apps/web/features/admin/pages/OperatorDashboardPage.tsx`, exported as
`FounderConsolePage`. Ten sections, each addressable by location hash so a link
can land on a control rather than on the overview: `today`, `feedback`,
`support`, `accounts`, `models`, `plans`, `features`, `safety`, `money`,
`operations`.

| Section      | Panels                                                                                                                                                                     | What it is for                                                                                                                 |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `today`      | overview cards and growth chart                                                                                                                                            | the day at a glance                                                                                                            |
| `feedback`   | `FeedbackInboxPanel`                                                                                                                                                       | feedback triage, and opening a support ticket from a report                                                                    |
| `support`    | `SupportTicketQueuePanel`                                                                                                                                                  | open, unassigned and overdue case counts, and the link to the support desk at /admin/support                                   |
| `accounts`   | `AccountLookupPanel`, clear usage for everyone                                                                                                                             | one account's credits, plan and history, and the incident usage reset                                                          |
| `models`     | `KillSwitchesPanel`, `MandatoryRestrictionsPanel`, `RoutingHealthPanel`, `ModelRolloutPanel`, `FreeQuotaAttestationPanel`                                                  | model kill switches and restrictions, route health, staged rollout, free quota gates; see `docs/runbooks/free-quota-models.md` |
| `plans`      | `FreeProgramPanel`, `UpgradeAccessPanel`, `WaitlistPanel`                                                                                                                  | the Free program, paid upgrade access and who joined a waitlist; see the section below                                         |
| `features`   | `PlatformLeversPanel`, `FeatureFlagsPanel`, `FlagMaintenancePanel`                                                                                                         | platform levers and feature flag state                                                                                         |
| `safety`     | `SecurityOperationsPanel`, `ContentReportQueuePanel`, `CopyrightNoticeQueuePanel`, `ContentTakedownPanel`, `PrivacyRequestsPanel`                                          | security telemetry and account action, the report and copyright queues, takedown, data subject requests                        |
| `money`      | link to `/admin/refunds`, `OperatorCostsPanel`, `EconomicsSummaryPanel`, `RouteEconomicsPanel`                                                                             | refunds and disputes, provider spend, the economic picture, per-route margin                                                   |
| `operations` | `OperationsControlsPanel`, `SettingsRegistryPanel`, `CouncilOperationsPanel`, `BackgroundJobsPanel`, `ServiceHealthPanel`, `ServiceDashboardsPanel`, `ProductMetricsPanel` | operational controls, platform settings, how Council is doing, background jobs, dependency health, dashboards, product metrics |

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
without migration 0491 answers "Not available yet".

- **Turn it off for everyone:** `KillSwitchesPanel`, capability `can_use_council`.
- **Narrow who has it:** feature flag `council.release`, in `FeatureFlagsPanel`.
- **Change its defaults and limits:** `SettingsRegistryPanel`, area Council.
- **A council is stuck** when a worker should be driving its run and nothing about it has changed for 20
  minutes. The stall sweep (`cloud-agent-run-reaper.ts`) ends such a run by itself later. A count that
  keeps rising means workers are being lost: turn Council off, then read `docs/runbooks/incident-response.md`.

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

Nothing in the product mails either list, and joining sends no confirmation. Each
time the tab loads and each export writes an `admin_action` row to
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
- **A takedown and a ban are logged.** Every action from these panels writes an
  audit event. When an action appears not to have been recorded, treat that as an
  incident rather than as a missing feature, and follow
  `docs/runbooks/incident-response.md`.
- **An organisation locked out of its own policy** is a different procedure:
  `docs/runbooks/organization-policy-lockout.md`.

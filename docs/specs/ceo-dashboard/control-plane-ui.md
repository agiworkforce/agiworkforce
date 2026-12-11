# Staff control plane: information architecture and interface (deliverables B and H)

Status: Draft (requirements phase; nothing here is built unless the gap analysis says so)
Owner: Web platform (admin) with design
Last updated: 2026-12-10

This file places every staff control and says how each screen behaves. It follows
`control-plane.md` (core model and glossary) and the design canvas "CEO dashboard plan". It
defines no business rule. Limits, thresholds, expiries and semantics come from their owners, and
the screens read them at run time:

- `staff-roles.md`: the permission matrix, approvals and action classes;
- `entitlements-architecture.md`: the resolver, overrides, plan options, groups and segments;
- `wallet-and-resets.md`: ledgers, buckets, resets and banked resets;
- `testers-and-experiments.md`: tester groups, the flag lifecycle, targeting and experiments;
- `control-plane-prd.md`: acceptance criteria.

## 1. Interface consequences of the core model

- **Tables first.** Cards hold only headline numbers and charts.
- **The URL holds the state.** Section, tab, filter, sort, range and the open record all live in
  the URL.
- **Three parts to every value.** Each shows its effective value, the resolver's explanation, and
  the last change (actor and time). An env-pinned value names the step that releases it.
- **Separate kinds stay separate.** These pairs get separate columns, ledgers and dialogs, and are
  never summed:
  - paid and complimentary plans;
  - purchased and granted credits;
  - credits and banked resets;
  - an entitlement and a release.
- **Counts and metadata only.** Account views never show content. Opening an account records
  `data_accessed`, and the header says so.
- **The server enforces; the interface offers.** A server refusal is shown as given.

## 2. Navigation

### 2.1 Shell

The design canvas sets the shell:

- **Sidebar.** 260 wide, with 34-pixel link rows under sentence-case group headings. ⌘K search
  sits at the top. Groups collapse, and that state is remembered per staff member.
- **Content header.** 48 high, holding the title, the page's date range and page actions.

```
⌘K Search                Customers              Usage and money        Run the platform
Home                       Accounts               Credits and wallets    Product controls
Approvals            3     Groups and segments    Resets and allowances  Automations and jobs
                           Testers                Billing and revenue    Operations
Access                     Support              Insights                 Safety and privacy
  Plans                    Feedback               Analytics            Governance
  Entitlements                                    Metric alerts          Audit log
  Models and providers                                                   Security and access
  Flags and experiments                                                  Platform settings
```

The sketch lays the sidebar's groups side by side; in the product they stack in one column, one
row each.

### 2.2 Section names

Every founder section keeps its own sidebar item, and none is merged. Names are shortened to fit
260 wide and to match the reviewed canvas.

| Founder's section              | Sidebar name          | Reason                                                                                                                                  |
| ------------------------------ | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Overview or Command Center     | Home                  | The canvas name; leader admin consoles open on Home                                                                                     |
| Users and Accounts             | Accounts              | Shorter; staff users live under Security and access                                                                                     |
| Subscriptions and Plans        | Plans                 | Subscription records sit on each account (Billing tab) and in Billing and revenue                                                       |
| Entitlements and Permissions   | Entitlements          | Customer entitlements only; staff permissions are Security and access > Staff and roles, so the two never share a word                  |
| Tester Management              | Testers               | Shorter                                                                                                                                 |
| Experiments and Feature Flags  | Flags and experiments | Flags are the daily object                                                                                                              |
| Usage Analytics                | Analytics             | The founder widened it to the whole product (Business, Product, Apps, Models and quality, Reliability, Cost, Support and trust, Growth) |
| Billing and Revenue            | Billing and revenue   | Holds the canvas's "Revenue and costs" as tabs                                                                                          |
| Automations and Scheduled Jobs | Automations and jobs  | Shorter                                                                                                                                 |
| Audit Logs                     | Audit log             | Shorter                                                                                                                                 |
| Global Platform Settings       | Platform settings     | Shorter                                                                                                                                 |

These keep their names:

- Groups and segments, Credits and wallets, Resets and allowances, Models and providers, and
  Security and access;
- Support, Feedback, Safety and privacy, and Operations, from today's console.

Approvals is new: it is the inbox the matrix's approval flow needs. Product controls and Metric
alerts are new for the founder's widened scope (control and analytics for the whole product).
Product controls is its own section because its controls change what customers see on every app,
which Platform settings (staff-facing values) does not.

### 2.3 Sections, visibility and where today's panels go

"Who sees it" uses the matrix's role abbreviations: SA Super Admin, PA Platform, UM User
Management, BA Billing, TM Tester Manager, FR Feature Release, MA Model, SU Support, AV Analytics
Viewer, AU Auditor.

- **Notes.** Note numbers point to the matrix's limits table: note 1 is aggregate or metadata only,
  and note 3 is scoped to the person's tester groups.
- **Owner.** These cells follow the matrix's "Console sections against this matrix" table, which
  wins on any difference.
- **Missing permissions.** A tab or action the role lacks is absent, not disabled.

| Section (route under `/admin`)           | Tabs                                                                                                                            | Who sees it                                                                                                                                         | Today's panels and pages that move here                                                                                                                                                                         |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home (`/`)                               | none                                                                                                                            | every role, trimmed to its Analytics cell                                                                                                           | `FounderKpiRow`, `OverviewStatsPanel`, `GrowthChart`; the Today stat cards (feedback, beta applications) become needs-attention rows                                                                            |
| Approvals                                | Waiting for me, Requested by me, Decided                                                                                        | SA, AU; every other role except AV its own requests; BA also Support's credit requests                                                              | routing proposals and support-access grants, as two request kinds                                                                                                                                               |
| Accounts (`/accounts`, `/accounts/[id]`) | list, account page                                                                                                              | SA, UM, SU, AU; PA, BA note 1; TM note 3                                                                                                            | `AccountLookupPanel`; the Accounts tab table, grant dialog and per-account reset; account controls from `SecurityOperationsPanel`; per-account codes from `UpgradeAccessPanel`; support access; the refund link |
| Groups and segments                      | Groups, Segments                                                                                                                | all ten; AV note 1; TM note 3                                                                                                                       | none                                                                                                                                                                                                            |
| Testers                                  | Cohorts, Features in test, Applications, Invitations, Test accounts                                                             | SA, UM, TM, FR, MA, AU; AV note 1                                                                                                                   | `TestAccountsPanel` (from `/admin/staff`); beta applications                                                                                                                                                    |
| Support                                  | Live chat, Tickets                                                                                                              | SA, SU; AU metadata (matrix note 15)                                                                                                                | `SupportHandoffQueuePanel` (and `/operator/support`), `SupportTicketQueuePanel`                                                                                                                                 |
| Feedback                                 | Inbox, By feature                                                                                                               | SA, SU; AU metadata (matrix note 15)                                                                                                                | `FeedbackInboxPanel`                                                                                                                                                                                            |
| Plans                                    | Plan grid, Free program, Trials and complimentary plans, Access codes and waitlist                                              | SA, UM, BA, TM, FR, MA, SU, AU; AV note 1; the Access codes and waitlist tab: waitlist SA only, access codes SA and BA                              | `FreeProgramPanel`, `UpgradeAccessPanel`, `WaitlistPanel`                                                                                                                                                       |
| Entitlements                             | Matrix, Overrides, Conflicts, Check an account                                                                                  | as Plans                                                                                                                                            | none                                                                                                                                                                                                            |
| Models and providers                     | Model access, Providers, Routing, Kill switches and restrictions, Health                                                        | SA, PA, MA, AU; BA cost; AV note 1; MA sees Kill switches (note 9)                                                                                  | `ModelRolloutPanel`, `RoutingControlPanel`, `RoutingHealthPanel`, `KillSwitchesPanel`, `MandatoryRestrictionsPanel`, `FreeQuotaAttestationPanel`                                                                |
| Flags and experiments                    | Flags, Experiments, Stale flags                                                                                                 | SA, PA, TM, FR, MA, AV, AU                                                                                                                          | `FeatureFlagsPanel`, `FlagMaintenancePanel`                                                                                                                                                                     |
| Credits and wallets                      | Ledger, Balances, Grant programs                                                                                                | SA, UM, BA, SU, AU; AV note 1                                                                                                                       | the grant dialog                                                                                                                                                                                                |
| Resets and allowances                    | Allowances, Policies, Run a reset, Banked resets, Promotions, History                                                           | SA, UM, BA, TM, SU, AU; AV note 1                                                                                                                   | "Clear usage for everyone", `UsagePromotionsPanel`                                                                                                                                                              |
| Billing and revenue                      | Revenue, Costs, Costing more than they pay, Subscriptions, Refunds and disputes, Ads                                            | SA, BA, AU; SU status; AV note 1; the Ads tab SA, AV, AU only                                                                                       | `OperatorCostsPanel`, `CostOperationsPanel`, `EconomicsSummaryPanel`, `RouteEconomicsPanel`, `/admin/refunds`, `AdsPanel` (`AdsCatalogue`, `AdsStatistics`)                                                     |
| Analytics                                | Business, Product, Apps, Models and quality, Reliability, Cost, Support and trust, Growth, Testers and experiments, Saved views | each view per the matrix's "Whole-product analytics views" table (section 4.16); Home every role, to its Analytics cell                             | `ProductMetricsPanel`, the growth chart                                                                                                                                                                         |
| Automations and jobs                     | Rules, Scheduled, Bulk operations, Run log, Background jobs                                                                     | SA, PA, UM, BA, TM, AU                                                                                                                              | `BackgroundJobsPanel`                                                                                                                                                                                           |
| Product controls                         | Maintenance, App versions, Announcements, Catalog, Plugin moderation, Rate limits, Regions, Provider credentials                | each tab per the matrix's "Whole-product controls" table (section 4.20)                                                                             | `OperationsControlsPanel` (data regions and announcements), `/admin/plugins` (`PluginModerationPage`)                                                                                                           |
| Metric alerts                            | Shared rules, My rules, Firing, History                                                                                         | every role for My rules; shared rules SA, PA, BA (money), MA (models), AV, AU (matrix)                                                              | none                                                                                                                                                                                                            |
| Operations                               | Service health, Dashboards, Releases                                                                                            | SA, PA, AU                                                                                                                                          | `ServiceHealthPanel`, `ServiceDashboardsPanel`, `/admin/releases`                                                                                                                                               |
| Safety and privacy                       | Security events, Content reports, Copyright notices, Takedowns, Privacy requests                                                | SA; AU metadata; PA and UM the Security events tab                                                                                                  | `SecurityOperationsPanel` (events, alerts, IPs), `ContentReportQueuePanel`, `CopyrightNoticeQueuePanel`, `ContentTakedownPanel`, `PrivacyRequestsPanel`                                                         |
| Audit log                                | Explorer, Exports                                                                                                               | SA, AU; every other role except AV its own records                                                                                                  | none                                                                                                                                                                                                            |
| Security and access                      | Staff and roles, Staff sign-ins, Account security policy, API keys, Approval rules                                              | SA, AU; UM sessions, API keys and events; SU sessions; PA events; everyone their own staff record; Staff sign-ins and Approval rules SA and AU only | `StaffAccessPanel` (from `/admin/staff`)                                                                                                                                                                        |
| Platform settings                        | Settings, Platform levers, Deploy-only values                                                                                   | SA, PA, BA, FR, MA, AU, each to the settings it names; the Platform levers tab SA, PA, AU only                                                      | `SettingsRegistryPanel`, `PlatformLeversPanel`                                                                                                                                                                  |

**One home for each control.** Other places link to it rather than repeat it.

- Kill switches live in Models and providers. Home lists every active switch, a flag shows its
  switch state, and ⌘K offers "Emergency: kill switches".
- Usage promotions live in Resets and allowances.
- Plan values are edited only in the Plans grid.

**Role pages.** `/admin/staff/<role>` and `StaffRoleShell` give way to this one shell, filtered by
the check that `staff-role-panels.ts` makes today. Old role URLs redirect to `/admin`.

**Outside the console.** `/admin/workspace-deletion` and `/admin/directory-sync` are self-service
pages for workspace admins and stay outside it.

**Old links.** `/operator` already redirects to `/admin`. Each hash in `TABS` and `LEGACY_TAB` maps
to where its panel now lives. `OperatorDashboardPage.tab-hash.test.tsx` moves with the map.

| Old hashes                              | New route                       |
| --------------------------------------- | ------------------------------- |
| `today`, `overview`                     | `/admin`                        |
| `feedback`                              | `/admin/feedback`               |
| `support`                               | `/admin/support`                |
| `accounts`, `users`                     | `/admin/accounts`               |
| `models`, `routing`, `rollout`          | `/admin/models/routing`         |
| `quota`                                 | `/admin/models/providers`       |
| `plans`                                 | `/admin/plans`                  |
| `waitlist`                              | `/admin/plans/access-codes`     |
| `features`, `flags`                     | `/admin/flags`                  |
| `safety`                                | `/admin/safety`                 |
| `content`                               | `/admin/safety/content-reports` |
| `privacy`                               | `/admin/safety/privacy`         |
| `money`, `costs`, `routes`, `economics` | `/admin/billing/costs`          |
| `operations`, `services`                | `/admin/operations`             |
| `dashboards`                            | `/admin/operations/dashboards`  |
| `product`                               | `/admin/analytics`              |
| `jobs`                                  | `/admin/automations/jobs`       |

## 3. Global patterns

### 3.1 Search (⌘K)

⌘K or Ctrl K opens one palette.

- **Accounts** by email, id or name, each with its plan and status. Opening one records
  `data_accessed`.
- **Records:** groups, segments, flags, models, providers, settings, saved views and sections.
- **Actions** such as "Grant credits to…" and "Emergency: kill switches". An action opens its
  dialog; the palette never writes.
- **Scope.** Results respect the role's view permissions.

### 3.2 Filter builder and saved segments

```
Match [all ▾]:  Plan is any of Premium, Max
  ┌ Match [any ▾]:  Last active more than 30 days ago
  │                 weekly used at least 80%
  └ + condition
Plan is Premium or Max AND (last active more than 30 days ago OR weekly at least 80%)
1,204 accounts · Sample · Save as segment · Copy link
```

**Fields.** The directory query service publishes the field list, so new plans, models, surfaces
and versions need no client change. The list covers the founder's directory and filter fields:

- plan, effective plan, status, created and last active;
- percent used per bucket (`session`, `weekly`, `weeklyFlagship`, `period`);
- effective access to a model or feature, flag release and experiment arm;
- trial state, group, app version, surface and country;
- balances by kind;
- device class and operating system, both labelled advisory.

**Logic.** Groups nest two deep, each with its own all or any switch, and a sentence restates the
logic.

**Count and sample.** The count updates live. A sample of 20 accounts is available on request.

**Segments.** "Save as segment" stores the conditions, not the accounts.

- **Where it is used.** Staff use a segment to select accounts for a bulk operation, an automation
  or a report. It is evaluated at that moment, never per request, and it never grants anything.
- **Targeting.** To target a flag or carry grants, sync the segment into a dynamic group
  (section 4.5).
- **The segment page.** It lists where the segment is used.

### 3.3 Tables

- **Rows.**
  - Height: 40 by default, 32 compact, 44 on coarse pointers.
  - Numbers use tabular figures.
  - Status is a word and a colour, never a colour alone.
- **Columns.** A column chooser remembers each person's choice. The first column and the selection
  column stay fixed.
- **Sorting.** Sorting runs on the server. A column the backend cannot sort quickly at full size
  says why it is not sortable.
- **Scale (100,000 rows and more).**
  - Paging is by cursor (50, 100 or 200 rows), with virtualised rows.
  - Counts are exact below a threshold the backend sets, then read "about 112,000" with "Count
    exactly".
- **Selection.** "Select 100 on this page", then "Select all 112,340 matching". That hands the
  filter to the bulk workflow and never loads the accounts into the browser.
- **Export.**
  - CSV or JSON, run as a job and listed in Audit log > Exports, never emailed.
  - Account rows with email follow the matrix's export limits (note 2) and class 5.
- **Row actions.** Row menus use `useMenuKeyboard`. Opening a row goes to its page.

### 3.4 Date range, comparison and drill-down

- **Range.** One per page: today, 7, 28 or 90 days, 12 months, or custom.
- **Comparison.** The previous period, the same period last year, or none.
- **Time zone.** UTC or the viewer's.
- **In the link.** All three are kept: `?range=28d&compare=prev&tz=utc`.
- **Freshness.** Every number shows when it was updated and its source's lag.
- **Drill-down.**
  - Every number and chart point links to the rows behind it, with the same range.
  - A breadcrumb keeps the path.
  - Back restores the filter and scroll position.

### 3.5 States

| State             | What the screen shows                                                                                                |
| ----------------- | -------------------------------------------------------------------------------------------------------------------- |
| Loading           | Skeleton rows in the final layout. Actions show `Spinner` with a label.                                              |
| Empty             | Why it is empty and the next step ("No accounts match. Remove 'Last active'.").                                      |
| Error             | What failed, Retry and the request id. The rest of the page still works.                                             |
| Stale             | "Updated 42 min ago, expected every 5". An unverifiable resolver answer reads "Could not verify", never the default. |
| Permission denied | The section is absent from the sidebar. A deep link gets the not-found page (the 404 policy in `staff-roles.md`).    |
| Over a limit      | The limit and today's use, then Request approval naming the eligible approver.                                       |

### 3.6 Changes: confirmation, step-up, undo and approval

Every write takes a reason. The dialog follows the action class that `staff-roles.md` sets in
"Step-up and confirmation per action class".

| Class                    | What the interface does                                                                                                                                  |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Reversible, one target | `useConfirmAction` names the account and the effect, then step-up. Afterwards Undo appears in a toast, in Home's recent changes and on the audit record. |
| 2 Money or not undoable  | The confirmation names the amount, the account and that it cannot be undone. Step-up is bound to the amount.                                             |
| 3 Bulk or global         | The bulk workflow (section 4.3), with a typed phrase.                                                                                                    |
| 4 Needs approval         | The primary button reads "Request approval", and nothing is written until it is approved.                                                                |
| 5 Access and audit       | A typed phrase where the matrix asks for one.                                                                                                            |

**Confirmation wording.**

- The title names the target and the count ("Reset `weekly` for 1,204 accounts?").
- The body says what changes, who feels it and when it ends.
- It also says whether the change can be undone, only compensated, or neither; the compensations
  are in `wallet-and-resets.md` section 6.1.

**Emergencies, holds and cancelling.**

- An emergency action never waits for approval. Its dialog says "Reviewed after the fact".
- A `sole_approver` action on hold appears on Home with Cancel.
- Cancelling at any step says "Nothing was changed".

These follow the matrix's Approvals rules.

### 3.7 Keyboard

| Keys              | Effect                                |
| ----------------- | ------------------------------------- |
| ⌘K                | Search and actions                    |
| `/`               | Page filter                           |
| `j`, `k`          | Move the row focus                    |
| Enter             | Open the row                          |
| `x`               | Select the row                        |
| Shift `x`         | Select a range of rows                |
| `g` then a letter | Go to a section                       |
| `?`               | Shortcut sheet                        |
| ⌘ Enter           | Submit a dialog                       |
| Esc               | Close and return focus to the trigger |

- **No write from one key.** Single-key shortcuts can be turned off (WCAG 2.1.4).
- **Builders.** Every builder works by keyboard, and reordering has Move up and Move down
  alongside drag.

### 3.8 Phone (below 768)

The phone is for reading and triage.

- **Layout.**
  - The sidebar becomes a sheet.
  - Tables become two-line lists.
  - Charts keep their table view.
  - Grids and builders are read-only.
- **Triage actions.** These are class 1 writes, so they still confirm and step up:
  - claim and reply in Support;
  - mark read, resolve and assign in Feedback;
  - acknowledge an alert;
  - reject an approval.
- **Everything else** needs a computer. Approvals and emergency actions on a phone are a founder
  decision (section 6).

## 4. Screens

### 4.1 Home

1. **Needs attention.** One row per item, each linking to its place:
   - active kill switches and restrictions;
   - approvals waiting and `sole_approver` holds;
   - failed bulk operations and automation runs;
   - queues not draining and support waiting;
   - routing below its health gate;
   - grants, memberships and flags expiring within 7 days;
   - accounts costing more than they pay, with the count (section 4.17);
   - metric alerts firing (section 4.19);
   - maintenance mode on anywhere, and outdated app versions above their share;
   - env-pinned levers;
   - pending beta applications.
2. **Headline numbers.** Cards with deltas and sparklines:
   - signups;
   - active accounts;
   - paying accounts by plan;
   - revenue and cost, for money roles;
   - error rate.
3. **Trends.** Signups, active accounts and usage.
4. **Funnel.** Signup, first chat, returning, paying.
5. **Recent staff changes.** Each with Undo where one exists.

### 4.2 Accounts list

**Columns.** Every directory field the founder listed is a column:

- id, name, email and created;
- paid plan, complimentary plan, status, subscription expiry and trial end;
- percent used per bucket and the next reset;
- purchased credits, granted credits and banked resets;
- groups, experiments, primary model and surfaces;
- last active and app version.

The default set is account, plan, status, `weekly` used, last active and surfaces.

**Quick filters.** Plan, inactive 30 days, exhausted, over 80%, trial expired, tester and
suspended.

**Actions.** Open an account, or start a bulk operation (section 4.3).

### 4.3 Bulk operation workflow

```
1 Select ── 2 Action ── 3 Preview ── 4 Dry run ── 5 Confirm ── 6 Progress ── 7 Results
```

1. **Select.** From a table selection, a segment, a group or a pasted list. Unknown ids are
   listed.
2. **Action.** One from the catalogue below, with the same form as the single-account dialog:
   - reset buckets or boost an allowance;
   - grant credits or banked resets;
   - change plan, give a complimentary plan, or extend a trial;
   - turn a feature on or off;
   - change model access or limits;
   - add to or remove from a group;
   - revoke access.
3. **Preview.** The list freezes here (`wallet-and-resets.md` section 6.2). The preview shows:
   - the count, and the total amount or count;
   - 20 sample accounts with before and after;
   - skipped accounts with reasons (suspended, already has it, denied at a higher layer, outside
     scope).

   A changed filter needs a new preview.

4. **Dry run.** Counts by outcome, and the first failures with reasons.
5. **Confirm.** A reason and a typed phrase, then a step-up bound to the frozen list.
   - Past the matrix's threshold, the button reads "Request approval".
   - "Schedule" sets a date, time and zone instead of running now.
6. **Progress.**
   - A live, polite status shows succeeded, failed and skipped.
   - Pause and Cancel apply to the accounts not yet done.
   - Closing the page does not stop the operation.
7. **Results.** One row per account, with a filter to failed.
   - "Retry failed" reuses the operation's key, so finished accounts are not repeated.
   - Export.
   - Undo where `wallet-and-resets.md` section 6.1 gives a compensation.

### 4.4 Account page

**Header.**

- Name, email and a copy-id button.
- Status, as a word: Active, Suspended or Banned. Restrictions are account denials and show on
  the Entitlements tab, not as a status.
- The paid plan, with any complimentary plan beside it and its end ("Complimentary Max until
  24 Dec").
- Created, last active and surfaces.
- "Your view is recorded".
- An Actions menu filtered by role.

| Tab                   | Content                                                                                                                                                                                                                                                                       | Actions                                                                   |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Overview              | Facts (plan, expiry, trial, region, workspace); percent used and reset time per bucket; three balances: purchased credits, granted credits, banked resets; active overrides with expiry; activity counts per surface; payments summary; open tickets; last five staff changes | the Actions menu                                                          |
| Entitlements          | Every feature, model, provider and limit: effective value, deciding layer, reason, floor, expiry, last change. Filters: kind, only overridden, only different from plan                                                                                                       | Grant or deny, with value, expiry and reason                              |
| Usage                 | The breakdown by app and by category (section 4.18), with the bucket switch and date range                                                                                                                                                                                    | Drill down to the day                                                     |
| Resets                | The four buckets with percent used, next reset and the current reset floor; an active boost as its own row; the effective reset policy; reset history; banked resets by category (`session_weekly`, `session`, `period`) with expiry, and their ledger                        | Reset (choose buckets), Boost, Grant banked resets, Use one for them      |
| Credits               | Lots by kind and category with remaining balance and expiry; the ledger (section 4.9)                                                                                                                                                                                         | Grant, Revoke remainder, Adjust                                           |
| Billing               | Subscriptions by store, payments, invoices, refunds; complimentary plans in their own table                                                                                                                                                                                   | Change plan, Give complimentary plan, Extend trial, Change expiry, Refund |
| Groups and testers    | Memberships: group, purpose, source (staff, invitation, automation, import, segment sync, self), start, end, actor, what the group grants; flag releases and experiment arms with the matching rule                                                                           | Add to group, End membership                                              |
| Sessions and security | Sessions (surface, device class, OS, region, last seen); sign-in history; security events; API keys (name, scopes, created, last used); two-factor                                                                                                                            | Revoke sessions or keys, Suspend, Ban, Reactivate, Support access         |
| History               | One timeline of staff changes, automation and policy runs, expiries, billing and support events                                                                                                                                                                               | Undo or compensate, per record                                            |

**Restrict and unrestrict.** The Actions menu offers Restrict and Unrestrict only to SA and UM
(`control-plane.md`, rule 12).

- **Restrict** adds layer 7 denials, each with a reason and an optional expiry.
- **Its confirmation** names the features or models the account loses, on every app, until when.
  It also says that only SA or UM can lift the restriction.
- **Unrestrict** names what the account regains.

**Effective-access explainer.** Expanding an Entitlements row shows the chain the resolver
returns, without recomputing it. The first line is the answer:

- whether the item is allowed;
- the deciding layer and its reason;
- the floor, which is the lowest plan that would allow it, or "none".

The eight layers follow in order, each with its verdict, record, actor and date. The deciding
layer is marked in words. A deny whose source is a restriction shows a lock and "Restriction: only SA or UM can
lift this". Other roles get no Grant control on that row, because no grant from them can supersede
it.

```
Deep Research    Not allowed · layer 5 · "off for Premium" · lowest plan that allows it: Max
 1 Global restrictions   no opinion
 2 Account state         Active
 3 Release               released: flag deep_research, rule "GA"
 4 Base plan             Premium includes it
 5 Plan override         removes: off for Premium · 10 Dec · CEO · "cost review"   ← decides
 6 Groups                no opinion
 7 Account override      none
 8 Workspace policy      not reached
```

### 4.5 Groups and segments

**Groups list.** Columns:

- name and purpose;
- kind: static, dynamic or system;
- lifecycle state (draft, active, paused, archived);
- members and grants;
- flags that target the group;
- owner and term.

The Free program's early-access cohort appears as a read-only system group.

**Group editor.** Its tabs follow `testers-and-experiments.md` section 1 and
`entitlements-architecture.md`:

- **Details:** name, purpose, owner, term and consent text version.
- **Members:** add by search, paste, invitation or segment snapshot. Adding members is checked as
  if each of the group's grants were given to each new member (`control-plane.md`, cross-cutting
  rule 1):
  - the add dialog lists the grants the group carries and their total value for the new members;
  - a grant the adder cannot give blocks the add and names the capability;
  - past an approval threshold, the button becomes Request approval.
- **Release:** the flags that name the group.
- **Grants:** layer 6 features, models, limits, credits and a complimentary plan.

**Dynamic groups.** A dynamic group is kept in step with a segment by a scheduled job. Its editor
shows:

- the source segment, with a link;
- the sync schedule;
- the last sync time and its result (added, removed, failed);
- "Sync now".

Members it adds carry the source `segment sync`, so every grant still traces to a membership. Its
Members tab cannot be edited by hand. Each sync is checked like an add, with the creator as the
actor. The Grants tab offers no complimentary plan or credits unless an approved member-count
ceiling exists, and then shows it.

**Pause and archive.** Pausing states that every member loses every grant while the group is
paused. Archiving states the restore window.

**Segment editor.**

- The filter builder, with its live count and sample.
- Where the segment is used (bulk operations, automations, reports, dynamic groups).
- "Snapshot to group", which makes a static copy and says it will not update.
- "Make a dynamic group".

### 4.6 Testers

- **Cohorts.** Each cohort page carries the panels in `testers-and-experiments.md` section 6:
  - features and models assigned, with expiry;
  - active testers and those who left;
  - adoption, usage and cost, and errors;
  - linked feedback and bugs: text only for roles the matrix lets read feedback; other roles see
    counts and links (cross-cutting rule 7);
  - app versions and surfaces;
  - experiment arms;
  - what expires within 7 days.
- **Features in test.** Each flag below GA, with its state, cohorts and adoption.
- **Applications.** Beta applications, for review.
- **Invitations.** Code, group, sent, accepted and expires, with Revoke.
- **Test accounts.** Today's registry.

### 4.7 Plans grid

**Rows and columns.** Rows are options, grouped as models, providers, features, counts, quotas,
allowance buckets and context. Columns are plans. Each cell shows On, Off or a value.

**Cells.**

- **Changed cells** carry a marker and the word "changed" (WCAG 1.4.1). Hovering shows the default
  and the last change.
- **Deploy-only cells,** such as prices, show a lock and the reason.
- **Free program cells** write through the Free program.
- **Opening a cell** gives a side panel with the default, history, accounts affected and the editor.

**Staging and applying.** Edits stage in a bottom bar: "3 changes staged · Discard · Review and
apply". The page reserves the bar's height, so it never covers focus (WCAG 2.4.11).

- **Review.** It lists each diff and the accounts affected per plan. It warns where a change takes
  away what the pricing page promises; the rule is in `entitlements-architecture.md`.
- **Applying.** One step-up applies all staged changes.
- **Who.** Plan values are SA's alone.

### 4.8 Entitlements

| Tab              | Content                                                                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Matrix           | Each plan's effective defaults with plan overrides, read-only; cells link to the grid                                                                    |
| Overrides        | Active group and account grants and denials: target, item, effect, source, actor, reason, expires. Filter by expiring, item or actor. Bulk: end selected |
| Conflicts        | Contradicting rules, such as a group grant beside an account denial or a grant blocked by a kill switch, with the winning layer and a link to fix it     |
| Check an account | The account's Entitlements tab, read-only, with the explainer                                                                                            |

### 4.9 Credits and wallets

**Ledger.** Append-only, with no edit or delete. Its columns come from `wallet-and-resets.md`
section 2.1:

- time and account;
- entry kind: `purchase`, `grant`, `consume`, `release`, `expire`, `revoke`, `adjust`, `refund`,
  `carry`;
- category, lot, amount and the lot's remaining balance;
- actor, reason and source;
- the reversed entry, the bulk operation and the policy run.

**Balances.** Per account, by kind.

**Grant programs.** Scheduled and recurring `grant_credits` policies, built in the reset policy
builder.

**Credit grant dialog.**

- **Fields:**
  - accounts and amount;
  - category: `promotional`, `tester`, `compensation` or `referral`;
  - usage categories;
  - expiry, with "Never expires" only where `wallet-and-resets.md` permits;
  - reason.
- **Preview.** The balance before and after, and the role's per-action and daily limits with
  today's use (matrix note 6). Over a limit, the button becomes Request approval and names the
  approver.
- **Confirmation.** It names the account, amount and expiry, and says that an unspent remainder can
  be revoked but spent value cannot.

### 4.10 Resets and allowances

| Tab           | Content                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Allowances    | Bucket sizes per plan, from the Plans grid                                                                                |
| Policies      | Name, version, scope, action, buckets, schedule, next run, last result, enabled                                           |
| Run a reset   | One account, a selection, group, segment or everyone, through the bulk workflow; everyone keeps today's typed phrase      |
| Banked resets | Balances per account and category, and their own ledger in counts: `grant`, `accrue`, `apply`, `expire`, `revoke`, `trim` |
| Promotions    | `UsagePromotionsPanel`                                                                                                    |
| History       | Past resets, boosts and promotions                                                                                        |

**Reset policy builder.** There is one control per field of the policy entity
(`wallet-and-resets.md` section 4.2). The builder shows only the fields the chosen action uses and
restates the policy as a sentence:

> Every Monday at 09:00 America/New_York, reset `session` and `weekly` for members of Mobile beta
> whose `weekly` use is at least 50%.

- **Scope.** A segment is frozen at each run, and the run records the frozen list (cross-cutting
  rule 3). The form says so.
- **Emergency.** Offered to the Super Admin only, and only for resets. It skips the second approver
  but still asks for step-up and a typed phrase (rule 8).
- **Preview.**
  - the next five runs, in the policy's zone and the viewer's;
  - the accounts that match now, and the accounts skipped, with the condition that failed;
  - the policy now effective for each bucket.
- **Refused saves.** A save that would leave two recurring policies tied for one account and
  bucket is refused. The message names the other policy and offers the priority field.
- **Versions.** Every edit saves as a new version, with a diff.

### 4.11 Flags and experiments

**Flag list.** Columns: key, state, surfaces, rules, exposure over 7 days, owner, expiry and last
change.

**Flag editor.** Forms, not raw JSON. A read-only JSON view is available.

- **Header.**
  - The state is one label from `testers-and-experiments.md` section 2, Disabled through GA to
    Deprecated.
  - The next states are offered only to the roles that section allows, with its conditions shown
    as a checklist.
  - The header also shows the kill switch, surfaces, prerequisites and minimum app version.
- **Rules.** An ordered list in the evaluator's order: overrides, group overrides, rules, then the
  default.
  - Each rule reads "If [conditions or groups] serve [variant] to [percent]". Conditions are
    request-time fields.
  - Segments are not offered. The editor points to the dynamic group instead.
  - "Everyone except…" is one control that writes both rules.
  - A rule with a rollout cannot be re-keyed, and the editor says why.
  - Advisory keys carry a label.
  - A field another control owns is refused, with that control named.
- **Targeting preview.** Required before every save (`testers-and-experiments.md` section 3):
  - the accounts affected, by plan, group and surface;
  - 50 samples;
  - who gains and who loses;
  - accounts served while suspended or restricted, which must read 0.

  One account can be checked to see which rule matched.

- **Schedule.** A ramp, expiry, and scheduled versions that can be cancelled until they fire.
- **Versions.** A diff between any two versions. Restoring writes a new version.
- **Propagation.** The page states the delay recorded in section 3, not "instant".

**Experiment editor.** The fields come from `testers-and-experiments.md` section 4:

- hypothesis, owner and domain;
- eligibility, arms and weights, and the holdout;
- assignment unit and exposure event;
- primary metric and guardrails;
- start, end and decision.

The editor enforces that section's rules:

- forbidden domains are refused as they are typed;
- arms, weights and eligibility lock at start;
- results show the trust band and a sample-ratio warning;
- stopping names the arm everyone returns to;
- archiving waits for the decision.

### 4.12 Models and providers

**Model access matrix.**

- **Rows.** Catalog models, grouped by provider; new ones need no redesign.
- **Columns.** Global state, each plan, and each group with model grants.
- **Cells.** In words: Included, Off for this plan, Added, Preview or Killed.
- **Filters.** Provider, capability, release stage and removal date.

**Model panel.**

- picker visibility and the default per plan;
- quotas and rate limits;
- maximum effort;
- the fallback chain;
- versions and previews;
- the experiments using the model.

**Check an account.** This mode replaces the plan columns with one account's effective access. Each
cell shows the resolver's layer, reason and floor, with a chip naming the source: plan, group,
tester, override, workspace or kill switch.

**Other tabs.**

- **Providers:** gateways, regions, local inference, health and quota checks. Credential health
  lives in Product controls and is linked here.
- **Routing:** routes, family slots, and rollout with promote and roll back. Past MA's staging
  limit (matrix note 9), the button reads Request approval.
- **Kill switches and restrictions:** each asks for its typed phrase.
- **Health:** failures and fallback rate.

### 4.13 Automations and jobs

**Rule builder.** A rule reads When, If, Then, With.

- **When:** a schedule, an event (group joined, plan changed, signup, grant expiring) or a usage
  threshold.
- **If:** conditions from the filter builder, or a segment. A segment is frozen at each run.
- **Then:** actions from the bulk catalogue.
- **With:** expiry and rollback (including `revoke_on_exit`), notifications, accounts per run, and a
  pause when failures pass a rate.

**Testing and enabling.**

- "Test" is a dry run.
- A rule is Draft, Enabled or Paused.
- Enabling asks for any approval once (matrix note 11).

**Creator's permissions.** The builder offers only the actions the creator holds. If the creator
later loses one, the rule reads "Paused: creator no longer holds <action>".

**Run log.** Columns: run, rule, trigger, started, frozen count (the accounts the run froze),
succeeded, failed, skipped, duration and status. A run that catches up a missed occurrence is
marked "Catch-up", and only the latest missed occurrence runs, once (rule 3). Opening a run shows
its frozen list and per-account results, with Retry failed, which reuses the run's keys.

**Other tabs.**

- **Scheduled:** what runs next.
- **Bulk operations:** each operation with its results page.
- **Background jobs:** today's panel.

### 4.14 Approvals inbox

**Columns.** Requested, requester, action, scope (count or amount), threshold met, eligible
approvers, expires and status.

**Request page.**

- **The payload.** The frozen payload, beside the same preview computed now.
- **A changed target.** If the target has changed, the page says execution will be refused and the
  request must be raised again.
- **Approver's actions.** Approve (with step-up bound to the request), Reject (with a reason), or
  Narrow.
- **Requester's action.** Withdraw, until a decision is made.
- **Self-approval.** Approve is absent for one's own requests and one's own account.

The rules are in the matrix's Approvals section.

### 4.15 Audit log explorer

**Filters.** Time, actor (staff, automation or system), target type and id, action, result, and
operation or approval.

**Columns.**

- time (UTC, with local time on hover);
- actor;
- action and target;
- a compact before-and-after diff;
- reason;
- result;
- operation.

**Drawer.**

- the full diff;
- the request and step-up ids;
- the approval chain and linked records;
- Revert or Compensate, where allowed.

**Read-only.** Records are never edited or deleted.

**Exports.** They follow section 3.3. AU may export.

### 4.16 Analytics and Billing and revenue

Analytics covers the whole product. Our database is the source of every business number,
`product_analytics_events` of feature usage, and cost events of cost. PostHog is for deeper
exploration only and never the source of a number shown here.

| View                    | Content                                                                                                                                                                                                                                         |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Business                | Accounts, active, paying, revenue, provider and infrastructure cost, margin, conversion, retention, churn, accounts costing more than they pay                                                                                                  |
| Product                 | Per feature (chat, projects, files, memory, artifacts, AGI Code, agents and Work, Deep Research, images, video, voice, search, connectors, skills, plugins, scheduled tasks, browser and computer use): adoption, engagement, funnel, retention |
| Apps                    | Per app (web, desktop, mobile, Chrome, VS Code, CLI, API): daily, weekly and monthly active, sessions, versions in use, share on outdated versions, crash-free rate, error rate                                                                 |
| Models and quality      | Per model and provider: errors, time to first token, total latency, fallbacks, refusals, regenerate rate, thumbs up and down, cost per turn; Auto's decisions and quality checks                                                                |
| Reliability             | Error rate per route, SLOs, incidents, job and cron health, queue depth                                                                                                                                                                         |
| Cost                    | Inference by model, provider, feature, app and plan; infrastructure by vendor, shown as "No data source yet" until each vendor import exists                                                                                                    |
| Support and trust       | Tickets, response times, satisfaction, abuse reports, privacy requests, security events                                                                                                                                                         |
| Growth                  | Acquisition sources, campaigns, store installs, referrals, signup funnel, retention cohorts                                                                                                                                                     |
| Testers and experiments | Participation, adoption, errors and feedback per cohort and flag; experiment results                                                                                                                                                            |
| Revenue (Billing)       | Revenue by plan. Paid usage, granted credits and complimentary plans are separate labelled series, never stacked into revenue                                                                                                                   |
| Costs (Billing)         | Today's cost and economics panels                                                                                                                                                                                                               |

**Every view has the same tools.**

- The date range and comparison (section 3.4).
- Filters by plan, app, country, version and group.
- Saved views and export.
- Drill-down to rows.
- "Deep dive in PostHog", which opens the same range and filters there. It is hidden while the
  integration is pending.

**Who sees each view.** These cells come from the matrix's "Whole-product analytics views" table,
where X marks export:

| View                    | Who sees it                                                                                   |
| ----------------------- | --------------------------------------------------------------------------------------------- |
| Business                | SA, BA, AV (with export); UM counts; AU                                                       |
| Product                 | SA, FR, AV (with export); PA, UM, MA, AU; TM its groups                                       |
| Apps                    | SA, PA, FR, AV (with export); SU, AU                                                          |
| Models and quality      | SA, MA, AV (with export); PA, AU; BA cost per turn                                            |
| Reliability             | SA, PA (with export); FR, MA, AV, AU                                                          |
| Cost                    | inference: SA, BA, MA, AV (with export), AU; infrastructure: SA, BA, AV (with export), PA, AU |
| Support and trust       | SA (with export); SU, AU; PA and UM security only; AV counts                                  |
| Growth                  | SA, AV (with export); BA, FR, AU                                                              |
| Testers and experiments | SA, FR, AV (with export); MA, AU; TM its groups                                               |

A view a role lacks is absent from its tabs. Feedback text
follows rule 7.

**Charts.**

- Colours: blue `#338ced`, orange `#e76624` and aqua `#00a888`, through tokens.
- Each series has a direct label, and units are stated.
- Every chart has "Show as table".

**Reports.** Each report is a segment applied to one of these views (section 3.2).

**Saved views.** Each view keeps its filters, range and comparison, and exports CSV.

### 4.17 Accounts costing more than they pay

The founder asked to be told which accounts cost more to serve than they pay. This screen shows
that list; the money rules (what counts as revenue, how cost is taken, the edge cases) belong to
`control-plane-prd.md` and the billing owner.

**Where it appears.**

- **Home.** A needs-attention row with the count, linking here.
- **Billing and revenue.** The "Costing more than they pay" tab, next to Costs.
- **Digest.** An optional daily digest to staff only, switched on in Platform settings > Settings.

**The tab.**

- **Period.** A switch between the calendar month and the trailing 30 days.
- **Columns:**
  - account;
  - plan;
  - paid;
  - cost, labelled "reported" or "estimated";
  - margin;
  - top model;
  - top app;
  - trend, as a sparkline;
  - a link to the account.
- **Labels.** Three kinds of row are labelled differently and never mixed:
  - a paying account below the margin threshold reads "Loss" or "Low margin";
  - a complimentary plan reads "Complimentary cost", never a loss;
  - a Free account reads "Over Free ceiling".
- **Thresholds.** The margin threshold and the Free cost ceiling are settings-registry values. The
  tab shows both and links to them.
- **Excluded.** Staff and test accounts.
- **Revenue basis.** Until STAFF-CONSOLE-MONEY-MISMATCH-01 is fixed, a banner says the revenue
  basis is under repair.

**Actions.** Nothing happens to an account automatically. The row menu links to the normal
controls: limits, plan overrides, and contact through Support. An automation acts only if the
owner creates one.

### 4.18 Usage breakdown by app and category

One server endpoint and one shared category definition feed both views, so the six apps and the
console agree.

- **Apps:** web, desktop, mobile, Chrome, VS Code, CLI and API.
- **Categories:**
  - chat, by model or model class;
  - images;
  - video;
  - search;
  - code and sandbox;
  - voice;
  - Deep Research;
  - agents and Work;
  - background and scheduled runs.

**Bars.**

- **Shape.** Horizontal, one row per app or category.
- **Colours.** Each app and each category keeps the same colour everywhere. Colours come from the
  validated categorical palette in a fixed order. More colours than the three validated ones are
  added at the token owner with contrast cases.
- **Labels.** Every bar carries its name and its value, so colour is never the only cue
  (WCAG 1.4.1).
- **Unattributed.** Events missing `surface` or `feature` show as "Unattributed", linked to the
  data-health number in Operations > Service health.

**Staff view (account page, Usage tab).**

- **Controls.** A bucket switch (`session`, `weekly`, `period`) and the page's date range.
- **Each row shows:**
  - credits used;
  - provider cost, labelled reported or estimated, for roles that may see cost;
  - share of the total.
- **Drill-down.** Clicking a bar opens a day-by-day table for that app or category.

**Customer view (Settings > Usage on all six apps).** This is product UI, not console. Its
contract is:

- **Plan usage.** Percent of the allowance and the reset time. Each app's and each category's
  share reads as a percent ("Web 52%"). No credit amount is ever shown for plan usage.
- **Purchased credits.** May show amounts and where they went.
- **Free.** Sees only Upgrade.
- **Leaders.** No leader is known to show usage by app; that is unverified.

### 4.19 Metric alerts

A metric alert is a threshold on any analytics metric. The cost alert (section 4.17) is one of
them.

**Rule form.**

- the metric and its filters (plan, app, country, version, group);
- the condition: above or below a value, or a change against the comparison period;
- the evaluation window;
- the severity.

**Where alerts go.** A firing alert appears in Home's needs-attention strip and in the staff-only
daily digest, which is switched on in Platform settings.

**Tabs.**

- **Shared rules,** which feed Home and the digest. Who may create them is in the matrix's
  "Whole-product controls" table.
- **My rules,** which every role may create for itself.
- **Firing,** each alert linking to the view behind it.
- **History,** with acknowledgement by person and time.

**Limits from the matrix.**

- A rule may name only metrics its creator may view.
- A notification shows only what its recipient may view.

Alerts never act on accounts. Action is a separate automation the owner creates.

### 4.20 Product controls

Each control uses an existing seam: the resolver, flags, the settings registry or kill switches.
Each is gated by the matrix and step-up, audited, can be undone, and is enforced on the server, so
it reaches all six apps.

| Tab                  | What staff set                                                                                                        | Who changes it (matrix)                                                                                                                        | Shown with                                                |
| -------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Maintenance          | Maintenance or read-only mode per app or region, with the message customers see                                       | SA, PA; FR, SU, AU view                                                                                                                        | the apps and regions affected, and active sessions        |
| App versions         | Minimum supported version per app, as an update prompt or a forced update                                             | prompt: SA, PA, FR; forced update: SA, others Request approval; SU, AV (aggregate), AU view                                                    | the share of active users below it, from Analytics > Apps |
| Announcements        | In-product announcements and banners, targeted by group, plan or app, with start and end                              | SA, PA, FR (feature news); to everyone with a typed phrase; SU, AU view                                                                        | a preview per app, and the reach count                    |
| Catalog              | Turn on, turn off or feature models, tools, connectors, skills and plugins in the directory; default model visibility | model visibility SA, MA; default model SA, MA requests; tools, connectors, skills and plugins SA, FR, PA disable only; AV (aggregate), AU view | links to the model matrix and the flag for each item      |
| Plugin moderation    | Review of submitted plugins                                                                                           | SA; FR and AU view                                                                                                                             | today's `PluginModerationPage`                            |
| Rate limits          | Rate limits as configuration, per plan and route                                                                      | SA; PA lower only; raising needs SA approval; MA, AU view                                                                                      | the current rate of refusals                              |
| Regions              | Region and data-residency switches, within the legal limits                                                           | SA only, with the sole-approver hold; PA, AU view                                                                                              | what moves                                                |
| Provider credentials | Health per provider credential: working, failing, expiring. Status only; secrets are never shown                      | read-only: SA, PA, MA, AU                                                                                                                      | the routes that depend on each credential                 |

**Forced updates and maintenance.** Both stop customers working, so they are class 3 changes: a
preview, a typed phrase that names the apps, and a scheduled start time.

### 4.21 Support, Feedback, Safety and privacy, Operations, Security and access, Platform settings

These sections keep today's panels as tabs (section 2.3), with the global patterns: tables with
filters and assignees, and queue counts in the sidebar.

**Security and access** adds three tabs:

- **Staff sign-ins.**
- **Account security policy,** with values from the settings registry.
- **Approval rules,** which shows the matrix and can be edited only as `staff-roles.md` allows.

**Platform settings** adds a read-only "Deploy-only values" list of what cannot be a control
(`README.md`). Each item names the step it needs.

## 5. Accessibility and performance

### 5.1 Accessibility (WCAG 2.2 AA)

- **1.3.1 Structure.**
  - Tables use real table markup, with header cells and the sort state.
  - The plans and model matrices use the grid pattern.
  - Dialogs are labelled and trap focus.
- **1.4.1 Colour.** Status, changed cells and chart series never rely on colour alone.
- **1.4.3 and 1.4.11 Contrast.**
  - Text: 4.5:1.
  - Chart lines, focus rings and borders: 3:1 in both themes.
  - New tokens get a case in `theme-contrast.test.ts`.
- **1.4.4 and 1.4.10 Text and reflow.**
  - Text is at least 13 px and stays usable at 200%.
  - Nothing overflows sideways at 320, except inside a table's own scroll region.
- **2.1.1 and 2.1.4 Keyboard.**
  - Everything works by keyboard.
  - Single-key shortcuts can be turned off.
  - Menus use `useMenuKeyboard`.
- **2.4.3, 2.4.7 and 2.4.11 Focus.**
  - The focus order is logical, and focus is visible.
  - Focus is never hidden by the sticky header, the staged-changes bar or the progress bar.
- **2.5.7 and 2.5.8 Pointer.**
  - Every drag has a button alternative.
  - Targets are at least 24 pixels, and 44 on coarse pointers.
- **3.3.1 and 3.3.3 Errors.** Errors name the field and the fix, and focus moves to the first
  error.
- **4.1.3 Status messages.** Bulk progress, live counts, Undo toasts and saves use polite live
  regions.
- **2.2.1 Timing.** Undo also lives on Home and in the audit log, never only in a timed toast.
- **Motion.** `prefers-reduced-motion` is honoured. Loading uses `Spinner`.

### 5.2 Performance budgets

These are targets, not measurements. `control-plane-delivery.md` measures them.

| Measure                                                | Target                                             |
| ------------------------------------------------------ | -------------------------------------------------- |
| Section shell and first rows, warm, p75                | at most 1.0 s                                      |
| 100-row page from the server at 100,000+ accounts, p95 | at most 300 ms                                     |
| Filter change to updated rows, p95                     | at most 500 ms; slower counts show "Counting…"     |
| ⌘K results after the typing pause                      | at most 150 ms                                     |
| Interaction to next paint                              | under 200 ms                                       |
| Layout shift                                           | under 0.1                                          |
| Added script per section route, compressed             | at most 150 KB; charts and builders load on demand |
| Chart of 400 points                                    | renders in at most 200 ms                          |
| Bulk preview count and sample                          | at most 2 s, otherwise a progress state            |

## 6. Decisions

- **Decision: phones.** May approvals and emergency actions be used from a phone? The default is
  no: phones read, triage and reject only.
- **Decision: Free breakdown.** Free gets no usage breakdown unless the founder changes the
  Upgrade-only rule.
- **Decision: thresholds.** The default margin threshold and Free cost ceiling.
- **Decision: names.** The founder confirms the sidebar names in section 2.2.
